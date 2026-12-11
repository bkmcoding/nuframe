package gateway

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"nupanel.local/nulaunchpad/comfyui-gateway/internal/audit"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/comfy"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/config"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/jobs"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/keys"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/limit"
)

var testPNG = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
	0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
	0x0d, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0xf0,
	0x1f, 0x00, 0x05, 0x00, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0x00, 0x00,
	0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
}

type fakeComfy struct {
	mu          sync.Mutex
	prompts     int
	promptIDs   map[string]bool
	calls       []string
	redirect    bool
	otherHits   int
	promptCalls int
	lastGraph   map[string]any
}

func (f *fakeComfy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.calls = append(f.calls, r.Method+" "+r.URL.Path)
	f.mu.Unlock()

	switch {
	case r.URL.Path == "/system_stats":
		if f.redirect {
			http.Redirect(w, r, "/other", http.StatusFound)
			return
		}
		writeTestJSON(w, map[string]any{
			"system":  map[string]any{"ram_total": 68719476736, "ram_free": 34359738368},
			"devices": []any{map[string]any{"name": "fake-mps", "vram_total": 25769803776, "vram_free": 12884901888}},
		})
	case r.URL.Path == "/other":
		f.mu.Lock()
		f.otherHits++
		f.mu.Unlock()
		writeTestJSON(w, map[string]any{"followed": true})
	case r.URL.Path == "/queue":
		writeTestJSON(w, map[string]any{"queue_running": []any{}, "queue_pending": []any{}})
	case r.URL.Path == "/object_info/CheckpointLoaderSimple":
		writeTestJSON(w, map[string]any{"CheckpointLoaderSimple": map[string]any{"input": map[string]any{"required": map[string]any{
			"ckpt_name": []any{[]any{"v1-5-pruned-emsd.ckpt", "v1-5-pruned.safetensors"}},
		}}}})
	case r.URL.Path == "/object_info/UNETLoader":
		writeTestJSON(w, map[string]any{"UNETLoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"unet_name": []any{[]any{"qwen_image_2.1_bf16.safetensors", "flux-2-klein-4b.safetensors"}},
		}}}})
	case r.URL.Path == "/object_info/CLIPLoader":
		writeTestJSON(w, map[string]any{"CLIPLoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"clip_name": []any{[]any{"qwen3vl_8b_bf16.safetensors", "qwen_3_4b.safetensors"}},
		}}}})
	case r.URL.Path == "/object_info/VAELoader":
		writeTestJSON(w, map[string]any{"VAELoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"vae_name": []any{[]any{"qwen_image_2.1_vae_bf16.safetensors", "flux2-vae.safetensors"}},
		}}}})
	case r.URL.Path == "/object_info/LoraLoaderModelOnly":
		writeTestJSON(w, map[string]any{"LoraLoaderModelOnly": map[string]any{"input": map[string]any{"required": map[string]any{
			"lora_name": []any{[]any{"qwen21_lightning_v2rl_4step_lora.safetensors"}},
		}}}})
	case r.URL.Path == "/prompt":
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		f.mu.Lock()
		f.prompts++
		f.promptCalls++
		id := fmt.Sprintf("fake_prompt_%d", f.prompts)
		f.promptIDs[id] = true
		f.lastGraph, _ = body["prompt"].(map[string]any)
		f.mu.Unlock()
		writeTestJSON(w, map[string]any{"prompt_id": id, "number": f.prompts})
	case strings.HasPrefix(r.URL.Path, "/history/"):
		id := strings.TrimPrefix(r.URL.Path, "/history/")
		f.mu.Lock()
		exists := f.promptIDs[id]
		f.mu.Unlock()
		if !exists {
			writeTestJSON(w, map[string]any{})
			return
		}
		writeTestJSON(w, map[string]any{id: map[string]any{
			"status": map[string]any{"status_str": "success", "completed": true},
			"outputs": map[string]any{"7": map[string]any{"images": []any{map[string]any{
				"filename": "fake.png", "subfolder": "", "type": "output",
			}}}},
		}})
	case r.URL.Path == "/view":
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(testPNG)
	case r.URL.Path == "/free":
		w.WriteHeader(http.StatusOK)
	default:
		http.NotFound(w, r)
	}
}

func writeTestJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}

type testEnv struct {
	app     *Server
	keys    *keys.Registry
	jobs    *jobs.Store
	audit   *audit.Store
	comfy   *fakeComfy
	output  string
	handler http.Handler
}

func newTestEnv(t *testing.T, redirect bool) *testEnv {
	t.Helper()
	dir := t.TempDir()
	fake := &fakeComfy{promptIDs: map[string]bool{}, redirect: redirect}
	comfyServer := httptest.NewServer(fake)
	t.Cleanup(comfyServer.Close)

	registry, err := keys.Open(filepath.Join(dir, "gateway.sqlite"), []byte(strings.Repeat("k", 32)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = registry.Close() })
	store, err := jobs.Open(registry.DB(), filepath.Join(dir, "outputs"))
	if err != nil {
		t.Fatal(err)
	}
	auditStore, err := audit.New(registry.DB())
	if err != nil {
		t.Fatal(err)
	}
	client, err := comfy.New(comfy.Options{
		Origin: comfyServer.URL, AllowPrivate: true, Timeout: 2 * time.Second, MaxResponse: 8 << 20,
	})
	if err != nil {
		t.Fatal(err)
	}
	app, err := New(Options{
		Config: config.Config{ImageCheckpoint: "v1-5-pruned-emsd.ckpt", OutputDir: filepath.Join(dir, "outputs")},
		Keys:   registry, Jobs: store, Audit: auditStore, Comfy: client, Limiter: limit.New(),
	})
	if err != nil {
		t.Fatal(err)
	}

	return &testEnv{app: app, keys: registry, jobs: store, audit: auditStore, comfy: fake, output: dir, handler: app.Handler()}
}

func (e *testEnv) createKey(t *testing.T, scopes []string, rate, concurrency, budget int) (string, string) {
	t.Helper()
	key, token, err := e.keys.Create(context.Background(), keys.CreateInput{
		Name: "test " + strings.Join(scopes, "-"), Scopes: scopes,
		ExpiresAt: time.Now().Add(24 * time.Hour), RateLimit: rate,
		Concurrency: concurrency, JobBudget: budget,
	})
	if err != nil {
		t.Fatal(err)
	}

	return key.ID, token
}

func (e *testEnv) request(method, path, token string, body []byte) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, bytes.NewReader(body))
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	response := httptest.NewRecorder()
	e.handler.ServeHTTP(response, request)

	return response
}

func decode(t *testing.T, response *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response %d %q: %v", response.Code, response.Body.String(), err)
	}

	return body
}

func errorCode(body map[string]any) string {
	errorBody, _ := body["error"].(map[string]any)
	code, _ := errorBody["code"].(string)

	return code
}

