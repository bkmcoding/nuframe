// Package config loads the gateway's explicit, non-secret configuration.
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	MaxUploadBytes  int64 = 32 << 20
	MaxPromptBytes  int64 = 4 << 20
	MaxRequestBytes int64 = 8 << 20
	Version               = "2.0.0"
)

type Config struct {
	Listen             string
	ComfyUIOrigin      string
	Database           string
	OutputDir          string
	KeyPepper          string
	AllowPrivateOrigin bool
	ImageCheckpoint    string
	OutputRetention    time.Duration
	AuditRetention     time.Duration
	ComfyUITimeout     time.Duration
	MaxComfyUIResponse int64
}

func Load() (Config, error) {
	c := Config{
		Listen:             env("GATEWAY_LISTEN", "127.0.0.1:8190"),
		ComfyUIOrigin:      strings.TrimSpace(os.Getenv("COMFYUI_ORIGIN")),
		Database:           strings.TrimSpace(os.Getenv("GATEWAY_DATABASE")),
		OutputDir:          strings.TrimSpace(os.Getenv("GATEWAY_OUTPUT_DIR")),
		KeyPepper:          os.Getenv("GATEWAY_KEY_PEPPER"),
		AllowPrivateOrigin: envBool("GATEWAY_ALLOW_PRIVATE_ORIGIN", false),
		ImageCheckpoint:    env("GATEWAY_IMAGE_CHECKPOINT", "v1-5-pruned-emsd.ckpt"),
		OutputRetention:    envDays("GATEWAY_OUTPUT_RETENTION_DAYS", 7),
		AuditRetention:     envDays("GATEWAY_AUDIT_RETENTION_DAYS", 30),
		ComfyUITimeout:     envDuration("GATEWAY_COMFYUI_TIMEOUT", 15*time.Second),
		MaxComfyUIResponse: envInt64("GATEWAY_COMFYUI_MAX_RESPONSE", 8<<20),
	}

	if c.ComfyUIOrigin == "" {
		return Config{}, fmt.Errorf("COMFYUI_ORIGIN is required")
	}
	if c.Database == "" {
		return Config{}, fmt.Errorf("GATEWAY_DATABASE is required")
	}
	if c.OutputDir == "" {
		return Config{}, fmt.Errorf("GATEWAY_OUTPUT_DIR is required")
	}
	if len(c.KeyPepper) < 32 {
		return Config{}, fmt.Errorf("GATEWAY_KEY_PEPPER must be at least 32 characters")
	}
	if c.ImageCheckpoint == "" {
		return Config{}, fmt.Errorf("GATEWAY_IMAGE_CHECKPOINT must not be empty")
	}
	if c.OutputRetention < 24*time.Hour || c.OutputRetention > 365*24*time.Hour {
		return Config{}, fmt.Errorf("GATEWAY_OUTPUT_RETENTION_DAYS must be between 1 and 365")
	}
	if c.AuditRetention < 24*time.Hour || c.AuditRetention > 3650*24*time.Hour {
		return Config{}, fmt.Errorf("GATEWAY_AUDIT_RETENTION_DAYS must be between 1 and 3650")
	}
	if c.ComfyUITimeout < time.Second || c.ComfyUITimeout > 60*time.Second {
		return Config{}, fmt.Errorf("GATEWAY_COMFYUI_TIMEOUT must be between 1s and 60s")
	}
	if c.MaxComfyUIResponse < 1<<20 || c.MaxComfyUIResponse > 64<<20 {
		return Config{}, fmt.Errorf("GATEWAY_COMFYUI_MAX_RESPONSE must be between 1 MiB and 64 MiB")
	}

	return c, nil
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}

	return fallback
}

func envBool(key string, fallback bool) bool {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}

	parsed, err := strconv.ParseBool(value)
	if err != nil {
		return fallback
	}

	return parsed
}

func envDays(key string, fallback int) time.Duration {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return time.Duration(fallback) * 24 * time.Hour
	}

	days, err := strconv.Atoi(value)
	if err != nil || days < 1 || days > 3650 {
		return time.Duration(fallback) * 24 * time.Hour
	}

	return time.Duration(days) * 24 * time.Hour
}

func envDuration(key string, fallback time.Duration) time.Duration {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}

	parsed, err := time.ParseDuration(value)
	if err != nil {
		return fallback
	}

	return parsed
}

func envInt64(key string, fallback int64) int64 {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}

	parsed, err := strconv.ParseInt(value, 10, 64)
	if err != nil {
		return fallback
	}

	return parsed
}
