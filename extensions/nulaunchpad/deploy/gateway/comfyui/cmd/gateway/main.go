package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/audit"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/comfy"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/config"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/gateway"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/jobs"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/keys"
	"nupanel.local/nulaunchpad/comfyui-gateway/internal/limit"
)

func main() {
	if len(os.Args) < 2 {
		log.Fatal("usage: gateway serve | gateway key create|list|revoke")
	}

	switch os.Args[1] {
	case "serve":
		serve()
	case "key":
		keyCommand(os.Args[2:])
	default:
		log.Fatalf("unknown command %q", os.Args[1])
	}
}

func serve() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(cfg.OutputDir, 0o700); err != nil {
		log.Fatal(err)
	}
	registry, err := keys.Open(cfg.Database, []byte(cfg.KeyPepper))
	if err != nil {
		log.Fatal(err)
	}
	defer registry.Close()

	store, err := jobs.Open(registry.DB(), cfg.OutputDir)
	if err != nil {
		log.Fatal(err)
	}
	auditStore, err := audit.New(registry.DB())
	if err != nil {
		log.Fatal(err)
	}
	client, err := comfy.New(comfy.Options{
		Origin: cfg.ComfyUIOrigin, AllowPrivate: cfg.AllowPrivateOrigin,
		Timeout: cfg.ComfyUITimeout, MaxResponse: cfg.MaxComfyUIResponse,
	})
	if err != nil {
		log.Fatal(err)
	}
	app, err := gateway.New(gateway.Options{
		Config: cfg, Keys: registry, Jobs: store, Audit: auditStore,
		Comfy: client, Limiter: limit.New(),
	})
	if err != nil {
		log.Fatal(err)
	}

	server := &http.Server{
		Addr:              cfg.Listen,
		Handler:           app.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	app.Cleanup(context.Background())
	go func() {
		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for range ticker.C {
			app.Cleanup(context.Background())
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	certFile, keyFile := os.Getenv("GATEWAY_TLS_CERT"), os.Getenv("GATEWAY_TLS_KEY")
	go func() {
		log.Printf("ComfyUI gateway listening on %s; origin %s; private-origin=%t; tls=%t", cfg.Listen, cfg.ComfyUIOrigin, cfg.AllowPrivateOrigin, certFile != "" && keyFile != "")
		var err error
		if certFile != "" && keyFile != "" {
			err = server.ListenAndServeTLS(certFile, keyFile)
		} else {
			err = server.ListenAndServe()
		}
		if err != nil && err != http.ErrServerClosed {
			log.Printf("gateway listen: %v", err)
			stop <- syscall.SIGTERM
		}
	}()
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = server.Shutdown(ctx)
}

func keyCommand(args []string) {
	if len(args) == 0 {
		log.Fatal("usage: gateway key create|list|revoke")
	}
	if len(args) == 1 && args[0] == "list" {
		registry := openRegistry()
		defer registry.Close()
		list, err := registry.List(context.Background())
		if err != nil {
			log.Fatal(err)
		}
		for _, key := range list {
			revoked := ""
			if key.RevokedAt != nil {
				revoked = " revoked=" + key.RevokedAt.Format(time.RFC3339)
			}
			fmt.Printf("%s scope=%s expires=%s used=%d/%d%s\n",
				key.ID, strings.Join(key.Scopes, ","), key.ExpiresAt.Format(time.RFC3339),
				key.JobsUsed, key.JobBudget, revoked)
		}
		return
	}
	if len(args) < 2 {
		log.Fatal("usage: gateway key create|list|revoke")
	}

	registry := openRegistry()
	defer registry.Close()

	switch args[0] {
	case "create":
		fs := flag.NewFlagSet("key create", flag.ExitOnError)
		name := fs.String("name", "", "key name")
		scopes := fs.String("scopes", "generate", "comma-separated scopes")
		days := fs.Int("days", 30, "days until expiry")
		rate := fs.Int("rate", 60, "requests per minute")
		concurrency := fs.Int("concurrency", 1, "active jobs")
		budget := fs.Int("budget", 100, "total jobs; -1 for unlimited")
		_ = fs.Parse(args[1:])
		key, token, err := registry.Create(context.Background(), keys.CreateInput{
			Name: *name, Scopes: strings.Split(*scopes, ","),
			ExpiresAt: time.Now().Add(time.Duration(*days) * 24 * time.Hour),
			RateLimit: *rate, Concurrency: *concurrency, JobBudget: *budget,
		})
		if err != nil {
			log.Fatal(err)
		}
		fmt.Printf("key_id=%s\n%s\n", key.ID, token)
	case "revoke":
		if err := registry.Revoke(context.Background(), args[1]); err != nil {
			log.Fatal(err)
		}
		fmt.Println("revoked")
	default:
		log.Fatalf("unknown key command %q", args[0])
	}
}

func openRegistry() *keys.Registry {
	path := envOr("GATEWAY_DATABASE", "")
	pepper := envOr("GATEWAY_KEY_PEPPER", "")
	if path == "" || len(pepper) < 32 {
		log.Fatal("GATEWAY_DATABASE and GATEWAY_KEY_PEPPER (32+ characters) are required")
	}
	registry, err := keys.Open(path, []byte(pepper))
	if err != nil {
		log.Fatal(err)
	}

	return registry
}

func envOr(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}

	return fallback
}