func TestAuthenticationScopeExpiryAndRevocation(t *testing.T) {
	env := newTestEnv(t, false)
	_, control := env.createKey(t, []string{"control"}, 100, 1, 10)
	_, generate := env.createKey(t, []string{"generate"}, 100, 1, 10)

	if response := env.request(http.MethodGet, "/v1/control/status", "", nil); response.Code != http.StatusUnauthorized {
		t.Fatalf("missing key status = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/control/status", "not-a-key", nil); response.Code != http.StatusUnauthorized {
		t.Fatalf("malformed key status = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/control/status", control, nil); response.Code != http.StatusOK {
		t.Fatalf("control status = %d %s", response.Code, response.Body.String())
	}
	if response := env.request(http.MethodGet, "/v1/control/status", generate, nil); response.Code != http.StatusForbidden {
		t.Fatalf("generate key reached control = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/jobs/missing", control, nil); response.Code != http.StatusForbidden {
		t.Fatalf("control key reached jobs = %d", response.Code)
	}

	expiredID, expiredToken := env.createKey(t, []string{"control"}, 100, 1, 10)
	if _, err := env.keys.DB().Exec(`UPDATE gateway_keys SET expires_at = ? WHERE id = ?`, time.Now().Add(-time.Hour).Unix(), expiredID); err != nil {
		t.Fatal(err)
	}
	if response := env.request(http.MethodGet, "/v1/control/status", expiredToken, nil); response.Code != http.StatusUnauthorized {
		t.Fatalf("expired key status = %d", response.Code)
	}

	_, revokedToken := env.createKey(t, []string{"control"}, 100, 1, 10)
	revokedKey, err := env.keys.Authenticate(context.Background(), revokedToken)
	if err != nil {
		t.Fatal(err)
	}
	if err := env.keys.Revoke(context.Background(), revokedKey.ID); err != nil {
		t.Fatal(err)
	}
	if response := env.request(http.MethodGet, "/v1/control/status", revokedToken, nil); response.Code != http.StatusUnauthorized {
		t.Fatalf("revoked key status = %d", response.Code)
	}
}

func TestControlRoutesReachFakeComfyUI(t *testing.T) {
	env := newTestEnv(t, false)
	_, token := env.createKey(t, []string{"control"}, 100, 1, 10)

	status := env.request(http.MethodGet, "/v1/control/status", token, nil)
	if status.Code != http.StatusOK {
		t.Fatalf("status = %d %s", status.Code, status.Body.String())
	}
	body := decode(t, status)
	server, _ := body["server"].(map[string]any)
	if server["reachable"] != true {
		t.Fatalf("server not reachable: %#v", server)
	}
	checkpoints, _ := body["checkpoints"].(map[string]any)
	items, _ := checkpoints["items"].([]any)
	if len(items) == 0 {
		t.Fatal("no checkpoints returned")
	}

	if response := env.request(http.MethodPost, "/v1/control/preflight", token, []byte(`{"preset":"qwen"}`)); response.Code != http.StatusOK {
		t.Fatalf("qwen preflight = %d %s", response.Code, response.Body.String())
	}
	if response := env.request(http.MethodPost, "/v1/control/preflight", token, []byte(`{"preset":"checkpoint","checkpoint":"v1-5-pruned-emsd.ckpt"}`)); response.Code != http.StatusOK {
		t.Fatalf("checkpoint preflight = %d %s", response.Code, response.Body.String())
	}
	if response := env.request(http.MethodPost, "/v1/control/preflight", token, []byte(`{"preset":"checkpoint","checkpoint":"missing.ckpt"}`)); response.Code != http.StatusUnprocessableEntity {
		t.Fatalf("missing checkpoint = %d", response.Code)
	}
	if response := env.request(http.MethodPost, "/v1/control/preflight", token, []byte(`{"preset":"unknown"}`)); response.Code != http.StatusUnprocessableEntity {
		t.Fatalf("unknown preset = %d", response.Code)
	}

	load := env.request(http.MethodPost, "/v1/control/load", token, []byte(`{"preset":"qwen"}`))
	if load.Code != http.StatusAccepted {
		t.Fatalf("load = %d %s", load.Code, load.Body.String())
	}
	promptID, _ := decode(t, load)["prompt_id"].(string)
	if promptID == "" {
		t.Fatal("load returned no prompt ID")
	}
	history := env.request(http.MethodGet, "/v1/control/jobs/"+promptID, token, nil)
	if history.Code != http.StatusOK || decode(t, history)["status"] != "completed" {
		t.Fatalf("control job = %d %s", history.Code, history.Body.String())
	}
	if response := env.request(http.MethodPost, "/v1/control/unload", token, nil); response.Code != http.StatusOK {
		t.Fatalf("unload = %d %s", response.Code, response.Body.String())
	}
}

func TestJobOutputIsolationAndAudit(t *testing.T) {
	env := newTestEnv(t, false)
	_, alice := env.createKey(t, []string{"generate"}, 100, 1, 10)
	_, bob := env.createKey(t, []string{"generate"}, 100, 1, 10)

	create := env.request(http.MethodPost, "/v1/jobs", alice, []byte(`{"template":"image.generate","inputs":{"prompt":"a red cube","width":512,"height":512,"steps":4}}`))
	if create.Code != http.StatusAccepted {
		t.Fatalf("create = %d %s", create.Code, create.Body.String())
	}
	job, _ := decode(t, create)["job"].(map[string]any)
	jobID, _ := job["id"].(string)
	if jobID == "" {
		t.Fatal("no job id")
	}

	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		path := "/v1/jobs/" + jobID
		if method == http.MethodGet {
			path += "/output"
		}
		if response := env.request(method, path, bob, nil); response.Code != http.StatusNotFound {
			t.Fatalf("cross-key %s = %d", method, response.Code)
		}
	}

	own := env.request(http.MethodGet, "/v1/jobs/"+jobID, alice, nil)
	if own.Code != http.StatusOK {
		t.Fatalf("own job = %d %s", own.Code, own.Body.String())
	}
	body := decode(t, own)
	outputs, _ := body["outputs"].([]any)
	if len(outputs) != 1 {
		t.Fatalf("outputs = %#v", outputs)
	}
	output := env.request(http.MethodGet, "/v1/jobs/"+jobID+"/output?index=0", alice, nil)
	if output.Code != http.StatusOK || !bytes.Equal(output.Body.Bytes(), testPNG) {
		t.Fatalf("output = %d %d bytes", output.Code, output.Body.Len())
	}
	if response := env.request(http.MethodDelete, "/v1/jobs/"+jobID, alice, nil); response.Code != http.StatusNoContent {
		t.Fatalf("own delete = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/jobs/"+jobID, alice, nil); response.Code != http.StatusNotFound {
		t.Fatalf("deleted job = %d", response.Code)
	}

	records, err := env.audit.Recent(context.Background(), 20)
	if err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	for _, record := range records {
		found[record.Action] = true
		if strings.Contains(record.Detail, "red cube") {
			t.Fatal("audit stored the prompt")
		}
	}
	for _, action := range []string{"job.create", "job.complete", "job.delete"} {
		if !found[action] {
			t.Fatalf("missing audit action %s in %#v", action, records)
		}
	}
}

func TestBodyLimits(t *testing.T) {
	env := newTestEnv(t, false)
	_, control := env.createKey(t, []string{"control", "keys:manage"}, 100, 1, 10)
	_, generate := env.createKey(t, []string{"generate"}, 100, 1, 10)

	largeControl := httptest.NewRequest(http.MethodPost, "/v1/control/unload", nil)
	largeControl.Header.Set("Authorization", "Bearer "+control)
	largeControl.ContentLength = config.MaxRequestBytes + 1
	record := httptest.NewRecorder()
	env.handler.ServeHTTP(record, largeControl)
	if record.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("8 MiB cap = %d", record.Code)
	}

	largePrompt := httptest.NewRequest(http.MethodPost, "/v1/jobs", nil)
	largePrompt.Header.Set("Authorization", "Bearer "+generate)
	largePrompt.ContentLength = config.MaxPromptBytes + 1
	record = httptest.NewRecorder()
	env.handler.ServeHTTP(record, largePrompt)
	if record.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("4 MiB cap = %d", record.Code)
	}

	largeUpload := httptest.NewRequest(http.MethodPost, "/v1/uploads", nil)
	largeUpload.Header.Set("Authorization", "Bearer "+generate)
	largeUpload.ContentLength = config.MaxUploadBytes + 1
	record = httptest.NewRecorder()
	env.handler.ServeHTTP(record, largeUpload)
	if record.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("32 MiB cap = %d", record.Code)
	}

	var multipartBody bytes.Buffer
	writer := multipart.NewWriter(&multipartBody)
	part, err := writer.CreateFormFile("image", "tiny.png")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(testPNG)
	_ = writer.Close()
	upload := httptest.NewRequest(http.MethodPost, "/v1/uploads", &multipartBody)
	upload.Header.Set("Authorization", "Bearer "+generate)
	upload.Header.Set("Content-Type", writer.FormDataContentType())
	record = httptest.NewRecorder()
	env.handler.ServeHTTP(record, upload)
	if record.Code != http.StatusCreated {
		t.Fatalf("valid upload = %d %s", record.Code, record.Body.String())
	}
}

