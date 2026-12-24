import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Forest, terrain, treeRadius, wrap } from '../game/world.js';
import { Squirrel, branchAt } from '../game/player.js';

const dt = 1 / 90;
const sprint = { forward: 1, sprint: true };
function go(p, frames, keys = {}) {
  const input = { forward: 0, side: 0, ...keys };
  for (let n = 0; n < frames; n++) p.tick(dt, input);
}
function start(x = -6, z = 71.25, yaw = Math.PI, pitch = 0.035) {
  return new Squirrel(new Forest(), () => {}, { version: 1, x, z, y: terrain(x, z), yaw, pitch });
}
function resume(p) {
  return new Squirrel(new Forest(), () => {}, JSON.parse(JSON.stringify(p.serialize())));
}
function position(p) {
  return [p.x, p.y, p.z];
}

test('Holding climb stops on the last fork without extra distance, steps or momentum', () => {
  for (const [id, x, z, yaw] of [
    ['home', 0, -5, Math.PI],
    ['west', -9.65, -7, 0],
    ['peak', -6, 71.25, Math.PI],
  ]) {
    for (const keys of [{ forward: 1 }, sprint]) {
      const p = start(x, z, yaw);
      go(p, 860, keys);
      assert.equal(p.climb?.id, id);
      assert.ok(p.atTop);
      assert.equal(p.ledge, p.climb.limbs.at(-1));
      assert.ok(Math.cos(p.yaw - p.climbAngle) > 0, 'look out past the trunk');
      assert.ok(p.pitch < 0 && p.pitch > -0.4);
      const snapshot = () => [...position(p), p.distance, p.gait, p.yaw, p.pitch];
      const atRest = snapshot();
      const events = [];
      p.emit = (name) => events.push(name);
      go(p, 900, keys);
      go(p, 450);
      assert.deepEqual(snapshot(), atRest);
      assert.equal(p.speed, 0);
      assert.deepEqual(events, []);
    }
  }
});

test('Looking around interrupts the assisted turn, survives reload and never breaks the grip', () => {
  const p = start();
  for (let n = 0; n < 680 && !p.atTop; n++) go(p, 1, sprint);
  assert.ok(p.atTop);
  go(p, 22, sprint);
  const fixed = position(p);
  p.look(1.38, 0.46);
  const direction = [p.yaw, p.pitch];
  go(p, 180, sprint);
  assert.deepEqual([p.yaw, p.pitch], direction);
  assert.deepEqual(position(p), fixed);
  const q = resume(p);
  assert.ok(q.atTop && q.ledge.crown);
  go(q, 180, sprint);
  assert.deepEqual(position(q), fixed);
  assert.ok(Math.abs(wrap(q.yaw - p.yaw)) < 1e-8);
  assert.equal(q.pitch, p.pitch);
  go(q, 90, { forward: 1, side: 0.83 });
  assert.ok(q.atTop && q.ledge.crown);
  assert.notEqual(q.x, fixed[0]);
  assert.equal(q.y, fixed[1]);
  q.look(0, -1.6);
  go(q, 180);
  assert.ok(q.pitch < -1);
  go(q, 1, { jump: true });
  assert.ok(!q.atTop && !q.climb && !q.grounded && q.vy > 5);
});

test('Moving back descends immediately, then stops at the foot without reattaching', () => {
  const p = start();
  go(p, 580, sprint);
  assert.ok(p.atTop);
  const top = p.y;
  go(p, 30, { forward: -1 });
  assert.ok(!p.atTop && p.climb && p.y < top - 1);
  go(p, 120, sprint);
  assert.ok(p.atTop);
  go(p, 680, { forward: -1, sprint: true });
  assert.ok(p.grounded && !p.climb);
  assert.equal(p.lastFloor, 'ground');
  assert.ok(p.pitch < 0);
  const pos = position(p);
  go(p, 90, { forward: -1 });
  assert.deepEqual(position(p), pos);
  go(p, 1);
  go(p, 45, { forward: 1 });
  assert.ok(Math.hypot(p.x - pos[0], p.z - pos[2]) > 1);
});

