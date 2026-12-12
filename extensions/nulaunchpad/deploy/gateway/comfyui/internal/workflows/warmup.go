package workflows

import (
	"errors"
	"math/rand"
	"strings"
)

const WarmSize = 64

var ErrUnknownPreset = errors.New("unknown warm-up preset")

type Preset struct {
	ID    string
	Label string
}

var Presets = []Preset{
	{ID: "qwen", Label: "Qwen-Image 2.1 Lightning"},
	{ID: "klein", Label: "FLUX.2 Klein"},
	{ID: "checkpoint", Label: "Installed checkpoint"},
}

type RequiredFile struct {
	Class string `json:"class"`
	Input string `json:"input"`
	File  string `json:"file"`
}

func PresetExists(id string) bool {
	return id == "qwen" || id == "klein" || id == "checkpoint"
}

func RequiredFiles(id string) []RequiredFile {
	switch id {
	case "qwen":
		return []RequiredFile{
			{Class: "UNETLoader", Input: "unet_name", File: "qwen_image_2.1_bf16.safetensors"},
			{Class: "CLIPLoader", Input: "clip_name", File: "qwen3vl_8b_bf16.safetensors"},
			{Class: "VAELoader", Input: "vae_name", File: "qwen_image_2.1_vae_bf16.safetensors"},
			{Class: "LoraLoaderModelOnly", Input: "lora_name", File: "qwen21_lightning_v2rl_4step_lora.safetensors"},
		}
	case "klein":
		return []RequiredFile{
			{Class: "UNETLoader", Input: "unet_name", File: "flux-2-klein-4b.safetensors"},
			{Class: "CLIPLoader", Input: "clip_name", File: "qwen_3_4b.safetensors"},
			{Class: "VAELoader", Input: "vae_name", File: "flux2-vae.safetensors"},
		}
	default:
		return nil
	}
}

func Warmup(preset, checkpoint string) (map[string]any, error) {
	seed := rand.Int63n(1<<62 - 1)

	switch preset {
	case "qwen":
		return qwenWarmup(seed), nil
	case "klein":
		return kleinWarmup(seed), nil
	case "checkpoint":
		checkpoint = strings.TrimSpace(checkpoint)
		if checkpoint == "" || len([]rune(checkpoint)) > 200 || strings.ContainsRune(checkpoint, 0) {
			return nil, ErrUnknownPreset
		}

		return checkpointWarmup(checkpoint, seed), nil
	default:
		return nil, ErrUnknownPreset
	}
}

func qwenWarmup(seed int64) map[string]any {
	return map[string]any{
		"1": map[string]any{"class_type": "UNETLoader", "inputs": map[string]any{
			"unet_name": "qwen_image_2.1_bf16.safetensors", "weight_dtype": "default",
		}},
		"2": map[string]any{"class_type": "CLIPLoader", "inputs": map[string]any{
			"clip_name": "qwen3vl_8b_bf16.safetensors", "type": "qwen_image",
		}},
		"3": map[string]any{"class_type": "VAELoader", "inputs": map[string]any{
			"vae_name": "qwen_image_2.1_vae_bf16.safetensors",
		}},
		"4": map[string]any{"class_type": "TextEncodeQwenImage21", "inputs": map[string]any{
			"clip": []any{"2", 0}, "negative_prompt": "low quality, blurry, distorted",
			"prompt": "warm-up", "resolution": WarmSize, "vae": []any{"3", 0},
		}},
		"5": map[string]any{"class_type": "KSampler", "inputs": map[string]any{
			"cfg": 1, "denoise": 1, "latent_image": []any{"4", 2}, "model": []any{"10", 0},
			"negative": []any{"4", 1}, "positive": []any{"4", 0}, "sampler_name": "euler",
			"scheduler": "simple", "seed": seed, "steps": 1,
		}},
		"6": map[string]any{"class_type": "VAEDecode", "inputs": map[string]any{
			"samples": []any{"5", 0}, "vae": []any{"3", 0},
		}},
		"7": map[string]any{"class_type": "SaveImage", "inputs": map[string]any{
			"filename_prefix": "nulaunchpad_warm", "images": []any{"6", 0},
		}},
		"10": map[string]any{"class_type": "LoraLoaderModelOnly", "inputs": map[string]any{
			"lora_name": "qwen21_lightning_v2rl_4step_lora.safetensors",
			"model":     []any{"1", 0}, "strength_model": 1,
		}},
	}
}

