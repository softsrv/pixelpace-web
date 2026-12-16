// Package server serves PixelPace's web pages: the HTML shell of each route
// and the static assets. Pages carry no user data. The browser loads each
// page's script, which calls the API directly (at Config.APIURL) for the
// signed-in user's data and renders it into the page.
package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html/template"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Config is what the server needs to know about its environment.
type Config struct {
	// APIURL is the API's public base URL, as the browser reaches it.
	APIURL string
	// DevMode shows development-only tools, such as the rowing machine
	// simulator on the race page.
	DevMode bool
	// Secure adds Strict-Transport-Security (production, behind HTTPS).
	Secure bool
}

// APIStatus reports what the web server last learned about the API; it feeds
// /health. *apicheck.Monitor satisfies it.
type APIStatus interface {
	Status() (checked, reachable bool, lastErr error)
}

// PageData is the data every page template receives: configuration only,
// never anything about the user.
type PageData struct {
	APIURL  string
	DevMode bool
	// Page names the page, for its body's data-page attribute.
	Page string
}

// page is one route's template and name.
type page struct {
	pattern  string
	template string
	name     string
	status   int
}

// pages are the routes the web app serves. Every one renders the same way
// for every visitor; the page's script fills it in from the API.
var pages = []page{
	{"GET /{$}", "landing.html", "landing", http.StatusOK},
	{"GET /login", "auth/login.html", "login", http.StatusOK},
	{"GET /register", "auth/register.html", "register", http.StatusOK},
	{"GET /forgot-password", "auth/forgot-password.html", "forgot-password", http.StatusOK},
	{"GET /reset-password", "auth/reset-password.html", "reset-password", http.StatusOK},
	{"GET /verify-email", "auth/verify-email.html", "verify-email", http.StatusOK},
	{"GET /dashboard", "dashboard.html", "dashboard", http.StatusOK},
	{"GET /leaderboards", "leaderboards.html", "leaderboards", http.StatusOK},
	{"GET /profile", "profile.html", "profile", http.StatusOK},
	{"GET /rooms/{id}/lobby", "lobby.html", "lobby", http.StatusOK},
	{"GET /rooms/{id}/race", "race.html", "race", http.StatusOK},
	{"GET /join/{code}", "join.html", "join", http.StatusOK},
}

// notFoundPage is served for every other path.
var notFoundPage = page{"", "not-found.html", "not-found", http.StatusNotFound}

// New builds the web server's handler from the templates and static assets
// in fsys (with templates/ and static/ at its root).
func New(fsys fs.FS, cfg Config, api APIStatus, log *slog.Logger) (http.Handler, error) {
	cfg.APIURL = strings.TrimRight(cfg.APIURL, "/")
	base, err := template.ParseFS(fsys, "templates/base.html", "templates/partials/*.html")
	if err != nil {
		return nil, fmt.Errorf("parse base templates: %w", err)
	}
	render := func(p page) ([]byte, error) {
		t, err := base.Clone()
		if err != nil {
			return nil, err
		}
		if _, err := t.ParseFS(fsys, "templates/"+p.template); err != nil {
			return nil, fmt.Errorf("parse %s: %w", p.template, err)
		}
		var buf bytes.Buffer
		data := PageData{APIURL: cfg.APIURL, DevMode: cfg.DevMode, Page: p.name}
		if err := t.ExecuteTemplate(&buf, "base.html", data); err != nil {
			return nil, fmt.Errorf("render %s: %w", p.template, err)
		}
		return buf.Bytes(), nil
	}

	mux := http.NewServeMux()
	for _, p := range pages {
		body, err := render(p)
		if err != nil {
			return nil, err
		}
		mux.Handle(p.pattern, htmlHandler(p.status, body))
	}
	notFound, err := render(notFoundPage)
	if err != nil {
		return nil, err
	}
	mux.Handle("/", htmlHandler(notFoundPage.status, notFound))

	staticFS, err := fs.Sub(fsys, "static")
	if err != nil {
		return nil, err
	}
	mux.Handle("GET /static/", http.StripPrefix("/static/", http.FileServerFS(staticFS)))
	mux.HandleFunc("GET /health", healthHandler(api))

	csp := contentSecurityPolicy(cfg.APIURL)
	return logRequests(log, securityHeaders(csp, cfg.Secure, mux)), nil
}

func htmlHandler(status int, body []byte) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			_, _ = w.Write(body)
		}
	})
}

// healthHandler answers liveness: the web server is up whether or not the
// API is. The API's last known state is reported alongside, for operators.
func healthHandler(api APIStatus) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		body := map[string]string{"status": "ok", "api": "unknown"}
		if api != nil {
			if checked, reachable, _ := api.Status(); checked {
				body["api"] = "unreachable"
				if reachable {
					body["api"] = "reachable"
				}
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(body)
	}
}

// contentSecurityPolicy allows the page to reach its own origin and the API
// (HTTP and WebSocket) and nothing else.
func contentSecurityPolicy(apiURL string) string {
	connect := []string{"'self'"}
	if u, err := url.Parse(apiURL); err == nil && u.Host != "" {
		origin := u.Scheme + "://" + u.Host
		ws := "ws://" + u.Host
		if u.Scheme == "https" {
			ws = "wss://" + u.Host
		}
		connect = append(connect, origin, ws)
	}
	return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
		"connect-src " + strings.Join(connect, " ") + "; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
}

func securityHeaders(csp string, secure bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Content-Security-Policy", csp)
		if secure {
			h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func logRequests(log *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		if r.URL.Path == "/health" {
			return
		}
		log.Info("request", "method", r.Method, "path", r.URL.Path, "status", rec.status, "duration", time.Since(start))
	})
}