func TestRateAndConcurrencyAndBudget(t *testing.T) {
	env := newTestEnv(t, false)
	_, limited := env.createKey(t, []string{"control"}, 1, 1, 10)
	if response := env.request(http.MethodGet, "/v1/control/status", limited, nil); response.Code != http.StatusOK {
		t.Fatalf("first rate request = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/control/status", limited, nil); response.Code != http.StatusTooManyRequests {
		t.Fatalf("rate limit = %d", response.Code)
	}

	_, generate := env.createKey(t, []string{"generate"}, 100, 1, 1)
	body := []byte(`{"template":"image.generate","inputs":{"prompt":"hello"}}`)
	first := env.request(http.MethodPost, "/v1/jobs", generate, body)
	if first.Code != http.StatusAccepted {
		t.Fatalf("first job = %d %s", first.Code, first.Body.String())
	}
	job, _ := decode(t, first)["job"].(map[string]any)
	jobID, _ := job["id"].(string)
	if second := env.request(http.MethodPost, "/v1/jobs", generate, body); second.Code != http.StatusTooManyRequests {
		t.Fatalf("concurrency limit = %d %s", second.Code, second.Body.String())
	}
	if response := env.request(http.MethodGet, "/v1/jobs/"+jobID, generate, nil); response.Code != http.StatusOK {
		t.Fatalf("finish job = %d", response.Code)
	}
	third := env.request(http.MethodPost, "/v1/jobs", generate, body)
	if third.Code != http.StatusTooManyRequests || errorCode(decode(t, third)) != "budget_exhausted" {
		t.Fatalf("budget limit = %d %s", third.Code, third.Body.String())
	}
}

func TestRawRoutesAreAbsent(t *testing.T) {
	env := newTestEnv(t, false)
	_, control := env.createKey(t, []string{"control"}, 100, 1, 10)
	_, generate := env.createKey(t, []string{"generate"}, 100, 1, 10)

	for _, path := range []string{"/prompt", "/upload", "/history/x", "/view", "/free", "/manager", "/v1/prompt", "/v1/upload"} {
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			if response := env.request(method, path, generate, []byte("{}")); response.Code != http.StatusNotFound {
				t.Fatalf("%s %s = %d", method, path, response.Code)
			}
		}
	}
	if response := env.request(http.MethodGet, "/v1/control/status", control, nil); response.Code != http.StatusOK {
		t.Fatalf("control route = %d", response.Code)
	}
}

