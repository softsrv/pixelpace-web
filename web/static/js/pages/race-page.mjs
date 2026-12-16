// Race page: loads the participant's view of the room's race from the API,
// lays out the page for it (track or warmup clock, lanes, pacer) and hands
// over to race.mjs, which runs the countdown, telemetry and results.
import { apiGet, apiUrl } from '../api.mjs';
import { byId, pathSegment, setHidden, setText } from '../dom.mjs';
import { handleAuthError, requireUser } from '../session.mjs';
import { startRaceView } from '../race.mjs';

var NOT_CONNECTED_TITLE = 'Rowing machine not connected';

var roomId = pathSegment(1);
var roomPath = '/rooms/' + encodeURIComponent(roomId);

function unavailable(title, message) {
  setHidden(byId('race-page'), true);
  setText(byId('pp-unavailable-title'), title || 'Race unavailable');
  setText(byId('pp-unavailable-message'), message || 'This race is no longer available.');
  setHidden(byId('pp-unavailable'), false);
}

function layOut(race) {
  var warmup = race.activity_type === 'warmup';
  var title = warmup ? 'Warmup' : race.label + ' race';
  document.title = warmup ? 'Warmup' : race.label + ' Race';
  setText(document.querySelector('[data-race-title]'), title);
  setText(document.querySelector('[data-race-kicker]'), warmup ? 'Now rowing' : 'Now racing');

  var laneCount = race.racers.length + (race.pacer ? 1 : 0);
  var laneTag = byId('race-lane-count');
  if (!warmup && laneCount > 0) {
    setText(laneTag, laneCount + (laneCount === 1 ? ' lane' : ' lanes'));
    setHidden(laneTag, false);
  }
  setHidden(byId('race-pacer-note'), !(race.activity_type === 'time_trial' && !race.pacer));

  var keep = byId(warmup ? 'race-warmup' : 'race-track');
  var drop = byId(warmup ? 'race-track' : 'race-warmup');
  if (drop) drop.remove();
  setHidden(keep, false);

  var d = keep.dataset;
  d.selfId = race.self_id;
  d.activityType = race.activity_type;
  d.targetMm = String(race.target_millimeters);
  d.durationMs = String(race.duration_milliseconds);
  d.statusUrl = apiUrl(roomPath + '/race/status');
  d.readyUrl = apiUrl(roomPath + '/race/ready');
  d.resultsUrl = apiUrl(roomPath + '/race/results');
  d.refreshUrl = apiUrl('/auth/refresh');
  d.pageUrl = roomPath + '/race';
  d.lobbyUrl = roomPath + '/lobby';
  d.dashboardUrl = '/dashboard';
  d.finished = race.finished ? 'true' : 'false';
  d.raceId = race.race_id || '';

  if (!warmup) {
    var lanes = byId('race-lanes');
    lanes.textContent = '';
    race.racers.forEach(function (racer) {
      var li = document.createElement('li');
      li.dataset.userId = racer.user_id;
      li.dataset.self = racer.user_id === race.self_id ? 'true' : 'false';
      li.textContent = racer.name;
      lanes.appendChild(li);
    });
    if (race.pacer) {
      // race.mjs labels the pacer with its pace from data-pacer-ms.
      var pacer = document.createElement('li');
      pacer.dataset.userId = 'pacer';
      pacer.dataset.pacer = 'true';
      pacer.dataset.pacerMs = String(race.pacer.elapsed_milliseconds);
      lanes.appendChild(pacer);
    }
  }
  return keep;
}

(async function init() {
  var user = await requireUser();
  if (!user) return;
  var res = await apiGet(roomPath + '/race');
  if (handleAuthError(res)) return;
  if (res.status === 0) return; // offline: the banner says so
  if (res.status === 409) {
    // Still in its lobby.
    window.location.replace(roomPath + '/lobby');
    return;
  }
  if (res.status === 410) return unavailable(NOT_CONNECTED_TITLE, res.message);
  if (!res.ok || !res.data) return unavailable(null, res.message);

  var trackEl = layOut(res.data);
  // A warmup draws no track, so it does not need PIXI.
  if (res.data.activity_type !== 'warmup' && !window.PIXI) {
    console.error('[race] PixiJS did not load; the track cannot be drawn.');
    return unavailable(null, 'The race track could not be loaded. Reload the page to try again.');
  }
  startRaceView(trackEl, window.PIXI);
})();
