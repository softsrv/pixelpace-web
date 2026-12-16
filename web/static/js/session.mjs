// ── Session ───────────────────────────────────────────────────────────────────
//
// Pages learn who is signed in from GET /me. requireUser sends a visitor
// without a session to the login page (and, where the page needs it, one with
// an unverified email to the verify page); it resolves to null in those cases
// and when the API cannot be reached, so the page can stop there.

import { apiGet, apiPost } from './api.mjs';
import { byId, setHidden } from './dom.mjs';

var currentUser = null;

export function displayName(user) {
  return user && user.display_name ? user.display_name : 'Player 1';
}

// loadSession resolves to { user } when signed in, { user: null } when not,
// and { user: null, offline: true } when the API cannot be reached.
export async function loadSession() {
  var res = await apiGet('/me');
  if (res.ok && res.data) {
    currentUser = res.data;
    showUserNav(true);
    return { user: res.data };
  }
  showUserNav(false);
  return { user: null, offline: res.status === 0 };
}

// requireUser resolves to the signed-in user, or null after redirecting.
// options.verified (default true) also requires a verified email.
export async function requireUser(options) {
  var verified = !options || options.verified !== false;
  var session = await loadSession();
  if (session.offline) return null;
  if (!session.user) {
    window.location.replace('/login');
    return null;
  }
  if (verified && !session.user.email_verified) {
    window.location.replace('/verify-email');
    return null;
  }
  return session.user;
}

export function sessionUser() {
  return currentUser;
}

// handleAuthError redirects for a response that says the session is gone
// (401) or the email is unverified (403 email_not_verified). It reports
// whether it redirected.
export function handleAuthError(res) {
  if (!res) return false;
  if (res.status === 401) {
    window.location.replace('/login');
    return true;
  }
  if (res.status === 403 && res.error === 'email_not_verified') {
    window.location.replace('/verify-email');
    return true;
  }
  return false;
}

function showUserNav(signedIn) {
  setHidden(byId('pp-user-nav'), !signedIn);
  setHidden(byId('pp-guest-nav'), signedIn);
}

export async function signOut() {
  await apiPost('/auth/logout');
  window.location.assign('/login');
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', function (evt) {
    var btn = evt.target.closest && evt.target.closest('[data-sign-out]');
    if (!btn) return;
    evt.preventDefault();
    signOut();
  });
}
