// Race lobby: the join code and link, the host's piece choice, the starting
// grid and the ready/start controls. It polls the lobby until the race
// starts, then sends every racer to the race page.
import { apiGet, apiPost, apiPut } from '../api.mjs';
import { byId, cloneTemplate, pathSegment, setHidden, setText } from '../dom.mjs';
import { handleAuthError, requireUser } from '../session.mjs';

var POLL_MS = 2000;
var MAX_RACERS = 8;

var roomId = pathSegment(1);
var roomPath = '/rooms/' + encodeURIComponent(roomId);
var lobby = null;
var friends = [];
var presetsLoaded = false;
var pollTimer = null;

var errorEl = byId('lobby-error');

function racePage() {
  return roomPath + '/race';
}

function unavailable(message) {
  if (pollTimer) clearInterval(pollTimer);
  setHidden(byId('lobby'), true);
  setText(byId('pp-unavailable-message'), message || 'This race is no longer open to join.');
  setHidden(byId('pp-unavailable'), false);
}

// fetchLobby loads the lobby. first is the page load: problems then explain
// themselves on the page; later polls just leave for the dashboard.
async function fetchLobby(first) {
  var res = await apiGet(roomPath + '/lobby');
  if (handleAuthError(res)) return null;
  if (res.status === 0) return null; // offline: the banner says so; keep polling
  if (!res.ok) {
    if (first) unavailable(res.message);
    else window.location.assign('/dashboard');
    return null;
  }
  var data = res.data;
  if (data.started) {
    window.location.replace(racePage());
    return null;
  }
  if (data.status !== 'waiting') {
    if (first) unavailable('This race is no longer open to join.');
    else window.location.assign('/dashboard');
    return null;
  }
  return data;
}

function statusBadge(el, participant) {
  el.classList.remove('pp-status-host', 'pp-status-ready');
  if (participant.host) {
    el.classList.add('pp-status-host');
    el.textContent = 'Host';
  } else if (participant.ready) {
    el.classList.add('pp-status-ready');
    el.textContent = 'Ready';
  } else {
    el.textContent = 'Not ready';
  }
}

function render() {
  setText(byId('join-code'), lobby.join_code);
  byId('join-url').value = lobby.join_url;
  setText(byId('lobby-race-label'), lobby.race_label);

  var roster = byId('lobby-roster');
  roster.textContent = '';
  lobby.participants.forEach(function (p) {
    var lane = cloneTemplate('tpl-roster-lane');
    lane.dataset.userId = p.user_id;
    setText(lane.querySelector('[data-lane-name]'), p.name);
    statusBadge(lane.querySelector('[data-lane-status]'), p);
    roster.appendChild(lane);
  });
  if (lobby.participants.length < MAX_RACERS) roster.appendChild(cloneTemplate('tpl-roster-open'));

  var start = byId('lobby-start');
  setHidden(start, !lobby.is_host);
  start.disabled = !lobby.can_start;
  setHidden(byId('lobby-ready'), lobby.is_host || lobby.self_ready);
  setHidden(byId('lobby-unready'), lobby.is_host || !lobby.self_ready);

  var hint = byId('lobby-hint');
  if (lobby.is_host && !lobby.can_start) {
    hint.textContent = lobby.participants.length === 1 ? 'A race needs at least one other rower.' : 'You can start once everyone is ready.';
    setHidden(hint, false);
  } else {
    setHidden(hint, true);
  }

  setHidden(byId('preset-form'), !lobby.is_host);
  var select = byId('preset-select');
  if (select.value !== lobby.race_type_id && presetsLoaded && document.activeElement !== select) {
    select.value = lobby.race_type_id;
  }
  renderFriends();
}

async function loadPresets() {
  var res = await apiGet('/race-types');
  if (!res.ok || !res.data) return;
  var select = byId('preset-select');
  select.textContent = '';
  res.data.race_types.forEach(function (type) {
    var option = document.createElement('option');
    option.value = type.id;
    option.textContent = type.label;
    select.appendChild(option);
  });
  presetsLoaded = true;
  if (lobby) select.value = lobby.race_type_id;
}

