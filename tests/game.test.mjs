import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Forest, places, terrain, river, WATER } from '../game/world.js';
import { Squirrel, branchAt } from '../game/player.js';

function step(p, settings = {}) {
  p.tick(1 / 90, { forward: 0, side: 0, ...settings });
}
function run(p, count, settings = { forward: 1 }) {
  for (let i = 0; i < count; i++) step(p, settings);
}
function until(p, condition, input = { forward: 1 }, limit = 600) {
  for (let i = 0; i < limit && !condition(); i++) step(p, input);
  assert.ok(condition(), JSON.stringify([p.x, p.y, p.z, p.lastFloor, p.climb?.id]));
}
function at(forest, x, z, yaw = 0) {
  return new Squirrel(forest, () => {}, { version: 1, x, z, y: terrain(x, z), yaw, pitch: 0.1 });
}
function to(p, x, z, jump = false, sprint = false) {
  for (let i = 0; i < (sprint ? 1700 : 180); i++) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < 0.21) break;
    p.yaw = Math.atan2(x - p.x, p.z - z);
    step(p, { forward: Math.min(1, d * 1.52), jump: jump && i === 0, sprint: sprint && d > 3 });
  }
  run(p, 35, {});
}

test('A new player starts at rest inside the open hollow. No automatic route.', () => {
  const p = new Squirrel(new Forest());
  assert.equal(p.support.type, 'nest');
  const { x, y, z } = p;
  run(p, 450, {});
  assert.deepEqual([p.x, p.y, p.z], [x, y, z]);
  assert.equal(p.distance, 0);
  assert.equal(p.bag, 0);
  run(p, 100);
  assert.equal(p.support.limb.id, 'home-0');
  assert.equal(p.bag, 1);
  assert.ok(p.y > 13);
  assert.ok(branchAt(p.support.limb, p.x, p.z));
});

test('The gap to the opposite oak is reachable at a walk and a sprint', () => {
  for (const [sprint, frames] of [
    [false, 359],
    [true, 191],
  ]) {
    const p = new Squirrel(new Forest());
    const stride = { forward: 1, sprint };
    run(p, frames, stride);
    assert.equal(p.support.limb.id, 'home-0');
    assert.equal(p.bag, 3);
    step(p, { ...stride, jump: true });
    assert.ok(p.vy > 5 && !p.grounded);
    until(p, () => p.grounded, stride, 128);
    assert.equal(p.support.limb?.id, 'north-0');
  }
});

test('The player can leave the route, swim out, climb, circle bark and leap away', () => {
  const f = new Forest();
  const p = new Squirrel(f);
  run(p, 378);
  run(p, 150, {});
  assert.equal(p.water, true);
  assert.ok(p.y < WATER);
  until(p, () => p.grounded && !p.water, { forward: 1 }, 340);
  const a = at(f, -6, 71.25, Math.PI);
  until(a, () => a.climb);
  const start = a.climbAngle;
  run(a, 29, { side: 1 });
  assert.notEqual(a.climbAngle, start);
  assert.equal(a.climb.id, 'peak');
  step(a, { jump: true });
  assert.equal(a.climb, null);
  assert.ok(a.vy > 0);
});

test('Saves restore a live climb and a map pin, then allow stepping onto the branch', () => {
  const f = new Forest();
  const p = at(f, -6, 71.25, Math.PI);
  until(p, () => p.climb);
  run(p, 44);
  p.waypoint = { x: 22, z: 57 };
  const save = JSON.parse(JSON.stringify(p.serialize()));
  const other = new Squirrel(new Forest(), () => {}, save);
  assert.equal(other.climb?.id, 'peak');
  assert.deepEqual(other.waypoint, p.waypoint);
  assert.ok(Math.abs(other.y - p.y) < 0.001);
  until(other, () => other.ledge);
  step(other, { action: true });
  assert.equal(other.support.limb.id, 'peak-0');
  run(other, 74);
  assert.ok(other.gold.has('pines'));
  assert.ok(other.found.has('pines'));
  assert.ok(other.trail()?.rare !== 'pines');
});

test('A player can return through the mouth of the oak and bank provisions', () => {
  const p = at(new Forest(), 0, -5, Math.PI);
  until(p, () => p.ledge?.id === 'home-0');
  step(p, { action: true });
  assert.equal(p.support.limb.id, 'home-0');
  run(p, 71);
  assert.ok(p.bag > 0);
  run(p, 100, { forward: -1 });
  assert.equal(p.bag, 0);
  assert.ok(p.stored > 0);
  assert.ok(p.inDen());
});

