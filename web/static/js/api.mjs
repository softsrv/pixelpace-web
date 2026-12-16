// ── API client ────────────────────────────────────────────────────────────────
//
// Every page gets its data straight from the PixelPace API, whose base URL the
// web server puts in <meta name="pp-api-url">. The session lives in httpOnly
// cookies the API sets, so every call is made with credentials. A 401 is
// retried once after renewing the session (the API usually renews it on its
// own; this covers a request that raced an expiry).
//
// apiFetch never throws: a network failure resolves to { ok: false, status: 0 }
// and shows the "connection lost" banner, so a down API leaves the page usable.

var DEFAULT_API_URL = 'http://localhost:8081';

export function apiBase() {
  var meta = typeof document !== 'undefined' && document.querySelector('meta[name="pp-api-url"]');
  var url = (meta && meta.getAttribute('content')) || DEFAULT_API_URL;
  return url.replace(/\/+$/, '');
}

// apiUrl joins the API base and a path ("/rooms/1/lobby").
export function apiUrl(path) {
  return apiBase() + path;
}

// wsUrl is the WebSocket URL for an API path: ws:// for an http API, wss:// for https.
export function wsUrl(path) {
  return apiUrl(path).replace(/^http(s?):/, function (_, s) { return 'ws' + s + ':'; });
}

export function devMode() {
  var meta = typeof document !== 'undefined' && document.querySelector('meta[name="pp-dev-mode"]');
  return !!meta && meta.getAttribute('content') === 'true';
}

function showApiDown(down) {
  if (typeof document === 'undefined') return;
  var banner = document.getElementById('pp-api-down');
  if (banner) banner.classList.toggle('hidden', !down);
}

async function send(path, options) {
  var init = { method: options.method || 'GET', credentials: 'include', headers: { Accept: 'application/json' } };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  return fetch(apiUrl(path), init);
}

// apiFetch calls the API and resolves to { ok, status, data }, where data is
// the parsed JSON body (or null). options: { method, body }.
export async function apiFetch(path, options) {
  options = options || {};
  var res;
  try {
    res = await send(path, options);
    if (res.status === 401 && !options.noRefresh && path !== '/auth/refresh') {
      var refreshed = await send('/auth/refresh', { method: 'POST' });
      if (refreshed.ok) res = await send(path, options);
    }
  } catch (err) {
    console.error('[api] ' + (options.method || 'GET') + ' ' + path + ' failed:', err);
    showApiDown(true);
    return { ok: false, status: 0, data: null, error: 'network', message: 'We can’t reach the PixelPace servers right now. Please try again.' };
  }
  showApiDown(false);
  var data = null;
  if (res.status !== 204) {
    data = await res.json().catch(function () { return null; });
  }
  return {
    ok: res.ok,
    status: res.status,
    data: data,
    error: data && typeof data.error === 'string' ? data.error : null,
    message: data && typeof data.message === 'string' ? data.message : null,
    headers: res.headers
  };
}

export function apiGet(path) { return apiFetch(path); }
export function apiPost(path, body) { return apiFetch(path, { method: 'POST', body: body }); }
export function apiPut(path, body) { return apiFetch(path, { method: 'PUT', body: body }); }
export function apiDelete(path) { return apiFetch(path, { method: 'DELETE' }); }
