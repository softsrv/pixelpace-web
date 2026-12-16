# ── Stage 1: Builder ─────────────────────────────────────────────────────────
FROM golang:1.27.2-alpine AS builder

WORKDIR /build

COPY go.mod ./
RUN go mod download

# Tailwind CSS standalone CLI (no Node/npm required), pinned and checksummed.
RUN apk add --no-cache curl libstdc++ && \
    ARCH=$(uname -m) && \
    if [ "$ARCH" = "aarch64" ]; then \
        TW_ARCH="arm64-musl"; \
        TW_HASH="9c106e815ce7ea99a65f91c13be2c51f00388dd3c0127c7a13a38f76cd1e26aa"; \
    else \
        TW_ARCH="x64-musl"; \
        TW_HASH="d861210e7c772e3b8a8b302d51bd4c8e2ab2e6f5dcb7545b16da6e9676c99079"; \
    fi && \
    curl -fsSL "https://github.com/tailwindlabs/tailwindcss/releases/download/v4.3.0/tailwindcss-linux-${TW_ARCH}" \
         -o /usr/local/bin/tailwindcss && \
    echo "${TW_HASH}  /usr/local/bin/tailwindcss" | sha256sum -c && \
    chmod +x /usr/local/bin/tailwindcss

# Build the CSS from the templates and scripts it scans, then compile the
# binary, which embeds web/templates and web/static (CSS included).
COPY . .
RUN /usr/local/bin/tailwindcss -i ./web/static/css/app.css \
                               -o ./web/static/css/dist/app.css \
                               --minify
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /build/bin/web ./cmd/web

# ── Stage 2: Runtime ─────────────────────────────────────────────────────────
FROM gcr.io/distroless/static:latest

WORKDIR /app
USER 65532:65532
COPY --from=builder --chown=65532:65532 /build/bin/web ./web

# API_URL (or, failing that, API_BASE_URL) is the API's address as the
# *browser* reaches it (it is written into every page); unset, it is
# http://localhost:8081. API_HEALTH_URL is where this server checks the API,
# which inside a container network is usually a different address.
ENV PORT=8080

EXPOSE 8080

ENTRYPOINT ["./web"]
