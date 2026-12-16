package apicheck

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestMonitorLogsOnlyChanges(t *testing.T) {
	var healthy atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !healthy.Load() {
			http.Error(w, "down", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	var buf bytes.Buffer
	m := New(srv.URL, time.Hour, slog.New(slog.NewTextHandler(&buf, nil)))
	ctx := context.Background()

	if err := m.Check(ctx); err == nil {
		t.Fatal("Check: want an error while the API is down")
	}
	_ = m.Check(ctx)
	if got := strings.Count(buf.String(), "API unreachable"); got != 1 {
		t.Fatalf("logged unreachable %d times, want once:\n%s", got, buf.String())
	}

	healthy.Store(true)
	if err := m.Check(ctx); err != nil {
		t.Fatalf("Check after recovery: %v", err)
	}
	_ = m.Check(ctx)
	if got := strings.Count(buf.String(), "API reachable"); got != 1 {
		t.Fatalf("logged reachable %d times, want once:\n%s", got, buf.String())
	}
	if checked, reachable, _ := m.Status(); !checked || !reachable {
		t.Fatalf("Status = checked %v reachable %v, want both true", checked, reachable)
	}
}

func TestMonitorUnreachableHost(t *testing.T) {
	var buf bytes.Buffer
	// Port 1 on loopback: the connection is refused at once.
	m := New("http://127.0.0.1:1/health", time.Hour, slog.New(slog.NewTextHandler(&buf, nil)))
	if err := m.Check(context.Background()); err == nil {
		t.Fatal("Check: want an error for an unreachable API")
	}
	if !strings.Contains(buf.String(), "API unreachable") {
		t.Fatalf("log = %q, want the unreachable error", buf.String())
	}
}
