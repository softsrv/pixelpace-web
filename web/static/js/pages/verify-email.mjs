// Verify email. Opened from the emailed link (?token=...), it redeems the
// token and signs the player in; otherwise it asks them to check their inbox
// and offers to resend the link.
import { apiPost } from '../api.mjs';
import { byId, queryParam, setText, showNotice } from '../dom.mjs';
import { loadSession } from '../session.mjs';

function show(state) {
  document.querySelectorAll('[data-verify-state]').forEach(function (el) {
    el.classList.toggle('hidden', el.getAttribute('data-verify-state') !== state);
  });
}

async function verify(token) {
  show('verifying');
  var res = await apiPost('/auth/verify-email', { token: token });
  if (res.ok) {
    window.location.replace('/dashboard');
    return;
  }
  show(res.status === 410 ? 'expired' : 'invalid');
}

async function resend() {
  var errorEl = byId('resend-error');
  showNotice(errorEl, 'error', '');
  var res = await apiPost('/auth/resend-verification');
  if (res.ok) return show('resent');
  if (res.status === 401) return window.location.assign('/login');
  if (res.status === 409) return window.location.assign('/dashboard');
  if (res.status === 429) {
    var mins = res.data && res.data.retry_after_minutes;
    if (mins) setText(document.querySelector('[data-retry-after]'), mins + ' minute' + (mins > 1 ? 's' : ''));
    return show('retry');
  }
  showNotice(errorEl, 'error', res.message || 'Could not send a new link. Please try again.');
}

var token = queryParam('token');
if (token) {
  verify(token);
} else {
  show('pending');
  loadSession();
  byId('resend-btn').addEventListener('click', resend);
}
