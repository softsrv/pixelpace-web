# pixelpace-web

The browser UI of [PixelPace](https://pixelpace.app), a web app for racing other rowers in real time on Concept2 rowing machines. A small Go server serves the pages and static assets; the pages fetch everything else straight from [pixelpace-api](https://github.com/softsrv/pixelpace-api) in the browser, and the race page streams telemetry over the API's WebSocket. The web server never proxies to the API.

## Running it

The quickest way to run the whole application is the development stack in [pixelpace-tools](https://github.com/softsrv/pixelpace-tools), checked out next to this repository:

```sh
docker compose -f ../pixelpace-tools/compose.development.yaml up --build
```

That builds `Dockerfile.dev` and runs this server under [air](https://github.com/air-verse/air) (`.air.toml`) with this source tree mounted. Saving a Go file, template, stylesheet or script rebuilds the CSS and the binary and restarts the server on http://localhost:8080; reload the browser to see the change.

To run the web server on its own:

```sh
cp .env.example .env   # API_URL points at the API, default http://localhost:8081
make run               # builds the CSS, then serves on PORT (default 8080)
```

`make run` needs Go and the [Tailwind CSS standalone CLI](https://tailwindcss.com/blog/standalone-cli) (`tailwindcss`) on your `PATH`. Templates and static files are embedded in the binary, so restart after editing them; `make tailwind-watch` keeps the CSS current alongside.

The pages are usable only with the API running, but the web server doesn't need it. Without the API it still starts and serves every page, and logs that the API is unreachable (and again when it comes back). The landing page loads normally, and a page whose data call fails says it can't reach the servers.

## Configuration

Settings come from the environment (`make run` loads `./.env`):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Listening port |
| `API_URL` | `API_BASE_URL`, else `http://localhost:8081` | The API's public URL as the browser reaches it. Pages call it directly, and the Content-Security-Policy allows it (`connect-src`, including `ws:`/`wss:` for the race socket). |
| `API_HEALTH_URL` | `API_URL` + `/health` | Where the server checks the API's health, for logging only. In compose this is the API on the private network, e.g. `http://api:8081/health`. |
| `API_CHECK_INTERVAL` | `30s` | How often to check |
| `APP_ENV` | `development` | `development` shows the dev-only rowing machine simulator; `production` hides it and sends `Strict-Transport-Security` |

Sessions are httpOnly cookies set by the API, so the web app and the API must be on the same site: `localhost:8080` and `localhost:8081` in development, `pixelpace.app` and `api.pixelpace.app` in production. The API must list this app's origin as its `WEB_BASE_URL`.

`GET /health` reports the server's own status and the last API check.

## Development

```sh
make test        # Go tests and the JavaScript suite (node --test)
make fmt lint
make docker-build
```

See [CLAUDE.md](CLAUDE.md) for how the pages are built and how they talk to the API.

On pushes to `main` that pass CI, GitHub Actions publishes `trriplejay/pixelpace-web` to Docker Hub with `latest` and `sha-<short>` tags.
