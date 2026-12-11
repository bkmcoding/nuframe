// Package gateway is the public ComfyUI API. It exposes only the Panel control
// routes, approved job templates, owned job outputs, and scoped key management.
package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"nupanel.local/nulaunchpad/comfyui-gateway/internal/audit"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/comfy"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/config"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/jobs"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/keys"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/limit"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/workflows"
)

type Options struct {
	Config    config.Config
	Keys      *keys.Registry
	Jobs      *jobs.Store
	Audit     *audit.Store
	Comfy     *comfy.Client
	Limiter   *limit.Limiter
	Templates *workflows.Registry
}

type Server struct {
	cfg       config.Config
	keys      *keys.Registry
	jobs      *jobs.Store
	auditLog  *audit.Store
	comfy     *comfy.Client
	limiter   *limit.Limiter
	templates *workflows.Registry
	mux       *http.ServeMux
	now       func() time.Time
}

func New(options Options) (*Server, error) {
	if options.Keys == nil || options.Jobs == nil || options.Audit == nil || options.Comfy == nil {
		return nil, errors.New("gateway dependencies are incomplete")
	}
	if options.Limiter == nil {
		options.Limiter = limit.New()
	}
	if options.Templates == nil {
		options.Templates = workflows.NewRegistry(options.Config.ImageCheckpoint)
	}
	if options.Config.ImageCheckpoint == "" {
		return nil, errors.New("gateway image checkpoint is empty")
	}

	s := &Server{
		cfg: options.Config, keys: options.Keys, jobs: options.Jobs,
		auditLog: options.Audit, comfy: options.Comfy, limiter: options.Limiter,
		templates: options.Templates, mux: http.NewServeMux(), now: time.Now,
	}

	s.mux.HandleFunc("GET /health", s.health)
	s.mux.HandleFunc("GET /v1/control/status", s.control(config.MaxRequestBytes, s.controlStatus))
	s.mux.HandleFunc("POST /v1/control/preflight", s.control(config.MaxRequestBytes, s.controlPreflight))
	s.mux.HandleFunc("POST /v1/control/load", s.control(config.MaxRequestBytes, s.controlLoad))
	s.mux.HandleFunc("POST /v1/control/unload", s.control(config.MaxRequestBytes, s.controlUnload))
	s.mux.HandleFunc("GET /v1/control/jobs/{id}", s.control(config.MaxRequestBytes, s.controlJob))

	s.mux.HandleFunc("POST /v1/jobs", s.authorized("generate", config.MaxPromptBytes, s.createJob))
	s.mux.HandleFunc("GET /v1/jobs/{id}", s.authorized("generate", config.MaxRequestBytes, s.getJob))
	s.mux.HandleFunc("GET /v1/jobs/{id}/output", s.authorized("generate", config.MaxRequestBytes, s.getJobOutput))
	s.mux.HandleFunc("DELETE /v1/jobs/{id}", s.authorized("generate", config.MaxRequestBytes, s.deleteJob))

	s.mux.HandleFunc("POST /v1/uploads", s.authorized("generate", config.MaxUploadBytes, s.upload))
	s.mux.HandleFunc("POST /v1/keys", s.authorized("keys:manage", config.MaxRequestBytes, s.createKey))
	s.mux.HandleFunc("GET /v1/keys", s.authorized("keys:manage", config.MaxRequestBytes, s.listKeys))
	s.mux.HandleFunc("DELETE /v1/keys/{id}", s.authorized("keys:manage", config.MaxRequestBytes, s.revokeKey))

	return s, nil
}

func (s *Server) Handler() http.Handler {
	return s.security(s.mux)
}

// health is public and intentionally returns no dependency or key details.
func (s *Server) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "service": "nulaunchpad-comfyui-gateway", "version": config.Version,
	})
}

func (s *Server) Cleanup(ctx context.Context) {
	if s.cfg.OutputRetention > 0 {
		if err := s.jobs.PurgeBefore(ctx, s.now().Add(-s.cfg.OutputRetention)); err != nil {
			log.Printf("gateway cleanup jobs: %v", err)
		}
	}
	if s.cfg.AuditRetention > 0 {
		if err := s.auditLog.PurgeBefore(ctx, s.now().Add(-s.cfg.AuditRetention)); err != nil {
			log.Printf("gateway cleanup audit: %v", err)
		}
	}
}