func kleinWarmup(seed int64) map[string]any {
	return map[string]any{
		"1": map[string]any{"class_type": "UNETLoader", "inputs": map[string]any{
			"unet_name": "flux-2-klein-4b.safetensors", "weight_dtype": "default",
		}},
		"2": map[string]any{"class_type": "CLIPLoader", "inputs": map[string]any{
			"clip_name": "qwen_3_4b.safetensors", "type": "flux2",
		}},
		"3": map[string]any{"class_type": "VAELoader", "inputs": map[string]any{
			"vae_name": "flux2-vae.safetensors",
		}},
		"4": map[string]any{"class_type": "CLIPTextEncode", "inputs": map[string]any{
			"clip": []any{"2", 0}, "text": "warm-up",
		}},
		"5": map[string]any{"class_type": "EmptyFlux2LatentImage", "inputs": map[string]any{
			"batch_size": 1, "height": WarmSize, "width": WarmSize,
		}},
		"6": map[string]any{"class_type": "Flux2Scheduler", "inputs": map[string]any{
			"height": WarmSize, "steps": 1, "width": WarmSize,
		}},
		"7": map[string]any{"class_type": "KSamplerSelect", "inputs": map[string]any{
			"sampler_name": "euler",
		}},
		"8": map[string]any{"class_type": "SamplerCustom", "inputs": map[string]any{
			"add_noise": true, "cfg": 1, "latent_image": []any{"5", 0}, "model": []any{"1", 0},
			"negative": []any{"4", 0}, "noise_seed": seed, "positive": []any{"4", 0},
			"sampler": []any{"7", 0}, "sigmas": []any{"6", 0},
		}},
		"9": map[string]any{"class_type": "VAEDecode", "inputs": map[string]any{
			"samples": []any{"8", 0}, "vae": []any{"3", 0},
		}},
		"10": map[string]any{"class_type": "SaveImage", "inputs": map[string]any{
			"filename_prefix": "nulaunchpad_warm", "images": []any{"9", 0},
		}},
	}
}

func checkpointWarmup(checkpoint string, seed int64) map[string]any {
	return map[string]any{
		"3": map[string]any{"class_type": "KSampler", "inputs": map[string]any{
			"cfg": 7, "denoise": 1, "latent_image": []any{"5", 0}, "model": []any{"4", 0},
			"negative": []any{"7", 0}, "positive": []any{"6", 0}, "sampler_name": "euler",
			"scheduler": "normal", "seed": seed, "steps": 1,
		}},
		"4": map[string]any{"class_type": "CheckpointLoaderSimple", "inputs": map[string]any{"ckpt_name": checkpoint}},
		"5": map[string]any{"class_type": "EmptyLatentImage", "inputs": map[string]any{
			"batch_size": 1, "height": WarmSize, "width": WarmSize,
		}},
		"6": map[string]any{"class_type": "CLIPTextEncode", "inputs": map[string]any{"clip": []any{"4", 1}, "text": "warm-up"}},
		"7": map[string]any{"class_type": "CLIPTextEncode", "inputs": map[string]any{"clip": []any{"4", 1}, "text": "low quality, blurry, distorted"}},
		"8": map[string]any{"class_type": "VAEDecode", "inputs": map[string]any{
			"samples": []any{"3", 0}, "vae": []any{"4", 2},
		}},
		"9": map[string]any{"class_type": "SaveImage", "inputs": map[string]any{
			"filename_prefix": "nulaunchpad_warm", "images": []any{"8", 0},
		}},
	}
}
