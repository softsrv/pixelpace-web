// Command web serves PixelPace's browser UI. It needs no database and no
// session of its own: the pages it serves call the API directly. It starts
// and keeps serving whether or not the API is reachable, logging when it is
// not.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/softsrv/pixelpace-web/internal/apicheck"
	"github.com/softsrv/pixelpace-web/internal/server"
	"github.com/softsrv/pixelpace-web/web"
)

const (
	defaultPort   = "8080"
	defaultAPIURL = "http://localhost:8081"
)

type config struct {
	AppEnv string
	Port   string
	// APIURL is the API's public URL: the one browsers call.
	APIURL string
	// APIHealthURL is where this server checks the API's health. It defaults
	// to APIURL's /health, but inside a container network the API is often
	// reached at a different address (e.g. http://api:8081) than browsers use.
	APIHealthURL        string
	APICheckInterval    time.Duration
	DevMode, SecureHSTS bool
}

func loadConfig() config {
	cfg := config{
		AppEnv: getEnv("APP_ENV", "development"),
		Port:   getEnv("PORT", defaultPort),
		// API_URL wins; API_BASE_URL is the API's own name for its public URL,
		// so one environment file shared by both services can state it once.
		APIURL: strings.TrimRight(getEnv("API_URL", getEnv("API_BASE_URL", defaultAPIURL)), "/"),
	}
	cfg.APIHealthURL = getEnv("API_HEALTH_URL", cfg.APIURL+"/health")
	interval, err := time.ParseDuration(getEnv("API_CHECK_INTERVAL", "30s"))
	if err != nil || interval <= 0 {
		interval = 30 * time.Second
	}
	cfg.APICheckInterval = interval
	cfg.DevMode = cfg.AppEnv != "production"
	cfg.SecureHSTS = cfg.AppEnv == "production"
	return cfg
}

func main() {
	cfg := loadConfig()
	log := newLogger(cfg.AppEnv)
	slog.SetDefault(log)

	monitor := apicheck.New(cfg.APIHealthURL, cfg.APICheckInterval, log)
	handler, err := server.New(web.FS, server.Config{
		APIURL:  cfg.APIURL,
		DevMode: cfg.DevMode,
		Secure:  cfg.SecureHSTS,
	}, monitor, log)
	if err != nil {
		log.Error("build server", "error", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	// The API check only logs: a down API never stops the pages being served.
	go monitor.Run(ctx)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	go func() {
		log.Info("listening", "addr", srv.Addr, "env", cfg.AppEnv, "api_url", cfg.APIURL, "api_health_url", cfg.APIHealthURL)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen", "error", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	log.Info("shutdown signal received")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("graceful shutdown", "error", err)
	}
}

func getEnv(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func newLogger(env string) *slog.Logger {
	if env == "production" {
		return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	}
	return slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelDebug}))
}
