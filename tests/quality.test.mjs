import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Quality } from '../game/quality.js';

function signal(q, hz, seconds) {
  let changes = 0;
  for (let frame = 0; frame < hz * seconds; frame++) {
    if (q.measure(1 / hz)) changes++;
  }
  return changes;
}

test('Auto keeps a stable 30 fps view, scales down under sustained load and recovers gradually', () => {
  for (const mobile of [false, true]) {
    const q = new Quality(mobile);
    const start = q.budget;
    assert.equal(q.measure(40), false);
    assert.equal(signal(q, 30, 10), 0);
    assert.equal(signal(q, 20, 7), 2);
    assert.ok(q.budget < start);
    assert.equal(signal(q, 60, 6), 0);
    assert.equal(signal(q, 60, 30), 2);
    assert.equal(q.budget, start);
  }
});
test('Manual graphics options stay fixed, including after switching away from Auto', () => {
  const q = new Quality(false);
  signal(q, 23, 8);
  for (const pref of [2, 1]) {
    q.select(pref);
    const start = q.budget;
    assert.equal(signal(q, 16, 8), 0);
    assert.equal(signal(q, 60, 30), 0);
    assert.equal(q.budget, start);
  }
  q.select(0);
  assert.equal(q.level, 0);
});