func (s *Server) security(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		defer func() {
			if recovered := recover(); recovered != nil {
				log.Printf("gateway panic: %v", recovered)
				writeError(w, http.StatusInternalServerError, "internal_error", "The gateway could not complete this request.")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (s *Server) authorized(scope string, maxBody int64, handler func(http.ResponseWriter, *http.Request, keys.Key)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key, err := s.authenticate(r)
		if err != nil {
			w.Header().Set("WWW-Authenticate", `Bearer realm="comfyui-gateway"`)
			writeError(w, http.StatusUnauthorized, "unauthorized", "A valid gateway bearer key is required.")
			return
		}
		if !key.HasScope(scope) {
			writeError(w, http.StatusForbidden, "forbidden", "This key does not have the required scope.")
			return
		}
		if !s.limiter.Allow(key.ID, key.RateLimit) {
			writeError(w, http.StatusTooManyRequests, "rate_limited", "This key has reached its request rate limit.")
			return
		}
		if maxBody > 0 && !limitBody(w, r, maxBody) {
			return
		}
		handler(w, r, key)
	}
}

func (s *Server) control(maxBody int64, handler func(http.ResponseWriter, *http.Request, keys.Key)) http.HandlerFunc {
	return s.authorized("control", maxBody, handler)
}

func (s *Server) authenticate(r *http.Request) (keys.Key, error) {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(header, "Bearer ") {
		return keys.Key{}, keys.ErrInvalid
	}
	token := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	if token == "" {
		return keys.Key{}, keys.ErrInvalid
	}

	return s.keys.Authenticate(r.Context(), token)
}

func limitBody(w http.ResponseWriter, r *http.Request, max int64) bool {
	if r.ContentLength > max {
		writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "The request body is too large.")
		return false
	}
	r.Body = http.MaxBytesReader(w, r.Body, max)

	return true
}

func readJSON(w http.ResponseWriter, r *http.Request, target any) error {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return errBodyTooLarge
		}

		return fmt.Errorf("%w: invalid JSON", errInvalidRequest)
	}
	if decoder.Decode(&struct{}{}) != io.EOF {
		return fmt.Errorf("%w: one JSON object is required", errInvalidRequest)
	}

	return nil
}

var (
	errInvalidRequest = errors.New("invalid request")
	errBodyTooLarge   = errors.New("body too large")
)

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func writeReadError(w http.ResponseWriter, err error) {
	if errors.Is(err, errBodyTooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "The request body is too large.")
		return
	}
	writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
}

func (s *Server) audit(ctx context.Context, keyID, action, jobID, result, detail string) {
	if err := s.auditLog.Record(ctx, keyID, action, jobID, result, detail); err != nil {
		log.Printf("gateway audit write failed: %v", err)
	}
}

type controlStatusResponse struct {
	Gateway     map[string]any     `json:"gateway"`
	Server      map[string]any     `json:"server"`
	Checkpoints checkpointList     `json:"checkpoints"`
	Presets     []workflows.Preset `json:"presets"`
}

type checkpointList struct {
	Items   []string `json:"items"`
	Message *string  `json:"message"`
}

