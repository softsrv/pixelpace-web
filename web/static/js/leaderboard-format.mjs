// Leaderboard formatting, kept free of the DOM so node:test can load it.

// formatDuration renders milliseconds as m:ss.t, matching the race results.
export function formatDuration(ms) {
  if (ms < 0) return '';
  var tenths = Math.floor(ms / 100);
  var seconds = Math.floor(tenths / 10);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '.' + (tenths % 10);
}

// formatPace renders the average time per 500m as m:ss.t, or "—" when it
// cannot be computed.
export function formatPace(elapsedMs, distanceMm) {
  if (!(elapsedMs > 0) || !(distanceMm > 0)) return '—';
  var tenths = Math.floor((elapsedMs * 500000) / distanceMm / 100 + 0.5);
  var seconds = Math.floor(tenths / 10);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '.' + (tenths % 10);
}

// rankRows gives equal times a shared rank (1, 1, 3), as on a results board.
export function rankRows(rows) {
  var ranked = [];
  rows.forEach(function (row, i) {
    var rank = i + 1;
    if (i > 0 && row.elapsed_milliseconds === rows[i - 1].elapsed_milliseconds) rank = ranked[i - 1].rank;
    ranked.push(Object.assign({ rank: rank }, row));
  });
  return ranked;
}
