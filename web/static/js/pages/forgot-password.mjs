// Request a password reset link. The answer is the same whether or not the
// email is registered.
import { apiPost } from '../api.mjs';
import { busy, byId, clearNotice, formValues, showNotice } from '../dom.mjs';

var form = byId('forgot-form');
var resultEl = byId('form-result');

form.addEventListener('submit', function (evt) {
  evt.preventDefault();
  clearNotice(resultEl);
  busy(form, async function () {
    var res = await apiPost('/auth/forgot-password', { email: formValues(form).email });
    if (res.ok) {
      showNotice(resultEl, 'ok', (res.data && res.data.message) || 'If that email is registered, a reset link has been sent.');
      return;
    }
    showNotice(resultEl, 'error', res.message || 'Could not send a reset link. Please try again.');
  });
});
