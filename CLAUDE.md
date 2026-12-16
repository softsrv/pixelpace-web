# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

pixelpace-web is PixelPace's browser UI. The Go server serves page shells and static assets only; it has no database, no session and no user data. Every page's script calls [pixelpace-api](https://github.com/softsrv/pixelpace-api) directly from the browser. [pixelpace-tools](https://github.com/softsrv/pixelpace-tools) runs the two together (with Postgres and Valkey): `compose.development.yaml` builds from the checkouts with live reload, `compose.production.yaml` runs the published images. Locally the repositories are checked out side by side.

## Commands

```bash
make run              # Build the CSS once, then serve on PORT (default 8080); reads ./.env
make build            # CSS, then compile to ./bin/web
make test             # Go tests and the JavaScript suite
make fmt              # gofmt the repo
make lint             # go vet ./...
make tailwind         # One-shot CSS build (web/static/css/dist/app.css, gitignored)
make tailwind-watch   # Watch mode
docker compose -f ../pixelpace-tools/compose.development.yaml up --build  # Whole stack; this server runs air (Dockerfile.dev, .air.toml) on the mounted source, rebuilding CSS and binary on change
make daisyui-install  # Download DaisyUI .mjs bundles (re-run on DaisyUI upgrades, commit the result)
make pixi-install     # Download the vendored PixiJS bundle (bump PIXI_VERSION, commit the result)
make docker-build     # Build the image
```

Run the JavaScript suite directly with Node from the repository root:

```bash
node --test web/static/js/*.test.mjs
```

## Architecture

| Package | Purpose |
|---|---|
| `cmd/web` | Bootstrap: configuration from the environment, the API health monitor, HTTP startup and graceful shutdown |
| `internal/server` | Routes, page rendering, `/static/`, `/health`, security headers (CSP) and request logging |
| `internal/apicheck` | Polls `API_HEALTH_URL` and logs only when the API's reachability changes; feeds `/health` |
| `web` | Embeds templates and static assets in the binary |
| `web/templates` | Page templates; `base.html` is the shared layout |
| `web/templates/partials` | Shared notices: error, flash, and the "race unavailable" panel (the connection-lost banner lives in `base.html`) |
| `web/static/js` | Page scripts and the PM5, race and track modules; `node:test` tests next to them |

### Pages are static shells

`internal/server` renders every page once, at startup, with `html/template`: the result is the same for every visitor, and carries only configuration (`<meta name="pp-api-url">`, `<meta name="pp-dev-mode">`, the page name in `data-page`). It never calls the API to render a page, so every route serves even when the API is down. Unknown paths get the not-found page with a 404.

### Talking to the API

- `api.mjs` is the only way pages reach the API: `apiFetch`/`apiGet`/`apiPost` call `API_URL` with `credentials: 'include'` and JSON bodies, retry a 401 once after `POST /auth/refresh`, and never throw. A network failure resolves to `{ ok: false, status: 0 }` and shows the connection-lost banner.
- `session.mjs` asks `GET /me` who is signed in; `requireUser` sends visitors without a session to `/login` (and unverified users to `/verify-email`).
- `dom.mjs` holds the small DOM helpers; each `pages/*.mjs` hydrates one page.
- The race socket URL comes from `wsUrl` (`ws:`/`wss:` on the API's host), not from the page's host.
- The API's session cookies are `SameSite=Lax`, so the web app and the API must be same-site (`localhost:8080` and `localhost:8081`, `pixelpace.app` and `api.pixelpace.app`), and the API's `WEB_BASE_URL` must be this app's origin.
- The CSP's `connect-src` allows `'self'`, the API origin and its WebSocket scheme; scripts load only from `'self'`. New external hosts need a CSP change in `internal/server`.

## Environment

Read from the environment (`make run` loads `./.env`; copy `.env.example`): `PORT` (default `8080`), `API_URL` (default `API_BASE_URL`, the name the shared compose env files use, then `http://localhost:8081`), `API_HEALTH_URL` (default `API_URL` + `/health`), `API_CHECK_INTERVAL` (default `30s`), `APP_ENV` (`production` hides dev tools and sends HSTS).

## Tech constraints

- Go stdlib first; propose libraries with rationale before adding.
- `html/template` only (not `text/template`) — auto-escaping prevents XSS.
- No server-side data: pages are shells, and scripts render API data with DOM APIs (`textContent`, not `innerHTML`, for anything from the API).
- No frontend framework: ES modules, Tailwind with DaisyUI for styling, and vendored Pixi (`web/static/js/vendor/pixi`) for the race track.

## Deploy and consumers

On pushes to `main` that pass CI, GitHub Actions publishes `trriplejay/pixelpace-web` to Docker Hub with `latest` and `sha-<short>` tags. The deployment stack in pixelpace-tools serves it behind Caddy at the site's domain.