func (s *Server) controlStatus(w http.ResponseWriter, r *http.Request, _ keys.Key) {
	statsResponse, statsErr := s.comfy.SystemStats(r.Context())
	queueResponse, queueErr := s.comfy.Queue(r.Context())
	checkpoints := s.checkpoints(r.Context())

	stats := map[string]any{}
	reachable := false
	message := ""
	if statsErr != nil {
		message = "The gateway could not reach ComfyUI."
	} else if statsResponse.Status < 200 || statsResponse.Status >= 300 {
		message = fmt.Sprintf("ComfyUI answered HTTP %d.", statsResponse.Status)
	} else if err := json.Unmarshal(statsResponse.Body, &stats); err != nil {
		message = "ComfyUI returned invalid system stats."
	} else {
		reachable = true
	}

	running, pending, queueKnown := 0, 0, false
	if queueErr == nil && queueResponse.Status >= 200 && queueResponse.Status < 300 {
		var queue struct {
			Running []any `json:"queue_running"`
			Pending []any `json:"queue_pending"`
		}
		if json.Unmarshal(queueResponse.Body, &queue) == nil {
			running = len(queue.Running)
			pending = len(queue.Pending)
			queueKnown = true
		}
	}
	if !queueKnown && message == "" {
		message = "The gateway could not read the ComfyUI queue."
	}

	server := map[string]any{
		"reachable": reachable, "device": nil, "ram_total": nil, "ram_free": nil,
		"vram_total": nil, "vram_free": nil,
		"queue_running": nil, "queue_pending": nil, "queue_known": queueKnown,
		"busy": !queueKnown || running+pending > 0, "message": nullableString(message),
	}
	if reachable {
		system := mapValue(stats["system"])
		device := firstMap(stats["devices"])
		server["device"] = textValue(device["name"], 120)
		server["ram_total"] = numberValue(system["ram_total"])
		server["ram_free"] = numberValue(system["ram_free"])
		server["vram_total"] = numberValue(device["vram_total"])
		server["vram_free"] = numberValue(device["vram_free"])
	}
	if queueKnown {
		server["queue_running"] = running
		server["queue_pending"] = pending
	}

	writeJSON(w, http.StatusOK, controlStatusResponse{
		Gateway: map[string]any{"version": config.Version, "name": "nulaunchpad-comfyui-gateway"},
		Server:  server, Checkpoints: checkpoints, Presets: workflows.Presets,
	})
}

type preflightRequest struct {
	Preset     string `json:"preset"`
	Checkpoint string `json:"checkpoint"`
}

type preflightResponse struct {
	OK      bool     `json:"ok"`
	Missing []string `json:"missing"`
}

func (s *Server) controlPreflight(w http.ResponseWriter, r *http.Request, _ keys.Key) {
	var request preflightRequest
	if err := readJSON(w, r, &request); err != nil {
		writeReadError(w, err)
		return
	}

	missing, status, code, message := s.preflight(r.Context(), request.Preset, request.Checkpoint)
	if status != http.StatusOK {
		writeError(w, status, code, message)
		return
	}
	writeJSON(w, http.StatusOK, preflightResponse{OK: true, Missing: missing})
}

func (s *Server) preflight(ctx context.Context, preset, checkpoint string) ([]string, int, string, string) {
	if !workflows.PresetExists(preset) {
		return nil, http.StatusUnprocessableEntity, "invalid_preset", "Choose a supported ComfyUI preset."
	}
	if preset == "checkpoint" {
		checkpoint = strings.TrimSpace(checkpoint)
		if checkpoint == "" || len([]rune(checkpoint)) > 200 || strings.ContainsRune(checkpoint, 0) {
			return nil, http.StatusUnprocessableEntity, "checkpoint_required", "Choose an installed checkpoint."
		}
		items, message := s.checkpointItems(ctx)
		if message != nil {
			return nil, http.StatusUnprocessableEntity, "checkpoint_list_unavailable", *message
		}
		for _, item := range items {
			if item == checkpoint {
				return []string{}, http.StatusOK, "", ""
			}
		}

		return nil, http.StatusUnprocessableEntity, "checkpoint_not_found", "That checkpoint is not installed in ComfyUI."
	}

	required := workflows.RequiredFiles(preset)
	byClass := map[string][]string{}
	for _, file := range required {
		if _, ok := byClass[file.Class]; ok {
			continue
		}
		items, message := s.loaderItems(ctx, file.Class, file.Input)
		if message != nil {
			return nil, http.StatusUnprocessableEntity, "preset_files_unavailable", *message
		}
		byClass[file.Class] = items
	}

	var missing []string
	seen := map[string]bool{}
	for _, file := range required {
		if !contains(byClass[file.Class], file.File) && !seen[file.File] {
			seen[file.File] = true
			missing = append(missing, file.File)
		}
	}
	if len(missing) > 0 {
		return missing, http.StatusUnprocessableEntity, "preset_file_missing", "ComfyUI is missing one or more files for this preset."
	}

	return []string{}, http.StatusOK, "", ""
}

func (s *Server) checkpoints(ctx context.Context) checkpointList {
	items, message := s.checkpointItems(ctx)

	return checkpointList{Items: items, Message: message}
}

