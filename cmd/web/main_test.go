package main

import "testing"

func TestLoadConfigAPIURL(t *testing.T) {
	for _, tc := range []struct {
		name, apiURL, apiBaseURL, want string
	}{
		{"default", "", "", "http://localhost:8081"},
		{"API_URL", "https://api.example.test/", "", "https://api.example.test"},
		{"API_BASE_URL", "", "https://api.example.test/", "https://api.example.test"},
		{"API_URL wins", "https://a.example.test", "https://b.example.test", "https://a.example.test"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("API_URL", tc.apiURL)
			t.Setenv("API_BASE_URL", tc.apiBaseURL)
			t.Setenv("API_HEALTH_URL", "")
			cfg := loadConfig()
			if cfg.APIURL != tc.want {
				t.Fatalf("APIURL = %q, want %q", cfg.APIURL, tc.want)
			}
			if cfg.APIHealthURL != tc.want+"/health" {
				t.Fatalf("APIHealthURL = %q, want %q", cfg.APIHealthURL, tc.want+"/health")
			}
		})
	}
}
