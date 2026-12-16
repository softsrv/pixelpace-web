// Set a new password with the token from the emailed reset link.
import { apiPost } from '../api.mjs';
import { busy, byId, clearNotice, formValues, queryParam, showNotice } from '../dom.mjs';

var form = byId('reset-form');
var errorEl = byId('form-error');
var token = queryParam('token') || '';

if (!token) showNotice(errorEl, 'error', 'This reset link is missing its token. Request a new one.');

form.addEventListener('submit', function (evt) {
  evt.preventDefault();
  clearNotice(errorEl);
  busy(form, async function () {
    var res = await apiPost('/auth/reset-password', { token: token, password: formValues(form).password });
    if (res.ok) {
      window.location.assign('/login');
      return;
    }
    showNotice(errorEl, 'error', res.message || 'Could not reset the password. Please try again.');
  });
});