func (s *Server) checkpointItems(ctx context.Context) ([]string, *string) {
	response, err := s.comfy.ObjectInfo(ctx, "CheckpointLoaderSimple")
	if err != nil || response.Status != http.StatusOK {
		message := "The installed checkpoint list could not be read."
		return []string{}, &message
	}
	var object map[string]any
	if json.Unmarshal(response.Body, &object) != nil {
		message := "ComfyUI returned an invalid checkpoint list."
		return []string{}, &message
	}
	items := objectStringList(object, "CheckpointLoaderSimple", "ckpt_name")
	if len(items) == 0 {
		message := "ComfyUI has no installed checkpoints."
		return items, &message
	}

	return items, nil
}

func (s *Server) loaderItems(ctx context.Context, class, input string) ([]string, *string) {
	response, err := s.comfy.ObjectInfo(ctx, class)
	if err != nil || response.Status != http.StatusOK {
		message := "The " + class + " file list could not be read."
		return []string{}, &message
	}
	var object map[string]any
	if json.Unmarshal(response.Body, &object) != nil {
		message := "ComfyUI returned an invalid " + class + " file list."
		return []string{}, &message
	}
	items := objectStringList(object, class, input)
	if len(items) == 0 {
		message := "ComfyUI has no files for " + class + "."
		return items, &message
	}

	return items, nil
}

func (s *Server) controlLoad(w http.ResponseWriter, r *http.Request, key keys.Key) {
	var request preflightRequest
	if err := readJSON(w, r, &request); err != nil {
		writeReadError(w, err)
		return
	}
	missing, status, code, message := s.preflight(r.Context(), request.Preset, request.Checkpoint)
	if status != http.StatusOK {
		s.audit(r.Context(), key.ID, "control.load", "", "denied", code)
		writeError(w, status, code, message)
		return
	}
	_ = missing
	running, pending, queueErr := s.queue(r.Context())
	if queueErr != "" {
		s.audit(r.Context(), key.ID, "control.load", "", "failed", "queue_unreadable")
		writeError(w, http.StatusBadGateway, "comfyui_unavailable", "The gateway could not read the ComfyUI queue.")
		return
	}
	if running+pending > 0 {
		s.audit(r.Context(), key.ID, "control.load", "", "denied", "queue_busy")
		writeError(w, http.StatusConflict, "comfyui_busy", "ComfyUI has running or waiting jobs. NuLaunchpad never interrupts a draw.")
		return
	}

	graph, err := workflows.Warmup(request.Preset, request.Checkpoint)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, "invalid_preset", "That load target is not available.")
		return
	}
	response, err := s.comfy.Prompt(r.Context(), graph)
	if err != nil || response.Status != http.StatusOK {
		s.audit(r.Context(), key.ID, "control.load", "", "failed", "prompt_failed")
		writeError(w, http.StatusBadGateway, "comfyui_prompt_failed", "The gateway could not queue the warm-up graph.")
		return
	}
	var promptResponse struct {
		PromptID   string         `json:"prompt_id"`
		NodeErrors map[string]any `json:"node_errors"`
	}
	if json.Unmarshal(response.Body, &promptResponse) != nil ||
		!validID(promptResponse.PromptID) ||
		(promptResponse.NodeErrors != nil && len(promptResponse.NodeErrors) > 0) {
		s.audit(r.Context(), key.ID, "control.load", "", "failed", "invalid_prompt")
		writeError(w, http.StatusBadGateway, "comfyui_invalid_response", "ComfyUI did not return a usable prompt ID.")
		return
	}
	s.audit(r.Context(), key.ID, "control.load", "", "accepted", promptResponse.PromptID)

	writeJSON(w, http.StatusAccepted, map[string]any{
		"prompt_id": promptResponse.PromptID, "status": "queued",
	})
}

