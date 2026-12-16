// Create account: the API signs the new player in, then they verify their email.
import { apiPost } from '../api.mjs';
import { busy, byId, clearNotice, formValues, showNotice } from '../dom.mjs';

var form = byId('register-form');
var errorEl = byId('form-error');

form.addEventListener('submit', function (evt) {
  evt.preventDefault();
  clearNotice(errorEl);
  busy(form, async function () {
    var values = formValues(form);
    var res = await apiPost('/auth/register', { email: values.email, password: values.password });
    if (res.ok) {
      window.location.assign('/verify-email');
      return;
    }
    showNotice(errorEl, 'error', res.message || 'Could not create the account. Please try again.');
  });
});
