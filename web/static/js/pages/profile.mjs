// Profile: display name, password, signed-in sessions, the Concept2 Logbook
// connection and account deletion.
import { apiDelete, apiGet, apiPost, apiPut, apiUrl } from '../api.mjs';
import { busy, byId, clearNotice, cloneTemplate, formatDate, formValues, queryParam, setHidden, setText, showNotice } from '../dom.mjs';
import { displayName, handleAuthError, requireUser } from '../session.mjs';

var CONCEPT2_CONNECTED_MESSAGE = 'Your Concept2 Logbook is connected.';
var CONCEPT2_ERROR_MESSAGE = 'Could not connect your Concept2 Logbook. Nothing was changed; please try again.';

var concept2 = null;

function renderUser(user) {
  setText(document.querySelector('[data-me-name]'), displayName(user));
  setText(document.querySelector('[data-me-email]'), user.email);
  var since = document.querySelector('[data-me-since]');
  var joined = new Date(user.created_at);
  if (!Number.isNaN(joined.getTime())) {
    setText(since, 'Member since ' + joined.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));
    setHidden(since, false);
  }
  byId('display_name').value = user.display_name || '';
}

// ── Display name and password ────────────────────────────────────────────────

byId('display-name-form').addEventListener('submit', function (evt) {
  evt.preventDefault();
  var form = evt.target;
  var result = byId('display-name-result');
  clearNotice(result);
  busy(form, async function () {
    var res = await apiPut('/me/display-name', { display_name: formValues(form).display_name });
    if (handleAuthError(res)) return;
    if (res.ok) {
      renderUser(res.data);
      showNotice(result, 'ok', 'Display name updated successfully.');
      return;
    }
    showNotice(result, 'error', res.message || 'Failed to update display name. Please try again.');
  });
});

byId('password-form').addEventListener('submit', function (evt) {
  evt.preventDefault();
  var form = evt.target;
  var result = byId('password-result');
  clearNotice(result);
  busy(form, async function () {
    var v = formValues(form);
    var res = await apiPost('/me/password', {
      current_password: v.current_password, new_password: v.new_password, confirm_password: v.confirm_password
    });
    if (handleAuthError(res)) return;
    if (res.ok) {
      form.reset();
      showNotice(result, 'ok', 'Password changed successfully.');
      return;
    }
    showNotice(result, 'error', res.message || 'Could not change the password. Please try again.');
  });
});

// ── Sessions ──────────────────────────────────────────────────────────────────

async function loadSessions() {
  var list = byId('session-list');
  var res = await apiGet('/auth/sessions');
  if (handleAuthError(res)) return;
  list.textContent = '';
  if (!res.ok || !Array.isArray(res.data)) {
    showNotice(byId('session-error'), 'error', res.message || 'Could not load your sessions.');
    return;
  }
  clearNotice(byId('session-error'));
  if (res.data.length === 0) {
    var empty = document.createElement('p');
    empty.className = 'pp-hint py-4 text-center';
    empty.textContent = 'No active sessions.';
    list.appendChild(empty);
    return;
  }
  res.data.forEach(function (session) {
    var row = cloneTemplate('tpl-session');
    setText(row.querySelector('[data-session-device]'), (session.device_name || 'Unknown device') + (session.current ? ' (this device)' : ''));
    var used = session.last_used_at ? 'Last used ' + formatDate(session.last_used_at, true) : '';
    setText(row.querySelector('[data-session-used]'), [session.ip_address, used].filter(Boolean).join(' • '));
    setText(row.querySelector('[data-session-created]'), 'Created ' + formatDate(session.created_at));
    row.querySelector('[data-session-revoke]').addEventListener('click', function () { revokeSession(session); });
    list.appendChild(row);
  });
}

async function revokeSession(session) {
  if (!window.confirm('Revoke this session?')) return;
  var res = await apiDelete('/auth/sessions/' + encodeURIComponent(session.id));
  if (handleAuthError(res)) return;
  if (res.ok && res.data && res.data.signed_out) {
    window.location.assign('/login');
    return;
  }
  if (!res.ok) showNotice(byId('session-error'), 'error', res.message || 'Could not revoke that session.');
  loadSessions();
}