async function loadFriends() {
  var res = await apiGet('/friends');
  if (res.ok && Array.isArray(res.data)) friends = res.data;
  renderFriends();
}

function renderFriends() {
  var list = byId('invite-friends');
  if (!lobby || !list) return;
  var invited = Object.create(null);
  (lobby.invited_user_ids || []).forEach(function (id) { invited[id] = true; });
  var joined = Object.create(null);
  lobby.participants.forEach(function (p) { joined[p.user_id] = true; });

  list.textContent = '';
  friends.forEach(function (friend) {
    var row = cloneTemplate('tpl-invite-friend');
    setText(row.querySelector('[data-friend-name]'), friend.name);
    var inviteBtn = row.querySelector('[data-friend-invite]');
    var isJoined = !!joined[friend.user_id];
    var isInvited = !isJoined && !!invited[friend.user_id];
    setHidden(row.querySelector('[data-friend-joined]'), !isJoined);
    setHidden(row.querySelector('[data-friend-invited]'), !isInvited);
    setHidden(inviteBtn, isJoined || isInvited);
    inviteBtn.addEventListener('click', function () { invite(friend, row); });
    list.appendChild(row);
  });
  setHidden(byId('invite-no-friends'), friends.length > 0);
}

async function invite(friend, row) {
  var errEl = byId('invite-error');
  setText(errEl, '');
  var res = await apiPost(roomPath + '/invites', { user_id: friend.user_id });
  if (handleAuthError(res)) return;
  if (!res.ok) {
    setText(errEl, 'Couldn’t send that invite.');
    return;
  }
  if (lobby) lobby.invited_user_ids = (lobby.invited_user_ids || []).concat([friend.user_id]);
  setHidden(row.querySelector('[data-friend-invite]'), true);
  setHidden(row.querySelector('[data-friend-invited]'), false);
}

// act runs a lobby action, shows message if it is refused, and refreshes.
async function act(request, message, after) {
  setText(errorEl, '');
  var res = await request();
  if (handleAuthError(res)) return;
  if (!res.ok) {
    setText(errorEl, res.status === 0 ? res.message : message);
    return;
  }
  if (after) return after();
  refresh();
}

async function refresh() {
  var data = await fetchLobby(false);
  if (!data) return;
  lobby = data;
  render();
}

byId('lobby-leave').addEventListener('click', function () {
  act(function () { return apiPost(roomPath + '/leave'); }, 'Couldn’t leave the lobby.', function () {
    window.location.assign('/dashboard');
  });
});
byId('lobby-start').addEventListener('click', function () {
  act(function () { return apiPost(roomPath + '/start'); }, 'Couldn’t start the race. Everyone else must be ready.', function () {
    window.location.assign(racePage());
  });
});
byId('lobby-ready').addEventListener('click', function () {
  act(function () { return apiPost(roomPath + '/ready'); }, 'Couldn’t update your status.');
});
byId('lobby-unready').addEventListener('click', function () {
  act(function () { return apiPost(roomPath + '/unready'); }, 'Couldn’t update your status.');
});
byId('preset-select').addEventListener('change', async function (evt) {
  var presetError = byId('preset-error');
  setText(presetError, '');
  var res = await apiPut(roomPath + '/race-type', { race_type_id: evt.target.value });
  if (handleAuthError(res)) return;
  if (!res.ok) setText(presetError, 'Couldn’t change the preset.');
  refresh();
});

(async function init() {
  var user = await requireUser();
  if (!user) return;
  if (!roomId) return unavailable('We couldn’t find that race. Check the link or code and try again.');
  var data = await fetchLobby(true);
  if (!data) return;
  lobby = data;
  setHidden(byId('lobby'), false);
  render();
  if (lobby.is_host) loadPresets();
  loadFriends();
  pollTimer = setInterval(refresh, POLL_MS);
})();