func (s *Server) controlUnload(w http.ResponseWriter, r *http.Request, key keys.Key) {
	running, pending, queueErr := s.queue(r.Context())
	if queueErr != "" {
		s.audit(r.Context(), key.ID, "control.unload", "", "failed", "queue_unreadable")
		writeError(w, http.StatusBadGateway, "comfyui_unavailable", "The gateway could not read the ComfyUI queue.")
		return
	}
	if running+pending > 0 {
		s.audit(r.Context(), key.ID, "control.unload", "", "denied", "queue_busy")
		writeError(w, http.StatusConflict, "comfyui_busy", "ComfyUI has running or waiting jobs. NuLaunchpad never interrupts a draw.")
		return
	}
	response, err := s.comfy.Free(r.Context())
	if err != nil || (response.Status != http.StatusOK && response.Status != http.StatusNoContent) {
		s.audit(r.Context(), key.ID, "control.unload", "", "failed", "free_failed")
		writeError(w, http.StatusBadGateway, "comfyui_unload_failed", "The gateway could not free ComfyUI models.")
		return
	}
	s.audit(r.Context(), key.ID, "control.unload", "", "accepted", "")

	writeJSON(w, http.StatusOK, map[string]any{"status": "requested"})
}

func (s *Server) controlJob(w http.ResponseWriter, r *http.Request, _ keys.Key) {
	promptID := r.PathValue("id")
	if !validID(promptID) {
		writeError(w, http.StatusBadRequest, "invalid_request", "A usable prompt ID is required.")
		return
	}
	status, message := s.jobStatus(r.Context(), promptID)
	writeJSON(w, http.StatusOK, map[string]any{"status": status, "message": nullableString(message)})
}

func (s *Server) queue(ctx context.Context) (int, int, string) {
	response, err := s.comfy.Queue(ctx)
	if err != nil || response.Status != http.StatusOK {
		return 0, 0, "unavailable"
	}
	var queue struct {
		Running []any `json:"queue_running"`
		Pending []any `json:"queue_pending"`
	}
	if json.Unmarshal(response.Body, &queue) != nil {
		return 0, 0, "invalid"
	}

	return len(queue.Running), len(queue.Pending), ""
}

func (s *Server) jobStatus(ctx context.Context, promptID string) (string, string) {
	response, err := s.comfy.History(ctx, promptID)
	if err != nil || response.Status != http.StatusOK {
		return "running", ""
	}
	var history map[string]any
	if json.Unmarshal(response.Body, &history) != nil {
		return "running", ""
	}
	entry := mapValue(history[promptID])
	if entry == nil {
		return "running", ""
	}
	statusMap := mapValue(entry["status"])
	if textValue(statusMap["status_str"], 20) == "error" {
		return "failed", executionError(statusMap)
	}
	if truth(statusMap["completed"]) || (isMap(entry["outputs"]) && len(mapValue(entry["outputs"])) > 0) {
		return "completed", ""
	}

	return "running", ""
}

type createJobRequest struct {
	Template string         `json:"template"`
	Inputs   map[string]any `json:"inputs"`
}

func (s *Server) createJob(w http.ResponseWriter, r *http.Request, key keys.Key) {
	var request createJobRequest
	if err := readJSON(w, r, &request); err != nil {
		writeReadError(w, err)
		return
	}
	inputs, template, err := s.templates.Validate(request.Template, request.Inputs)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, "template_invalid", err.Error())
		return
	}
	job, err := s.jobs.Create(r.Context(), key.ID, template.ID)
	if errors.Is(err, jobs.ErrConcurrency) {
		writeError(w, http.StatusTooManyRequests, "concurrency_limited", "This key already has its maximum active jobs.")
		return
	}
	if errors.Is(err, jobs.ErrBudget) {
		writeError(w, http.StatusTooManyRequests, "budget_exhausted", "This key has used its job budget.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The gateway could not create the job.")
		return
	}

	graph, err := template.Build(inputs, s.cfg.ImageCheckpoint)
	if err != nil {
		_ = s.jobs.Fail(r.Context(), job.ID, "template build failed")
		writeError(w, http.StatusUnprocessableEntity, "template_invalid", "The workflow could not build.")
		return
	}
	response, err := s.comfy.Prompt(r.Context(), graph)
	if err != nil || response.Status != http.StatusOK {
		_ = s.jobs.Fail(r.Context(), job.ID, "ComfyUI did not accept the workflow")
		s.audit(r.Context(), key.ID, "job.create", job.ID, "failed", "prompt_failed")
		writeError(w, http.StatusBadGateway, "comfyui_prompt_failed", "ComfyUI did not accept the workflow.")
		return
	}
	var promptResponse struct {
		PromptID   string         `json:"prompt_id"`
		NodeErrors map[string]any `json:"node_errors"`
	}
	if json.Unmarshal(response.Body, &promptResponse) != nil || !validID(promptResponse.PromptID) ||
		(promptResponse.NodeErrors != nil && len(promptResponse.NodeErrors) > 0) {
		_ = s.jobs.Fail(r.Context(), job.ID, "ComfyUI did not return a prompt ID")
		s.audit(r.Context(), key.ID, "job.create", job.ID, "failed", "invalid_prompt")
		writeError(w, http.StatusBadGateway, "comfyui_invalid_response", "ComfyUI did not return a usable prompt ID.")
		return
	}
	if err := s.jobs.SetPrompt(r.Context(), job.ID, promptResponse.PromptID); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The gateway could not record the job.")
		return
	}
	s.audit(r.Context(), key.ID, "job.create", job.ID, "accepted", template.ID)
	job.PromptID = promptResponse.PromptID
	job.Status = jobs.StatusRunning
	writeJSON(w, http.StatusAccepted, map[string]any{"job": job})
}