func TestTemplateValidation(t *testing.T) {
	env := newTestEnv(t, false)
	_, token := env.createKey(t, []string{"generate"}, 100, 1, 10)

	cases := []string{
		`{"template":"unknown","inputs":{}}`,
		`{"template":"image.generate","inputs":{"prompt":"ok","unknown":true}}`,
		`{"template":"image.generate","inputs":{}}`,
		`{"template":"image.generate","inputs":{"prompt":3}}`,
		`{"template":"image.generate","inputs":{"prompt":"ok","width":63}}`,
		`{"template":"image.generate","inputs":{"prompt":"ok","steps":51}}`,
		`{"template":"image.generate","inputs":{"prompt":"` + strings.Repeat("x", 2001) + `"}}`,
	}
	for _, body := range cases {
		response := env.request(http.MethodPost, "/v1/jobs", token, []byte(body))
		if response.Code != http.StatusUnprocessableEntity {
			t.Fatalf("template validation %d %s: %d", response.Code, body, response.Code)
		}
	}
	if env.comfy.promptCalls != 0 {
		t.Fatalf("invalid templates reached ComfyUI: %d", env.comfy.promptCalls)
	}
}

func TestKeyManagement(t *testing.T) {
	env := newTestEnv(t, false)
	_, manager := env.createKey(t, []string{"control", "keys:manage"}, 100, 1, 10)

	create := env.request(http.MethodPost, "/v1/keys", manager, []byte(`{"name":"client","scopes":["generate"],"expires_in_days":2,"rate_limit":10,"concurrency":1,"job_budget":5}`))
	if create.Code != http.StatusCreated {
		t.Fatalf("create key = %d %s", create.Code, create.Body.String())
	}
	body := decode(t, create)
	token, _ := body["token"].(string)
	if token == "" {
		t.Fatal("no key token")
	}
	if response := env.request(http.MethodGet, "/v1/jobs/missing", token, nil); response.Code != http.StatusNotFound {
		t.Fatalf("new key auth = %d", response.Code)
	}
	list := env.request(http.MethodGet, "/v1/keys", manager, nil)
	if list.Code != http.StatusOK || !strings.Contains(list.Body.String(), "client") {
		t.Fatalf("key list = %d %s", list.Code, list.Body.String())
	}
	key, err := env.keys.Authenticate(context.Background(), token)
	if err != nil {
		t.Fatal(err)
	}
	if response := env.request(http.MethodDelete, "/v1/keys/"+key.ID, manager, nil); response.Code != http.StatusNoContent {
		t.Fatalf("revoke = %d", response.Code)
	}
	if response := env.request(http.MethodGet, "/v1/jobs/missing", token, nil); response.Code != http.StatusUnauthorized {
		t.Fatalf("revoked key auth = %d", response.Code)
	}
}

