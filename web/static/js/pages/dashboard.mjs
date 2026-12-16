// Dashboard: the player card, the race card (create or join a room, and
// pending invites) and the rowing machine panel (driven by app.js).
import { apiGet, apiPost } from '../api.mjs';
import { busy, byId, cloneTemplate, formValues, setHidden, setText } from '../dom.mjs';
import { displayName, handleAuthError, requireUser } from '../session.mjs';

var INVITES_POLL_MS = 10000;

var createForm = byId('create-room-form');
var joinForm = byId('join-room-form');
var createError = byId('create-room-error');
var joinError = byId('join-room-error');
var invitesEl = byId('room-invites');

function roomPage(roomId, activityType) {
  var id = encodeURIComponent(roomId);
  // A race waits in its lobby; a time trial or warmup begins at once.
  return activityType === 'race' ? '/rooms/' + id + '/lobby' : '/rooms/' + id + '/race';
}

function renderPlayer(user) {
  setText(document.querySelector('[data-me-name]'), displayName(user));
  setText(document.querySelector('[data-me-email]'), user.email);
  var unnamed = !user.display_name;
  setHidden(byId('notice-display-name'), !unnamed);
  setHidden(byId('dashboard-notices'), !unnamed);
}

async function loadRaceTypes() {
  var res = await apiGet('/race-types');
  if (handleAuthError(res)) return;
  var select = createForm.querySelector('select[name="race_type_id"]');
  if (!res.ok || !res.data) {
    setText(createError, 'Couldn’t load the race pieces. Reload the page to try again.');
    return;
  }
  select.textContent = '';
  res.data.race_types.forEach(function (type, i) {
    var option = document.createElement('option');
    option.value = type.id;
    option.textContent = type.label;
    if (i === 0) option.selected = true;
    select.appendChild(option);
  });
  var minutes = createForm.querySelector('input[name="minutes"]');
  if (minutes) {
    minutes.min = String(res.data.warmup_minutes_min);
    minutes.max = String(res.data.warmup_minutes_max);
  }
}

async function loadInvites() {
  var res = await apiGet('/invites');
  if (handleAuthError(res) || !res.ok || !Array.isArray(res.data)) return;
  invitesEl.textContent = '';
  res.data.forEach(function (invite) {
    var item = cloneTemplate('tpl-invite');
    if (!item) return;
    item.dataset.inviteId = invite.id;
    setText(item.querySelector('[data-invite-inviter]'), invite.inviter && invite.inviter.name);
    setText(item.querySelector('[data-invite-race]'), invite.race_label);
    item.querySelector('[data-invite-decline]').addEventListener('click', function () { respond(invite, 'decline'); });
    item.querySelector('[data-invite-accept]').addEventListener('click', function () { respond(invite, 'accept'); });
    invitesEl.appendChild(item);
  });
  setHidden(invitesEl, res.data.length === 0);
}

async function respond(invite, action) {
  var res = await apiPost('/invites/' + encodeURIComponent(invite.id) + '/' + action);
  if (handleAuthError(res)) return;
  if (action === 'accept' && res.ok && res.data) {
    window.location.assign('/rooms/' + encodeURIComponent(res.data.room_id) + '/lobby');
    return;
  }
  loadInvites();
}

createForm.addEventListener('submit', function (evt) {
  evt.preventDefault();
  setText(createError, '');
  busy(createForm, async function () {
    var values = formValues(createForm);
    var body = { activity_type: values.activity_type || 'race' };
    if (body.activity_type === 'warmup') body.minutes = values.minutes || '';
    else body.race_type_id = values.race_type_id || '';
    var res = await apiPost('/rooms', body);
    if (handleAuthError(res)) return;
    if (res.ok && res.data) {
      window.location.assign(roomPage(res.data.room_id, res.data.activity_type));
      return;
    }
    // A refusal with its own reason (a warmup's minutes out of range) says what to fix.
    var reason = res.error === 'invalid_warmup_minutes' ? res.message : null;
    setText(createError, reason || 'Couldn’t create the race. Please try again.');
  });
});

joinForm.addEventListener('submit', function (evt) {
  evt.preventDefault();
  setText(joinError, '');
  busy(joinForm, async function () {
    var code = (formValues(joinForm).join_code || '').trim().toUpperCase();
    var res = await apiPost('/rooms/join', { join_code: code });
    if (handleAuthError(res)) return;
    if (res.ok && res.data) {
      window.location.assign('/rooms/' + encodeURIComponent(res.data.room_id) + '/lobby');
      return;
    }
    setText(joinError, res.status === 0 ? res.message : 'Couldn’t join. Check the code and make sure the race hasn’t started.');
  });
});

(async function init() {
  var user = await requireUser();
  if (!user) return;
  renderPlayer(user);
  loadRaceTypes();
  loadInvites();
  setInterval(loadInvites, INVITES_POLL_MS);
})();
