// Command fakecomfy is a local test double for ComfyUI. It never loads a model
// and it returns a tiny PNG. Use it only for gateway and Panel verification.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"
)

var png = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
	0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
	0x0d, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0xf0,
	0x1f, 0x00, 0x05, 0x00, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0x00, 0x00,
	0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
}

type state struct {
	mu      sync.Mutex
	prompts int
	jobs    map[string]time.Time
}

func main() {
	listen := flag.String("listen", "127.0.0.1:18188", "listen address")
	flag.Parse()
	s := &state{jobs: map[string]time.Time{}}
	mux := http.NewServeMux()
	mux.HandleFunc("/system_stats", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{
			"system":  map[string]any{"ram_total": 68719476736, "ram_free": 34359738368},
			"devices": []any{map[string]any{"name": "fake-mps", "vram_total": 25769803776, "vram_free": 12884901888}},
		})
	})
	mux.HandleFunc("/queue", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"queue_running": []any{}, "queue_pending": []any{}})
	})
	mux.HandleFunc("/object_info/CheckpointLoaderSimple", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"CheckpointLoaderSimple": map[string]any{"input": map[string]any{"required": map[string]any{
			"ckpt_name": []any{[]any{"v1-5-pruned-emsd.ckpt", "v1-5-pruned.safetensors"}},
		}}}})
	})
	mux.HandleFunc("/object_info/UNETLoader", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"UNETLoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"unet_name": []any{[]any{"qwen_image_2.1_bf16.safetensors", "flux-2-klein-4b.safetensors"}},
		}}}})
	})
	mux.HandleFunc("/object_info/CLIPLoader", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"CLIPLoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"clip_name": []any{[]any{"qwen3vl_8b_bf16.safetensors", "qwen_3_4b.safetensors"}},
		}}}})
	})
	mux.HandleFunc("/object_info/VAELoader", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"VAELoader": map[string]any{"input": map[string]any{"required": map[string]any{
			"vae_name": []any{[]any{"qwen_image_2.1_vae_bf16.safetensors", "flux2-vae.safetensors"}},
		}}}})
	})
	mux.HandleFunc("/object_info/LoraLoaderModelOnly", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{"LoraLoaderModelOnly": map[string]any{"input": map[string]any{"required": map[string]any{
			"lora_name": []any{[]any{"qwen21_lightning_v2rl_4step_lora.safetensors"}},
		}}}})
	})
	mux.HandleFunc("/prompt", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "invalid JSON", http.StatusBadRequest)
			return
		}
		s.mu.Lock()
		s.prompts++
		id := fmt.Sprintf("fake_prompt_%d", s.prompts)
		s.jobs[id] = time.Now()
		s.mu.Unlock()
		writeStatus(w, http.StatusOK, map[string]any{"prompt_id": id, "number": s.prompts})
	})
	mux.HandleFunc("/history/", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Path[len("/history/"):]
		s.mu.Lock()
		_, exists := s.jobs[id]
		s.mu.Unlock()
		if !exists {
			write(w, map[string]any{})
			return
		}
		write(w, map[string]any{id: map[string]any{
			"status": map[string]any{"status_str": "success", "completed": true},
			"outputs": map[string]any{"7": map[string]any{"images": []any{map[string]any{
				"filename": "fake.png", "subfolder": "", "type": "output",
			}}}},
		}})
	})
	mux.HandleFunc("/view", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(png)
	})
	mux.HandleFunc("/free", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	})
	log.Printf("fake ComfyUI on %s", *listen)
	log.Fatal(http.ListenAndServe(*listen, mux))
}

func write(w http.ResponseWriter, value any) {
	writeStatus(w, http.StatusOK, value)
}

func writeStatus(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
