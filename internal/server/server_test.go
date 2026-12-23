package server

import (
	"errors"
	"html"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/softsrv/pixelpace-web/web"
)

type fakeAPI struct {
	checked, reachable bool
}

func (f fakeAPI) Status() (bool, bool, error) {
	if f.checked && !f.reachable {
		return true, false, errors.New("connection refused")
	}
	return f.checked, f.reachable, nil
}

func newTestServer(t *testing.T, api APIStatus) http.Handler {
	t.Helper()
	h, err := New(web.FS, Config{APIURL: "https://api.pixelpace.test/", DevMode: true}, api, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return h
}

func get(t *testing.T, h http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

// Every page renders without the API: pages are static shells.
func TestPagesRenderWithAPIDown(t *testing.T) {
	h := newTestServer(t, fakeAPI{checked: true, reachable: false})
	paths := map[string]int{
		"/": 200, "/login": 200, "/register": 200, "/forgot-password": 200,
		"/reset-password": 200, "/verify-email": 200, "/dashboard": 200,
		"/leaderboards": 200, "/profile": 200, "/rooms/abc/lobby": 200,
		"/rooms/abc/race": 200, "/join/ABC123": 200, "/nope": 404,
	}
	for path, want := range paths {
		rec := get(t, h, path)
		if rec.Code != want {
			t.Errorf("GET %s: status %d, want %d", path, rec.Code, want)
		}
		body := rec.Body.String()
		if !strings.Contains(body, `<meta name="pp-api-url" content="https://api.pixelpace.test"`) {
			t.Errorf("GET %s: page does not carry the API URL", path)
		}
		if strings.Contains(body, "hx-") {
			t.Errorf("GET %s: page still has HTMX attributes", path)
		}
		if path == "/" {
			assertLandingCopy(t, body)
		}
	}
}

func normalizeHTMLWhitespace(s string) string {
	return strings.Join(strings.FieldsFunc(s, func(r rune) bool {
		return strings.ContainsRune(" \t\n\r\f", r)
	}), " ")
}

func assertLandingCopy(t *testing.T, body string) {
	t.Helper()
	// Isolate the title before matching its tagline and the paragraph directly after it.
	markup := regexp.MustCompile(`(?s)<!--.*?-->`).ReplaceAllString(body, "")
	var title, afterTitle string
	if match := regexp.MustCompile(`(?s)<h1\s+id="pp-hero-title"[^>]*>(.*?)</h1>(.*)`).FindStringSubmatch(markup); match != nil {
		title, afterTitle = match[1], match[2]
	}
	for _, check := range []struct {
		element, scope, pattern, want string
	}{
		{
			"hero tagline", title,
			`</svg>\s*<span\s+[^>]*>([^<]*)</span>\s*$`,
			"Race anyone, from your erg",
		},
		{
			"hero paragraph", afterTitle,
			`^\s*<p\s+[^>]*>([^<]*)</p>`,
			"Live multiplayer rowing from home. Just pair your Concept2 PM5 over Bluetooth and start pulling.",
		},
		{
			"erg heading", markup,
			`<h2\s+id="pp-erg-title"[^>]*>([^<]*)</h2>`,
			"Your erg is the controller",
		},
	} {
		match := regexp.MustCompile(check.pattern).FindStringSubmatch(check.scope)
		if match == nil {
			t.Errorf("GET /: could not find %s text", check.element)
			continue
		}
		if got := normalizeHTMLWhitespace(html.UnescapeString(match[1])); got != check.want {
			t.Errorf("GET /: %s = %q, want %q", check.element, got, check.want)
		}
	}

	normalizedBody := normalizeHTMLWhitespace(body)
	for _, old := range []string{
		"Real-time rowing races",
		"PixelPace is real-time rowing races on a connected rowing machine.",
		"Connect a Concept2 PM5 over Bluetooth and race rowers anywhere, stroke for stroke, from home.",
		"Your erg is the joystick",
	} {
		if strings.Contains(normalizedBody, old) {
			t.Errorf("GET /: response still contains former copy %q", old)
		}
	}
}

func TestHealthReportsAPIState(t *testing.T) {
	cases := []struct {
		api  APIStatus
		want string
	}{
		{nil, `"api":"unknown"`},
		{fakeAPI{}, `"api":"unknown"`},
		{fakeAPI{checked: true}, `"api":"unreachable"`},
		{fakeAPI{checked: true, reachable: true}, `"api":"reachable"`},
	}
	for _, c := range cases {
		rec := get(t, newTestServer(t, c.api), "/health")
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), c.want) {
			t.Errorf("health = %d %s, want 200 with %s", rec.Code, rec.Body.String(), c.want)
		}
	}
}

func TestCSPAllowsTheAPI(t *testing.T) {
	csp := get(t, newTestServer(t, nil), "/").Header().Get("Content-Security-Policy")
	for _, want := range []string{"https://api.pixelpace.test", "wss://api.pixelpace.test"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP %q lacks %s", csp, want)
		}
	}
}

func TestStaticAssets(t *testing.T) {
	h := newTestServer(t, nil)
	for _, path := range []string{"/static/js/api.mjs", "/static/js/app.js", "/static/js/pages/profile.mjs"} {
		if rec := get(t, h, path); rec.Code != http.StatusOK {
			t.Errorf("GET %s: status %d", path, rec.Code)
		}
	}
}