test('Stepping out is deliberate. The highest limb catches both the tip and sideways slips', () => {
  const p = start();
  go(p, 580, sprint);
  const limb = p.ledge;
  go(p, 1, { ...sprint, action: true });
  const footing = position(p);
  go(p, 180, sprint);
  assert.ok(!p.climb && p.grounded);
  assert.deepEqual(position(p), footing);
  assert.equal(p.support.limb, limb);
  go(p, 1);
  go(p, 200, sprint);
  assert.ok(Math.hypot(p.x - footing[0], p.z - footing[2]) > 1);
  assert.ok(p.speed < 0.05);
  for (const side of [-1, 1]) {
    go(p, 180, { side, sprint: true });
    assert.ok(p.grounded && branchAt(limb, p.x, p.z, 0));
    assert.equal(p.support.limb, limb);
  }
  go(p, 1, { jump: true });
  assert.ok(!p.grounded && p.vy > 0);
});

test('Crossing branches keep the chosen foothold on transfer, movement and reload', () => {
  // A pair of overlapping crowns and a branch ending next to another trunk.
  for (const [i, j, id] of [
    [2, 2, '2_2t0'],
    [2, -3, '2_-3t4'],
    [-4, -4, '-4_-4t3'],
  ]) {
    const f = new Forest();
    const t = f.tile(i, j).trees.find((tree) => tree.id === id);
    const y = t.climbLimit;
    const p = new Squirrel(f, () => {}, {
      version: 1,
      x: t.x,
      y,
      z: t.z - treeRadius(t, y) - 0.246,
      yaw: 0,
      pitch: -0.16,
      climbing: id,
    });
    assert.ok(p.atTop);
    go(p, 1, { action: true });
    const check = (s) => assert.equal(s.support?.limb?.id, t.limbs.at(-1).id);
    check(p);
    const q = resume(p);
    check(q);
    for (let k = 0; k < 160; k++) {
      go(q, 1, sprint);
      check(q);
    }
  }
});

test('The walking view lifts gently on inclines and respects manual pitch and old saves', () => {
  const p = new Squirrel(new Forest());
  assert.equal(p.pitch, 0.035);
  go(p, 95, { forward: 1 });
  assert.ok(p.pitch < -0.085 && p.pitch > -0.12);
  for (const initial of [0.035, 0.2, 0.22]) {
    const q = start(-2, -7, -0.65, initial);
    go(q, 80, { forward: 0.5 });
    assert.ok(q.pitch < -0.08 && q.pitch > -0.14);
    q.look(0.1, 0.38);
    const pitch = q.pitch;
    go(q, 35, { forward: 1 });
    assert.equal(q.pitch, pitch);
    const saved = resume(q);
    go(saved, 45, { forward: 0.5 });
    assert.equal(saved.pitch, pitch);
  }
  const up = start(-5, 64);
  go(up, 90, { forward: 0.5 });
  assert.ok(up.pitch < -0.17 && up.pitch > -0.32);
  const legacy = start(-2, -7, -0.65, 0.49);
  go(legacy, 40, { forward: 1 });
  assert.equal(legacy.pitch, 0.49);
});

test('A saved turn finishes smoothly, and reduced motion or manual look can skip it', () => {
  const p = start();
  for (let i = 0; i < 680 && !p.atTop; i++) go(p, 1, sprint);
  go(p, 27, sprint);
  const mid = resume(p);
  assert.ok(mid.atTop && mid.turn);
  go(mid, 95);
  assert.equal(mid.turn, null);
  assert.ok(Math.abs(mid.pitch + 0.16) < 1e-6);
  go(mid, 40, { forward: -1 });
  assert.ok(mid.pitch > 0);
  const reduced = start();
  reduced.reducedMotion = true;
  for (let i = 0; i < 680 && !reduced.atTop; i++) go(reduced, 1, sprint);
  assert.equal(reduced.turn, null);
  assert.ok(Math.abs(reduced.pitch + 0.16) < 1e-6);
  const free = start();
  go(free, 252, sprint);
  assert.ok(free.climb && !free.atTop);
  free.look(0.9, 0.42);
  const aim = [free.yaw, free.pitch];
  go(free, 330, sprint);
  assert.ok(free.atTop);
  assert.deepEqual([free.yaw, free.pitch], aim);
});

test('Backing off a protected tip returns to the trunk and allows a full descent', () => {
  const p = start();
  go(p, 530, sprint);
  go(p, 1, { action: true });
  go(p, 190, sprint);
  assert.equal(p.support.limb.id, 'peak-6');
  for (let i = 0; i < 180 && !p.climb; i++) go(p, 1, { forward: -1, sprint: true });
  assert.equal(p.climb?.id, 'peak');
  go(p, 390, { forward: -1, sprint: true });
  assert.ok(p.grounded && p.lastFloor === 'ground' && !p.climb);
});
