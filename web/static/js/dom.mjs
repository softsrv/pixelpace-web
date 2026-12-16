// ── DOM helpers shared by the page scripts ────────────────────────────────────

export function byId(id) {
  return document.getElementById(id);
}

export function setHidden(el, hidden) {
  if (el) el.classList.toggle('hidden', !!hidden);
}

export function setText(el, text) {
  if (el) el.textContent = text == null ? '' : String(text);
}

// cloneTemplate returns the first element of <template id="...">'s content.
export function cloneTemplate(id) {
  var tpl = byId(id);
  if (!tpl || !tpl.content) return null;
  var node = tpl.content.firstElementChild;
  return node ? node.cloneNode(true) : null;
}

// showNotice replaces target's content with an error or success notice
// carrying message. kind is 'error' or 'ok'.
export function showNotice(target, kind, message) {
  if (!target) return;
  target.textContent = '';
  if (!message) return;
  var notice = cloneTemplate(kind === 'ok' ? 'tpl-notice-ok' : 'tpl-notice-error');
  if (!notice) {
    target.textContent = message;
    return;
  }
  var text = notice.querySelector('[data-notice-text]');
  if (text) text.textContent = message;
  target.appendChild(notice);
}

export function clearNotice(target) {
  if (target) target.textContent = '';
}

// formValues reads a form's named fields into a plain object of strings.
export function formValues(form) {
  var out = {};
  new FormData(form).forEach(function (value, key) { out[key] = String(value); });
  return out;
}

// busy disables a form's submit buttons while fn runs.
export async function busy(form, fn) {
  var buttons = form ? Array.from(form.querySelectorAll('button[type="submit"], button:not([type])')) : [];
  buttons.forEach(function (b) { b.disabled = true; });
  try {
    return await fn();
  } finally {
    buttons.forEach(function (b) { b.disabled = false; });
  }
}

// formatDate renders an ISO timestamp like "Jan 2, 2006", or with time
// "Jan 2, 2006 15:04", in the browser's locale and timezone.
export function formatDate(iso, withTime) {
  if (!iso) return '';
  var d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  var opts = { year: 'numeric', month: 'short', day: 'numeric' };
  if (withTime) {
    opts.hour = '2-digit';
    opts.minute = '2-digit';
  }
  return d.toLocaleString(undefined, opts);
}

// queryParam reads one value from the page's query string.
export function queryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// pathSegment returns the path's nth segment (0-based), decoded.
export function pathSegment(n) {
  var parts = window.location.pathname.split('/').filter(Boolean);
  return parts[n] ? decodeURIComponent(parts[n]) : null;
}
