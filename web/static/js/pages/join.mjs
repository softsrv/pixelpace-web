// Join link (/join/{code}): joins the room the shared link names and opens
// its lobby, or says why it can't.
import { apiPost } from '../api.mjs';
import { byId, pathSegment, setHidden, setText } from '../dom.mjs';
import { handleAuthError, requireUser } from '../session.mjs';

(async function init() {
  var user = await requireUser();
  if (!user) return;
  var code = (pathSegment(1) || '').trim().toUpperCase();
  var res = await apiPost('/rooms/join', { join_code: code });
  if (handleAuthError(res)) return;
  if (res.ok && res.data) {
    window.location.replace('/rooms/' + encodeURIComponent(res.data.room_id) + '/lobby');
    return;
  }
  setHidden(byId('join-pending'), true);
  setText(byId('pp-unavailable-message'), res.message || 'This race is no longer open to join.');
  setHidden(byId('pp-unavailable'), false);
})();