test('Golden acorns have distinct sites. The bridge log and the ruined wall are traversable.', () => {
  const f = new Forest();
  const gold = f
    .around(0, 0, 4)
    .flatMap((t) => t.nuts)
    .filter((n) => n.rare);
  assert.deepEqual(
    gold.map((n) => n.rare).sort(),
    places
      .slice(1)
      .map((s) => s.id)
      .sort(),
  );
  const ford = gold.find((n) => n.rare === 'ford');
  const crossing = at(f, 1.95, -10.65);
  to(crossing, ford.x, ford.z);
  assert.equal(crossing.lastFloor, 'log');
  assert.ok(crossing.gold.has('ford'));
  const ridge = places.find((site) => site.id === 'pines');
  const climber = at(f, ridge.x, ridge.z - 3, Math.PI);
  until(climber, () => climber.ledge?.id === 'peak-0');
  step(climber, { action: true });
  assert.equal(climber.support?.limb?.id, 'peak-0');
  until(climber, () => climber.gold.has('pines'));
  assert.equal(climber.lastFloor, 'branch');

  const player = at(f, -41.92, 20);
  const wall = f.tile(-2, 1).rocks.filter((r) => r.course);
  assert.equal(wall.length, 7);
  for (const r of wall) {
    to(player, r.x, r.z, true);
    assert.equal(player.lastFloor, 'rock');
    assert.ok(Math.abs(player.y - r.y - r.h) < 0.1);
  }
  assert.ok(player.gold.has('ruin'));
  for (const id of ['mushrooms', 'stones', 'flowers']) {
    const s = places.find((s) => s.id === id);
    const arrival = at(f, s.x - 0.99, s.z);
    to(arrival, s.x, s.z);
    assert.ok(arrival.gold.has(id), id);
    const n = gold.find((n) => n.rare === id);
    assert.ok(arrival.collected(n));
    const saved = arrival.serialize();
    saved.taken = [];
    const next = new Squirrel(f, () => {}, saved);
    step(next);
    assert.equal(next.bag, arrival.bag);
  }
});

test('A complete circuit from the hollow collects all six golden acorns and banks them without respawning', () => {
  const f = new Forest();
  const p = new Squirrel(f);
  const runTo = (x, z) => to(p, x, z, false, true);
  // Walk off the starting limb, take the lower route to the river and cross on the log.
  to(p, 0, -4);
  to(p, 2.2, -4);
  to(p, 2, -10.65);
  to(p, 3.12, -17.58);
  to(p, 4, -25);
  assert.ok(p.gold.has('ford'));
  for (const id of ['stones', 'mushrooms', 'flowers']) {
    const site = places.find((s) => s.id === id);
    runTo(site.x, site.z);
    assert.ok(p.gold.has(id));
  }
  runTo(-6, 71);
  to(p, -6, 72.4);
  until(p, () => p.ledge?.id === 'peak-0');
  step(p, { action: true });
  until(p, () => p.gold.has('pines'));
  runTo(-41.92, 20);
  for (const r of f.tile(-2, 1).rocks.filter((q) => q.course)) to(p, r.x, r.z, true);
  assert.equal(p.gold.size, 6);
  assert.equal(p.found.size, 7);
  const supplies = p.bag;
  runTo(0, -3.35);
  assert.equal(p.bag, 0);
  assert.ok(p.stored >= supplies);
  assert.ok(p.distance > 400);
  const resumed = new Squirrel(new Forest(), () => {}, p.serialize());
  assert.equal(resumed.gold.size, 6);
  assert.equal(resumed.stored, p.stored);
});

test('Free travel crosses many stream sectors without hitting boundaries. Returning tiles are stable.', () => {
  const forest = new Forest();
  const initial = JSON.stringify(forest.tile(1, 0));
  const p = at(forest, 8, -2, Math.PI / 2);
  // A swim along the channel exercises streaming without running into trunks.
  p.x = 0;
  p.z = river(0);
  p.y = WATER - 0.105;
  for (let i = 0; i < 9800; i++) {
    p.yaw = Math.atan2(1, p.z - river(p.x + 1));
    step(p, { forward: 1, sprint: true });
    assert.ok(Number.isFinite(p.y));
    assert.ok(forest.tiles.size <= 225);
  }
  assert.ok(p.x > 205);
  assert.equal(JSON.stringify(forest.tile(1, 0)), initial);
  p.spawn();
  step(p);
  assert.ok(p.inDen());
});
test('Corrupt saves cannot move the player out of the playable coordinate range', () => {
  for (const x of [NaN, Infinity, -4e12]) {
    const p = new Squirrel(new Forest(), () => {}, { version: 1, x, y: 0, z: 0, pitch: 0, yaw: 0 });
    assert.ok(p.inDen());
  }
});
