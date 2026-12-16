// Sign in: posts the form to the API, which sets the session cookies.
import { apiPost } from '../api.mjs';
import { busy, byId, clearNotice, formValues, showNotice } from '../dom.mjs';
import { loadSession } from '../session.mjs';

var form = byId('login-form');
var errorEl = byId('form-error');

loadSession();

form.addEventListener('submit', function (evt) {
  evt.preventDefault();
  clearNotice(errorEl);
  busy(form, async function () {
    var values = formValues(form);
    var res = await apiPost('/auth/login', { email: values.email, password: values.password });
    if (res.ok) {
      window.location.assign(res.data && res.data.email_verified ? '/dashboard' : '/verify-email');
      return;
    }
    showNotice(errorEl, 'error', res.message || 'Could not sign in. Please try again.');
  });
});