func (s *Server) getJob(w http.ResponseWriter, r *http.Request, key keys.Key) {
	job, err := s.jobs.GetForKey(r.Context(), r.PathValue("id"), key.ID)
	if errors.Is(err, jobs.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "Job not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The job could not be read.")
		return
	}
	job, err = s.refreshJob(r.Context(), key.ID, job)
	if err != nil {
		writeError(w, http.StatusBadGateway, "comfyui_unavailable", "The gateway could not read the job from ComfyUI.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"job": job, "outputs": job.Outputs})
}

func (s *Server) refreshJob(ctx context.Context, keyID string, job jobs.Job) (jobs.Job, error) {
	if job.Status == jobs.StatusSucceeded || job.Status == jobs.StatusFailed {
		return job, nil
	}
	if job.PromptID == "" {
		return job, nil
	}
	response, err := s.comfy.History(ctx, job.PromptID)
	if err != nil || response.Status != http.StatusOK {
		return job, fmt.Errorf("history unavailable")
	}
	var history map[string]any
	if json.Unmarshal(response.Body, &history) != nil {
		return job, fmt.Errorf("invalid history")
	}
	entry := mapValue(history[job.PromptID])
	if entry == nil {
		return job, nil
	}
	statusMap := mapValue(entry["status"])
	if textValue(statusMap["status_str"], 20) == "error" {
		message := executionError(statusMap)
		_ = s.jobs.Fail(ctx, job.ID, message)
		s.audit(ctx, keyID, "job.fail", job.ID, "failed", "execution_error")

		return s.jobs.GetForKey(ctx, job.ID, keyID)
	}
	outputMap := mapValue(entry["outputs"])
	if truth(statusMap["completed"]) || len(outputMap) > 0 {
		outputs, err := s.downloadOutputs(ctx, job.ID, outputMap)
		if err != nil {
			_ = s.jobs.Fail(ctx, job.ID, "The gateway could not isolate the output files.")
			s.audit(ctx, keyID, "job.fail", job.ID, "failed", "output_error")

			return s.jobs.GetForKey(ctx, job.ID, keyID)
		}
		if err := s.jobs.Succeed(ctx, job.ID, outputs); err != nil {
			return job, err
		}
		s.audit(ctx, keyID, "job.complete", job.ID, "succeeded", "")

		return s.jobs.GetForKey(ctx, job.ID, keyID)
	}

	return job, nil
}

func (s *Server) downloadOutputs(ctx context.Context, jobID string, outputMap map[string]any) ([]jobs.Output, error) {
	dir := s.jobs.OutputPath(jobID)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	var result []jobs.Output
	index := 0
	for _, node := range outputMap {
		nodeMap := mapValue(node)
		images, ok := nodeMap["images"].([]any)
		if !ok {
			continue
		}
		for _, image := range images {
			if index >= 16 {
				break
			}
			imageMap := mapValue(image)
			filename := textValue(imageMap["filename"], 255)
			if filename == "" || strings.ContainsAny(filename, "/\\") || filename == "." || filename == ".." {
				continue
			}
			subfolder := textValue(imageMap["subfolder"], 255)
			kind := textValue(imageMap["type"], 32)
			response, err := s.comfy.View(ctx, filename, subfolder, kind)
			if err != nil || response.Status < 200 || response.Status >= 300 || int64(len(response.Body)) > 16<<20 {
				return nil, fmt.Errorf("could not fetch output")
			}
			ext := strings.ToLower(filepath.Ext(filename))
			if ext == "" {
				ext = ".png"
			}
			stored := fmt.Sprintf("%02d%s", index, ext)
			if err := os.WriteFile(filepath.Join(dir, stored), response.Body, 0o600); err != nil {
				return nil, err
			}
			contentType := response.ContentType
			if contentType == "" {
				contentType = http.DetectContentType(response.Body)
			}
			result = append(result, jobs.Output{
				Index: index, Filename: stored, ContentType: contentType, Bytes: int64(len(response.Body)),
			})
			index++
		}
	}
	return result, nil
}

func (s *Server) getJobOutput(w http.ResponseWriter, r *http.Request, key keys.Key) {
	job, err := s.jobs.GetForKey(r.Context(), r.PathValue("id"), key.ID)
	if errors.Is(err, jobs.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "Job not found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The job could not be read.")
		return
	}
	job, err = s.refreshJob(r.Context(), key.ID, job)
	if err != nil {
		writeError(w, http.StatusBadGateway, "comfyui_unavailable", "The gateway could not read the job from ComfyUI.")
		return
	}
	if job.Status != jobs.StatusSucceeded {
		writeError(w, http.StatusConflict, "output_not_ready", "The job has no output yet.")
		return
	}
	index, _ := strconv.Atoi(r.URL.Query().Get("index"))
	var selected *jobs.Output
	for i := range job.Outputs {
		if job.Outputs[i].Index == index {
			selected = &job.Outputs[i]
			break
		}
	}
	if selected == nil {
		writeError(w, http.StatusNotFound, "not_found", "Output not found.")
		return
	}
	path := filepath.Join(s.jobs.OutputPath(job.ID), filepath.Base(selected.Filename))
	file, err := os.Open(path)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "Output not found.")
		return
	}
	defer file.Close()

	w.Header().Set("Content-Type", selected.ContentType)
	w.Header().Set("Content-Disposition", `attachment; filename="`+filepath.Base(selected.Filename)+`"`)
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, file)
}

