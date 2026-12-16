import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, formatPace, rankRows } from './leaderboard-format.mjs';

test('formatPace renders the time per 500m as m:ss.t, rounding to the nearest tenth', function () {
  for (const [elapsed, distance, want] of [
    [95200, 500000, '1:35.2'],
    [95500, 500000, '1:35.5'],
    [101234, 500000, '1:41.2'],
    [95000, 500000, '1:35.0'],
    [59960, 500000, '1:00.0'],
    [59940, 500000, '0:59.9'],
    [400000, 2000000, '1:40.0'],
  ]) {
    assert.equal(formatPace(elapsed, distance), want, elapsed + 'ms over ' + distance + 'mm');
  }
});

test('formatPace returns an em dash when the pace cannot be computed', function () {
  for (const [elapsed, distance] of [[0, 500000], [-1000, 500000], [95000, 0], [95000, -500000]]) {
    assert.equal(formatPace(elapsed, distance), '—');
  }
});

test('formatDuration renders m:ss.t, truncating to the tenth', function () {
  assert.equal(formatDuration(0), '0:00.0');
  assert.equal(formatDuration(401299), '6:41.2');
});

test('rankRows gives equal times a shared rank', function () {
  const ranked = rankRows([{ elapsed_milliseconds: 1 }, { elapsed_milliseconds: 1 }, { elapsed_milliseconds: 2 }]);
  assert.deepEqual(ranked.map(function (r) { return r.rank; }), [1, 1, 3]);
});
