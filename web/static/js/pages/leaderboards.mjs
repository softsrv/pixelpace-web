// Leaderboards: every rower's personal best for a piece, filtered by
// activity type, piece, racers (everyone or friends) and period. Filters live
// in the query string (race_type, activity, scope, window), so any link lands
// on a board; unknown values fall back to the first choice.
import { apiGet } from '../api.mjs';
import { byId, setHidden, setText } from '../dom.mjs';
import { handleAuthError, requireUser } from '../session.mjs';
import { formatDuration, formatPace, rankRows } from '../leaderboard-format.mjs';

var MODES = [['race', 'Races'], ['time-trial', 'Time trials']];
var SCOPES = [['global', 'Everyone'], ['friends', 'Friends']];
var WINDOWS = [['all-time', 'All-time'], ['month', 'Month'], ['week', 'Week']];

var user = null;
var presets = [];

function choose(value, choices) {
  return choices.some(function (c) { return c[0] === value; }) ? value : choices[0][0];
}

function currentQuery() {
  var params = new URLSearchParams(window.location.search);
  var preset = presets.find(function (p) { return p.id === params.get('race_type'); }) || presets[0];
  return {
    preset: preset,
    activity: choose(params.get('activity') || params.get('mode'), MODES),
    scope: choose(params.get('scope'), SCOPES),
    window: choose(params.get('window'), WINDOWS)
  };
}

function queryString(q) {
  var v = new URLSearchParams();
  v.set('race_type', q.preset.id);
  v.set('activity', q.activity);
  v.set('scope', q.scope);
  v.set('window', q.window);
  return '?' + v.toString();
}

function renderTabs(name, label, choices, active, link) {
  var nav = document.querySelector('[data-tabs="' + name + '"]');
  if (!nav) return;
  nav.setAttribute('aria-label', label);
  setText(nav.querySelector('[data-tabs-label]'), label);
  var list = nav.querySelector('ul');
  list.textContent = '';
  choices.forEach(function (choice) {
    var li = document.createElement('li');
    var a = document.createElement('a');
    a.className = 'pp-tab pp-arcade';
    a.href = '/leaderboards' + link(choice[0]);
    a.textContent = choice[1];
    if (choice[0] === active) a.setAttribute('aria-current', 'page');
    a.addEventListener('click', function (evt) {
      if (evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.button !== 0) return;
      evt.preventDefault();
      window.history.pushState(null, '', a.href);
      load();
    });
    li.appendChild(a);
    list.appendChild(li);
  });
}

function renderFilters(q) {
  function withChange(key) {
    return function (value) {
      var next = Object.assign({}, q);
      next[key] = key === 'preset' ? presets.find(function (p) { return p.id === value; }) : value;
      return queryString(next);
    };
  }
  renderTabs('activity', 'Activity type', MODES, q.activity, withChange('activity'));
  renderTabs('distance', 'Distance', presets.map(function (p) { return [p.id, p.label]; }), q.preset.id, withChange('preset'));
  renderTabs('scope', 'Racers', SCOPES, q.scope, withChange('scope'));
  renderTabs('window', 'Period', WINDOWS, q.window, withChange('window'));
}

function renderBoard(q, rows) {
  var timeTrial = q.activity === 'time-trial';
  setText(document.querySelector('[data-board-kicker]'), (timeTrial ? 'Time trial' : 'Race') + ' leaderboard');
  setText(document.querySelector('[data-board-title]'), q.preset.label);
  setHidden(document.querySelector('[data-board-icon="race"]'), timeTrial);
  setHidden(document.querySelector('[data-board-icon="time-trial"]'), !timeTrial);

  var ranked = rankRows(rows);
  var tbody = byId('leaderboard-table').querySelector('tbody');
  tbody.textContent = '';
  var you = null;
  ranked.forEach(function (row) {
    var isYou = user && row.user_id === user.id;
    if (isYou) you = row;
    var tr = document.createElement('tr');
    tr.className = 'pp-rank-' + row.rank + (isYou ? ' font-bold' : '');
    if (isYou) tr.setAttribute('aria-current', 'true');
    var cells = [String(row.rank), row.name, formatDuration(row.elapsed_milliseconds), formatPace(row.elapsed_milliseconds, q.preset.target_millimeters)];
    cells.forEach(function (text, i) {
      var td = document.createElement('td');
      td.textContent = text;
      if (i === 1) {
        td.className = 'break-all';
        if (isYou) {
          var tag = document.createElement('span');
          tag.className = 'pp-you-tag pp-arcade';
          tag.textContent = 'You';
          td.appendChild(document.createTextNode(' '));
          td.appendChild(tag);
        }
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  setHidden(byId('leaderboard-table'), ranked.length === 0);
  setHidden(byId('leaderboard-empty'), ranked.length > 0);
  setHidden(byId('leaderboard-you'), !you);
  if (you) setText(document.querySelector('[data-you-summary]'), '#' + you.rank + ' · ' + formatDuration(you.elapsed_milliseconds));

  if (ranked.length === 0) {
    var kind = timeTrial ? 'time trial' : 'race';
    var period = q.window !== 'all-time' ? ' this ' + q.window : '';
    var who = q.scope === 'friends' ? 'None of your friends have a finished ' : 'Nobody has finished a ';
    var how = timeTrial ? 'Create a race and start it on your own to set the first time.' : 'Create a race and invite a friend to set the first time.';
    setText(document.querySelector('[data-empty-message]'), who + q.preset.label + ' ' + kind + period + '. ' + how);
  }
}

async function load() {
  var q = currentQuery();
  renderFilters(q);
  var params = new URLSearchParams({ race_type: q.preset.id, activity: q.activity, scope: q.scope, window: q.window });
  var res = await apiGet('/leaderboard?' + params.toString());
  if (handleAuthError(res)) return;
  if (!res.ok || !Array.isArray(res.data)) return;
  renderBoard(q, res.data);
}

(async function init() {
  user = await requireUser();
  if (!user) return;
  var res = await apiGet('/race-types');
  if (handleAuthError(res) || !res.ok || !res.data || !res.data.race_types.length) return;
  presets = res.data.race_types;
  window.addEventListener('popstate', load);
  load();
})();
