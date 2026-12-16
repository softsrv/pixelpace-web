// Package apicheck watches the API's health endpoint from the web server, so
// an unreachable API shows up in the web server's own log. The web server
// never depends on the API to serve pages: browsers call the API directly.
package apicheck

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"time"
)

// Monitor polls an API health URL and logs each change between reachable and
// unreachable (and the first result either way), so a down API is logged
// once when it goes down and again when it recovers, not on every poll.
type Monitor struct {
	url      string
	interval time.Duration
	client   *http.Client
	log      *slog.Logger

	mu        sync.Mutex
	checked   bool
	reachable bool
	lastErr   error
}

// New returns a Monitor for healthURL, polled every interval.
func New(healthURL string, interval time.Duration, log *slog.Logger) *Monitor {
	return &Monitor{
		url:      healthURL,
		interval: interval,
		client:   &http.Client{Timeout: 5 * time.Second},
		log:      log,
	}
}

// Run checks the API now and then every interval until ctx ends.
func (m *Monitor) Run(ctx context.Context) {
	ticker := time.NewTicker(m.interval)
	defer ticker.Stop()
	for {
		m.Check(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// Check makes one health request and records (and, on a change, logs) the result.
func (m *Monitor) Check(ctx context.Context) error {
	err := m.probe(ctx)
	if ctx.Err() != nil {
		return err
	}
	m.mu.Lock()
	changed := !m.checked || m.reachable != (err == nil)
	m.checked, m.reachable, m.lastErr = true, err == nil, err
	m.mu.Unlock()
	if changed {
		if err != nil {
			m.log.Error("API unreachable; pages are still served, but they cannot load data until it is back",
				"url", m.url, "error", err)
		} else {
			m.log.Info("API reachable", "url", m.url)
		}
	}
	return err
}

// Status reports whether the last check reached the API, and that check's error.
func (m *Monitor) Status() (checked, reachable bool, lastErr error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.checked, m.reachable, m.lastErr
}

func (m *Monitor) probe(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.url, nil)
	if err != nil {
		return err
	}
	res, err := m.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("health check answered %s", res.Status)
	}
	return nil
}