func TestHealthIsPublic(t *testing.T) {
	env := newTestEnv(t, false)
	response := env.request(http.MethodGet, "/health", "", nil)
	if response.Code != http.StatusOK {
		t.Fatalf("health = %d %s", response.Code, response.Body.String())
	}
	body := decode(t, response)
	if body["ok"] != true {
		t.Fatalf("health ok = %#v", body["ok"])
	}
	if body["service"] != "nulaunchpad-comfyui-gateway" {
		t.Fatalf("health service = %#v", body["service"])
	}
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("health cache header = %q", response.Header().Get("Cache-Control"))
	}
}

func TestRedirectIsNotFollowed(t *testing.T) {
	env := newTestEnv(t, true)
	_, token := env.createKey(t, []string{"control"}, 100, 1, 10)
	response := env.request(http.MethodGet, "/v1/control/status", token, nil)
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d", response.Code)
	}
	server, _ := decode(t, response)["server"].(map[string]any)
	if server["reachable"] != false {
		t.Fatalf("redirect was followed: %#v", server)
	}
	if env.comfy.otherHits != 0 {
		t.Fatalf("redirect target was requested %d times", env.comfy.otherHits)
	}
}

func TestPrivateOriginIsDeniedWithoutOptIn(t *testing.T) {
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer fake.Close()
	client, err := comfy.New(comfy.Options{Origin: fake.URL, AllowPrivate: false})
	if err == nil {
		_, err = client.SystemStats(context.Background())
	}
	if err == nil {
		t.Fatal("private origin was allowed without opt-in")
	}
}

func TestAuditContainsNoSecret(t *testing.T) {
	env := newTestEnv(t, false)
	_, token := env.createKey(t, []string{"control"}, 100, 1, 10)
	if response := env.request(http.MethodPost, "/v1/control/load", token, []byte(`{"preset":"qwen"}`)); response.Code != http.StatusAccepted {
		t.Fatalf("load = %d", response.Code)
	}
	records, err := env.audit.Recent(context.Background(), 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(records) == 0 {
		t.Fatal("no audit rows")
	}
	for _, record := range records {
		if strings.Contains(record.Detail, "gwk_") || strings.Contains(record.Detail, token) {
			t.Fatal("audit stored a key")
		}
	}
}

// Keep the compiler honest about the shared SQLite handle used by the
// registry and the job store.
var _ *sql.DB
var _ = io.Discard