func (s *Server) deleteJob(w http.ResponseWriter, r *http.Request, key keys.Key) {
	id := r.PathValue("id")
	if err := s.jobs.Delete(r.Context(), id, key.ID); errors.Is(err, jobs.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "Job not found.")
		return
	} else if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The job could not be deleted.")
		return
	}
	s.audit(r.Context(), key.ID, "job.delete", id, "deleted", "")
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) upload(w http.ResponseWriter, r *http.Request, key keys.Key) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Upload with multipart/form-data.")
		return
	}
	if err := r.ParseMultipartForm(config.MaxUploadBytes); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "The upload is larger than 32 MiB.")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_request", "The upload could not be read.")
		return
	}
	file, _, err := r.FormFile("image")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "The image field is required.")
		return
	}
	defer file.Close()
	body, err := io.ReadAll(io.LimitReader(file, config.MaxUploadBytes+1))
	if err != nil || int64(len(body)) > config.MaxUploadBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "The upload is larger than 32 MiB.")
		return
	}
	contentType := http.DetectContentType(body)
	switch contentType {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
	default:
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Only PNG, JPEG, GIF, and WebP images are accepted.")
		return
	}
	id := randomID(16)
	dir := filepath.Join(s.cfg.OutputDir, "uploads", key.ID)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The upload could not be stored.")
		return
	}
	if err := os.WriteFile(filepath.Join(dir, id), body, 0o600); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The upload could not be stored.")
		return
	}
	s.audit(r.Context(), key.ID, "upload.create", "", "accepted", contentType)

	writeJSON(w, http.StatusCreated, map[string]any{
		"upload_id": id, "bytes": len(body), "content_type": contentType,
	})
}

type createKeyRequest struct {
	Name          string   `json:"name"`
	Scopes        []string `json:"scopes"`
	ExpiresInDays int      `json:"expires_in_days"`
	RateLimit     int      `json:"rate_limit"`
	Concurrency   int      `json:"concurrency"`
	JobBudget     int      `json:"job_budget"`
}