// ── Concept2 Logbook ─────────────────────────────────────────────────────────

function renderConcept2(status) {
  concept2 = status;
  var panel = byId('concept2-panel');
  var loading = panel.querySelector('.loading');
  if (loading) loading.remove();
  panel.querySelectorAll('[data-concept2-state]').forEach(function (el) {
    el.classList.toggle('hidden', el.getAttribute('data-concept2-state') !== (status.connected ? 'connected' : 'disconnected'));
  });
  if (!status.connected) return;
  setText(panel.querySelector('[data-concept2-username]'), 'Connected as ' + status.username);
  setText(panel.querySelector('[data-concept2-since]'), status.connected_at ? 'Since ' + formatDate(status.connected_at) : '');
  setHidden(panel.querySelector('[data-concept2-needs-reconnect]'), !status.needs_reconnect);
  setText(panel.querySelector('[data-concept2-autopost-state]'), status.auto_post ? 'Enabled' : 'Disabled');
  setText(panel.querySelector('[data-concept2-autopost]'), status.auto_post ? 'Disable Auto-Post' : 'Enable Auto-Post');
}

async function loadConcept2() {
  var res = await apiGet('/me/concept2');
  if (handleAuthError(res)) return;
  if (!res.ok || !res.data) {
    showNotice(byId('concept2-result'), 'error', res.message || 'Could not load your Concept2 connection.');
    return;
  }
  renderConcept2(res.data);
}

// The connect form is a browser navigation to the API, which redirects to
// Concept2 and, after the callback, back to this page. app.js fills in the
// form's tz (the browser's timezone) on submit before this listener runs.
document.addEventListener('submit', function (evt) {
  var form = evt.target;
  if (!form || !form.matches || !form.matches('form[data-concept2-connect]')) return;
  evt.preventDefault();
  var tz = form.querySelector('input[name="tz"]');
  var query = new URLSearchParams({ tz: tz ? tz.value : '' });
  window.location.assign(apiUrl('/me/concept2/connect?' + query.toString()));
});

document.addEventListener('click', async function (evt) {
  var result = byId('concept2-result');
  if (evt.target.closest('[data-concept2-autopost]')) {
    clearNotice(result);
    var res = await apiPut('/me/concept2/auto-post', { auto_post: !(concept2 && concept2.auto_post) });
    if (handleAuthError(res)) return;
    if (res.ok) renderConcept2(res.data);
    else showNotice(result, 'error', res.message || 'Could not change auto-post.');
    return;
  }
  if (evt.target.closest('[data-concept2-disconnect]')) {
    if (!window.confirm('Disconnect your Concept2 Logbook? Results already posted stay in your logbook.')) return;
    clearNotice(result);
    var dres = await apiPost('/me/concept2/disconnect');
    if (handleAuthError(dres)) return;
    if (dres.ok) renderConcept2(dres.data);
    else showNotice(result, 'error', dres.message || 'Could not disconnect.');
  }
});

// ── Delete account ───────────────────────────────────────────────────────────

byId('delete-form').addEventListener('submit', function (evt) {
  evt.preventDefault();
  if (!window.confirm('Are you sure you want to permanently delete your account? This cannot be undone.')) return;
  var result = byId('delete-result');
  clearNotice(result);
  busy(evt.target, async function () {
    var res = await apiDelete('/me');
    if (handleAuthError(res)) return;
    if (res.ok) {
      window.location.assign('/login');
      return;
    }
    showNotice(result, 'error', res.message || 'Failed to delete account. Please try again.');
  });
});

(async function init() {
  var user = await requireUser();
  if (!user) return;
  renderUser(user);
  loadSessions();
  if (user.concept2_enabled) {
    setHidden(byId('concept2-section'), false);
    // The Concept2 callback returns here with ?concept2=connected|error.
    var outcome = queryParam('concept2');
    if (outcome === 'connected') showNotice(byId('concept2-result'), 'ok', CONCEPT2_CONNECTED_MESSAGE);
    if (outcome === 'error') showNotice(byId('concept2-result'), 'error', CONCEPT2_ERROR_MESSAGE);
    if (outcome) window.history.replaceState(null, '', '/profile');
    loadConcept2();
  }
})();
