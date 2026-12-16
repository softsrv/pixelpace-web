BIN_DIR      := ./bin
PIXI_VERSION ?= 8.22.0

# Load .env if present (for local dev convenience)
-include .env
export

.PHONY: run build test test-js test-go fmt lint tailwind tailwind-watch \
        daisyui-install pixi-install docker-build clean

## ── Development ─────────────────────────────────────────────────────────────

# Builds the CSS once, then serves. Templates and static files are embedded,
# so restart after editing them (run `make tailwind-watch` alongside to keep
# the CSS current).
run: tailwind
	go run ./cmd/web

build: tailwind
	go build -ldflags="-s -w" -o $(BIN_DIR)/web ./cmd/web

## ── Quality ──────────────────────────────────────────────────────────────────

test: test-go test-js

test-go:
	go test ./...

test-js:
	node --test web/static/js/*.test.mjs

fmt:
	gofmt -w .

lint:
	go vet ./...

## ── CSS ──────────────────────────────────────────────────────────────────────

tailwind:
	tailwindcss -i ./web/static/css/app.css -o ./web/static/css/dist/app.css --minify

tailwind-watch:
	tailwindcss -i ./web/static/css/app.css -o ./web/static/css/dist/app.css --watch

# DaisyUI bundles are vendored next to app.css; re-run to upgrade, then commit.
daisyui-install:
	curl -sLo web/static/css/daisyui.mjs \
	  https://github.com/saadeghi/daisyui/releases/latest/download/daisyui.mjs
	curl -sLo web/static/css/daisyui-theme.mjs \
	  https://github.com/saadeghi/daisyui/releases/latest/download/daisyui-theme.mjs

# PixiJS (race track) is vendored; re-run to upgrade, then commit.
pixi-install:
	curl -sfLo web/static/js/vendor/pixi/pixi.min.js \
	  https://cdn.jsdelivr.net/npm/pixi.js@$(PIXI_VERSION)/dist/pixi.min.js
	curl -sfLo web/static/js/vendor/pixi/unsafe-eval.min.js \
	  https://cdn.jsdelivr.net/npm/pixi.js@$(PIXI_VERSION)/dist/packages/unsafe-eval.min.js
	curl -sfLo web/static/js/vendor/pixi/LICENSE \
	  https://cdn.jsdelivr.net/npm/pixi.js@$(PIXI_VERSION)/LICENSE

## ── Docker ───────────────────────────────────────────────────────────────────

docker-build:
	docker build -t pixelpace-web .

clean:
	rm -rf $(BIN_DIR) web/static/css/dist/*.css