func (s *Server) createKey(w http.ResponseWriter, r *http.Request, actor keys.Key) {
	var request createKeyRequest
	if err := readJSON(w, r, &request); err != nil {
		writeReadError(w, err)
		return
	}
	if request.ExpiresInDays == 0 {
		request.ExpiresInDays = 30
	}
	if request.RateLimit == 0 {
		request.RateLimit = 60
	}
	if request.Concurrency == 0 {
		request.Concurrency = 1
	}
	if request.JobBudget == 0 {
		request.JobBudget = 100
	}
	key, token, err := s.keys.Create(r.Context(), keys.CreateInput{
		Name: request.Name, Scopes: request.Scopes,
		ExpiresAt: s.now().Add(time.Duration(request.ExpiresInDays) * 24 * time.Hour),
		RateLimit: request.RateLimit, Concurrency: request.Concurrency, JobBudget: request.JobBudget,
	})
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, "invalid_key", err.Error())
		return
	}
	s.audit(r.Context(), actor.ID, "key.create", "", "accepted", key.ID)

	writeJSON(w, http.StatusCreated, map[string]any{"key": key, "token": token})
}

func (s *Server) listKeys(w http.ResponseWriter, r *http.Request, _ keys.Key) {
	list, err := s.keys.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", "The key list could not be read.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"keys": list})
}

func (s *Server) revokeKey(w http.ResponseWriter, r *http.Request, actor keys.Key) {
	id := r.PathValue("id")
	if err := s.keys.Revoke(r.Context(), id); err != nil {
		writeError(w, http.StatusNotFound, "not_found", "Key not found.")
		return
	}
	s.audit(r.Context(), actor.ID, "key.revoke", "", "accepted", id)
	w.WriteHeader(http.StatusNoContent)
}

func objectStringList(object map[string]any, class, input string) []string {
	node := mapValue(object[class])
	inputMap := mapValue(node["input"])
	required := mapValue(inputMap["required"])
	entry, ok := required[input].([]any)
	if !ok || len(entry) == 0 {
		return []string{}
	}
	values, ok := entry[0].([]any)
	if !ok {
		return []string{}
	}
	var result []string
	seen := map[string]bool{}
	for _, value := range values {
		text := textValue(value, 300)
		if text != "" && !seen[text] {
			seen[text] = true
			result = append(result, text)
		}
	}

	return result
}

func mapValue(value any) map[string]any {
	if result, ok := value.(map[string]any); ok {
		return result
	}

	return nil
}

func firstMap(value any) map[string]any {
	if values, ok := value.([]any); ok && len(values) > 0 {
		return mapValue(values[0])
	}

	return map[string]any{}
}

func textValue(value any, limit int) string {
	text, ok := value.(string)
	if !ok {
		return ""
	}
	text = strings.TrimSpace(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, text))
	if len([]rune(text)) > limit {
		text = string([]rune(text)[:limit])
	}

	return text
}

func numberValue(value any) any {
	switch typed := value.(type) {
	case float64:
		return typed
	case int:
		return typed
	case int64:
		return typed
	case json.Number:
		parsed, err := typed.Float64()
		if err == nil {
			return parsed
		}
	}

	return nil
}

func truth(value any) bool {
	flag, _ := value.(bool)
	return flag
}

func isMap(value any) bool {
	_, ok := value.(map[string]any)
	return ok
}

func nullableString(value string) any {
	if value == "" {
		return nil
	}

	return value
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}

	return false
}

func validID(value string) bool {
	if value == "" || len(value) > 64 {
		return false
	}
	for _, char := range value {
		if (char < 'a' || char > 'z') && (char < 'A' || char > 'Z') &&
			(char < '0' || char > '9') && char != '_' && char != '-' {
			return false
		}
	}

	return true
}

func executionError(status map[string]any) string {
	messages, _ := status["messages"].([]any)
	for _, entry := range messages {
		message, _ := entry.([]any)
		if len(message) < 2 || textValue(message[0], 50) != "execution_error" {
			continue
		}
		detail := mapValue(message[1])
		reason := textValue(detail["exception_message"], 300)
		if reason != "" {
			return reason
		}
	}

	return "ComfyUI could not finish the job."
}

func randomID(bytes int) string {
	var result [16]byte
	if bytes > 16 {
		bytes = 16
	}
	if _, err := cryptoRandRead(result[:bytes]); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 16)
	}

	return fmt.Sprintf("%x", result[:bytes])
}
