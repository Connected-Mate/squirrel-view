import {
  WATER,
  along,
  clamp,
  dist2,
  mix,
  nestFloor,
  nestPath,
  places,
  smooth,
  terrain,
  treeRadius,
  wrap,
} from './world.js';

const { hypot, sin, cos, abs, max, min, atan2, exp, sqrt } = Math;
const GRAVITY = 18.6;
const RADIUS = 0.173;
const GROUND_STEP = 0.32;
const WALK_PITCH = -Math.PI / 30; // Six degrees above the horizontal.
const RUN = 4.45,
  SPRINT = 7.65;

export function rockTop(rock, x, z) {
  const d = ((x - rock.x) ** 2 + (z - rock.z) ** 2) / rock.r ** 2;
  if (d >= 1) return -Infinity;
  return rock.y + rock.h * sqrt(1 - (rock.standing ? d ** 4 : d));
}

// Project onto a tapered branch. Only the upper surface is solid, so a jump
// from below a perch doesn't hit an invisible wall or stick to its underside.
export function branchAt(limb, x, z, padding = 0.115) {
  if (abs(x - limb.x) > limb.reach || abs(z - limb.z) > limb.reach) return null;
  let best = null,
    nearest = Infinity;
  for (let n = 1; n < limb.points.length; n++) {
    const a = limb.points[n - 1],
      b = limb.points[n],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const cx = a.x + t * dx,
      cz = a.z + t * dz,
      r = mix(a.r, b.r, t);
    const d2 = (x - cx) ** 2 + (z - cz) ** 2;
    if (d2 >= nearest || d2 > (r + padding) ** 2) continue;
    nearest = d2;
    best = {
      x: cx,
      z: cz,
      r,
      dx,
      dz,
      limb,
      y: mix(a.y, b.y, t) + r - 0.24 * min(d2 / r, r),
      distance: sqrt(d2),
    };
  }
  return best;
}

export function surface(local, x, z, ceiling, previous = null) {
  // If two treetops intersect, keep the branch the player chose until a jump.
  if (previous?.limb?.crown) {
    const perch = branchAt(previous.limb, x, z, 0.19);
    if (perch && perch.y <= ceiling) return { ...perch, type: 'branch' };
  }
  if (nestPath(x, z) && z > -2.52 && ceiling >= nestFloor(z) - 0.055 && ceiling < 14)
    return { y: nestFloor(z), type: 'nest' };
  const ground = terrain(x, z);
  const height = max(WATER - 0.105, ground);
  let result = { y: height, type: ground < height ? 'water' : 'ground' };
  for (const rock of local.rocks) {
    const y = rockTop(rock, x, z);
    if (y > result.y && y <= ceiling) result = { y, type: 'rock' };
  }
  for (const limb of local.limbs) {
    const p = branchAt(limb, x, z, previous?.limb === limb ? 0.19 : 0.125);
    if (p && p.y > result.y && p.y <= ceiling) result = { ...p, type: limb.tree ? 'branch' : 'log' };
  }
  return result;
}

export class Squirrel {
  constructor(forest, notify = () => {}, saved = null) {
    this.forest = forest;
    this.emit = notify;
    this.taken = new Set();
    this.gold = new Set();
    this.found = new Set(['nest']);
    this.bag = 0;
    this.stored = 0;
    this.distance = 0;
    this.elapsed = 0;
    this.waypoint = null;
    this.scent = 0;
    this.keepNut = false;
    this.lastRare = false;
    this.spawn();
    if (saved) this.restore(saved);
  }

  spawn() {
    const p = this.forest.start;
    Object.assign(this, {
      x: p.x,
      y: p.y,
      z: p.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      face: 0,
      pitch: 0.035,
      autoView: true,
      turn: null,
      brace: null,
      keepNut: false,
      scent: 0,
      grounded: true,
      support: null,
      climb: null,
      nearest: null,
      ledge: null,
      stepTime: 0,
      speed: 0,
      coyote: 0.12,
      jumpBuffer: 0,
      noGrab: 0.2,
      pushing: 0,
      impact: 0,
      leap: 0,
      gait: 0,
      water: false,
      base: 0,
      lastFloor: 'nest',
      grabbedAt: -10,
    });
    this.local = this.forest.local(this.x, this.z);
    this.support = surface(this.local, this.x, this.z, this.y + 0.26);
    this.base = this.support.y;
    this.y = this.base;
    this.nearest = this.nearTree();
  }

  serialize() {
    return {
      version: 1,
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      autoView: this.autoView,
      turning: !!this.turn,
      lastRare: this.lastRare,
      bag: this.bag,
      stored: this.stored,
      distance: this.distance,
      climbing: this.climb?.id ?? null,
      perch: this.support?.limb?.crown ? this.support.limb.id : null,
      face: this.face,
      velocity: [this.vx, this.vy, this.vz],
      elapsed: this.elapsed,
      waypoint: this.waypoint,
      taken: [...this.taken].slice(-1800),
      gold: [...this.gold],
      found: [...this.found],
    };
  }
  restore(s) {
    if (s?.version !== 1 || ![s.x, s.y, s.z, s.yaw, s.pitch].every(Number.isFinite)) return;
    if (Math.max(abs(s.x), abs(s.z)) > 100000 || abs(s.y) > 1000) return;
    for (const k of ['bag', 'stored', 'distance', 'elapsed'])
      if (Number.isFinite(s[k])) this[k] = max(0, s[k]);
    if (Array.isArray(s.taken)) this.taken = new Set(s.taken);
    const valid = new Set(places.map((q) => q.id));
    if (Array.isArray(s.gold)) this.gold = new Set(s.gold.filter((k) => k !== 'nest' && valid.has(k)));
    if (Array.isArray(s.found)) this.found = new Set(['nest', ...s.found.filter((k) => valid.has(k))]);
    if (Number.isFinite(s.waypoint?.x) && Number.isFinite(s.waypoint?.z)) this.waypoint = s.waypoint;
    this.x = s.x;
    this.z = s.z;
    this.y = s.y;
    this.yaw = wrap(s.yaw);
    this.face = Number.isFinite(s.face) ? wrap(s.face) : this.yaw;
    this.pitch = clamp(s.pitch, -1.54, 1.54);
    // Keep custom sight lines in saves from before the walking view was raised.
    this.autoView =
      typeof s.autoView === 'boolean' ? s.autoView : [0.035, 0.2, 0.22, -1.24].includes(s.pitch);
    const v = s.velocity;
    if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))
      [this.vx, this.vy, this.vz] = v.map((x) => clamp(x, -40, 40));
    this.lastRare = !!s.lastRare;
    this.local = this.forest.local(this.x, this.z);
    // Restore the grip first. The top of a passing branch must not
    // move a climbing player up or down during a save and reload.
    const trunk = this.local.trees.find((t) => t.id === s.climbing);
    if (trunk && abs(sqrt(dist2(this, trunk)) - treeRadius(trunk, this.y)) < 1) {
      this.climb = this.nearest = trunk;
      this.climbAngle = atan2(this.x - trunk.x, trunk.z - this.z);
      this.grounded = this.water = false;
      this.y = min(this.y, trunk.climbLimit);
      this.base = terrain(this.x, this.z);
      this.ledge = this.branchInReach();
      this.support = null;
      this.vx = this.vy = this.vz = 0;
      if (this.atTop && this.autoView && s.turning) this.reachTop();
      return;
    }
    const perch = s.perch && this.local.limbs.find((l) => l.crown && l.id === s.perch);
    this.support = surface(this.local, this.x, this.z, this.y + 0.3, { limb: perch });
    this.base = this.support.y;
    this.grounded = this.y <= this.base + 0.08 && this.vy <= 0;
    if (this.grounded) {
      this.y = this.base;
      this.lastFloor = this.support.type;
      this.water = this.lastFloor === 'water';
    }
    this.nearest = this.nearTree();
  }

  get atTop() {
    return !!this.climb && this.y >= this.climb.climbLimit;
  }

  look(dx, dy) {
    // A look gesture always takes priority, including during the turn at the fork.
    if (dy || (dx && this.climb)) {
      this.autoView = false;
      this.turn = null;
    }
    this.yaw = wrap(this.yaw + dx);
    this.pitch = clamp(this.pitch + dy, -1.532, 1.528);
  }

  walkingView(dt) {
    if (!this.autoView || !this.grounded || this.speed < 0.15 || this.inDen()) return;
    let target = WALK_PITCH;
    if (this.lastFloor === 'ground' && !this.reducedMotion) {
      // Look a few steps ahead. Ignore small bumps and never point down at the soil.
      const rise = terrain(this.x + sin(this.yaw) * 1.8, this.z - cos(this.yaw) * 1.8) - this.y;
      target -= clamp((rise - 0.09) * 0.34, 0, 0.21);
    }
    this.pitch = mix(this.pitch, target, 1 - exp(-dt * 5.5));
  }

  nearTree() {
    let pick = null,
      gap = 0.7;
    for (const t of this.local.trees) {
      if (t.style === 'home' && nestPath(this.x, this.z) && this.y >= 12.39 && this.y < 13.64) continue;
      if (this.y > t.base + t.h * 0.79 || this.y < t.base - 1.6) continue;
      const d = hypot(this.x - t.x, this.z - t.z) - treeRadius(t, this.y) - RADIUS;
      if (d < gap) {
        gap = d;
        pick = t;
      }
    }
    return pick;
  }

  latch(tree) {
    this.climb = tree;
    this.keepNut = false;
    this.climbAngle = atan2(this.x - tree.x, tree.z - this.z);
    this.face = wrap(this.climbAngle + Math.PI);
    const returning = this.support?.limb?.crown && this.support.limb.tree === tree.id;
    this.yaw = returning ? this.climbAngle : this.face;
    this.pitch = returning ? WALK_PITCH : -1.24;
    this.autoView = true;
    this.brace = this.turn = null;
    this.vx = this.vy = this.vz = 0;
    this.grounded = this.water = false;
    this.jumpBuffer = this.coyote = 0;
    this.support = null;
    this.y = clamp(this.y, tree.base + 0.12, tree.climbLimit);
    if (this.atTop) this.reachTop();
    this.emit('grab');
  }
  leave() {
    this.climb = this.ledge = this.turn = null;
    this.autoView = true;
    this.noGrab = 0.48;
    this.pushing = 0;
    this.jumpBuffer = this.coyote = 0;
  }
  ontoBranch(limb, input) {
    const t = this.climb;
    const length = hypot(limb.points.at(-1).x - t.x, limb.points.at(-1).z - t.z);
    const target = along(
      limb,
      limb.id === 'home-0' ? 0.035 : clamp((t.r * 0.62 + 0.65) / length, 0.19, 0.59),
    );
    const next = along(limb, limb.id === 'home-0' ? 0.17 : 0.8);
    this.x = target.x;
    this.z = target.z;
    this.y = target.y;
    this.face = this.yaw = atan2(next.x - target.x, target.z - next.z);
    this.pitch = WALK_PITCH;
    // Do not turn a held climb input into a sprint onto a narrow limb.
    this.brace = input.forward || input.side ? { forward: input.forward, side: input.side } : null;
    this.leave();
    this.grounded = true;
    this.vx = this.vy = this.vz = 0;
    this.lastFloor = 'branch';
    this.support = surface(this.local, this.x, this.z, this.y + 0.3, { limb });
    this.y = this.base = this.support.y;
    this.emit('land', 0.22);
  }
  branchInReach() {
    if (this.atTop) return this.climb.limbs.at(-1);
    let best = null,
      score = Infinity;
    for (const limb of this.climb.limbs) {
      const fork = limb.points[0];
      const offset = abs((limb.id === 'home-0' ? 13.02 : fork.y + fork.r) - this.y);
      const cost = offset + abs(wrap(limb.angle - this.climbAngle)) * 0.14;
      if (offset < 1.14 && cost < score) {
        best = limb;
        score = cost;
      }
    }
    return best;
  }
  reachTop() {
    this.ledge = this.branchInReach();
    if (!this.autoView) return;
    // Look out past the trunk on the side of the highest fork. Only the
    // head turns, so orbiting, looking and jumping stay independent.
    const side = clamp(wrap(this.ledge.angle - this.climbAngle), -1.04, 1.04);
    this.turn = {
      progress: 0,
      yaw: wrap(this.climbAngle + side - this.yaw),
      pitch: -0.16 - this.pitch,
    };
  }
  turnAtTop(dt) {
    const turn = this.turn;
    if (!turn) return;
    // Rotate while still looking upwards, then settle the gaze on the canopy.
    const next = this.reducedMotion ? 1 : min(1, turn.progress + dt / 0.88);
    const delta = (a, b) => smooth(a, b, next) - smooth(a, b, turn.progress);
    this.yaw = wrap(this.yaw + turn.yaw * delta(0, 0.92));
    this.pitch += turn.pitch * delta(0.17, 1);
    turn.progress = next;
    if (next === 1) this.turn = null;
  }
  onBark(dt, input) {
    const t = this.climb;
    const wasTop = this.atTop;
    const omega = (2.2 * input.side) / (treeRadius(t, this.y) + RADIUS);
    this.climbAngle -= omega * dt;
    this.yaw = wrap(this.yaw - omega * dt);
    this.face = wrap(this.climbAngle + Math.PI);
    const up = input.forward * (input.sprint ? 4.8 : 3.2);
    const before = this.y;
    this.y = min(t.climbLimit, before + up * dt);
    this.speed = hypot((this.y - before) / dt, 2.2 * input.side);
    this.distance += this.speed * dt;
    this.gait += dt * this.speed * 4.3;
    const angle = this.climbAngle;
    const d = treeRadius(t, this.y) + RADIUS * 1.42;
    this.x = t.x + sin(angle) * d;
    this.z = t.z - cos(angle) * d;
    this.base = terrain(this.x, this.z);
    if (this.atTop) {
      if (!wasTop) this.reachTop();
      this.turnAtTop(dt);
    } else {
      this.turn = null;
      this.ledge = this.branchInReach();
      // Once facing outwards, let the lower forks come into view on the way down.
      if (this.autoView && up < 0 && cos(this.yaw - angle) > 0) {
        this.pitch = mix(this.pitch, 0.38, 1 - exp(-dt * 3.2));
      }
    }
    if (input.action && this.ledge) {
      this.ontoBranch(this.ledge, input);
      return;
    }
    if (input.jump || (this.y < this.base + 0.06 && input.forward < 0)) {
      this.leave();
      this.face = wrap(angle);
      if (input.jump || cos(this.yaw - angle) < 0) this.yaw = this.face;
      this.pitch = input.jump ? 0.22 : WALK_PITCH;
      const speed = input.jump ? (input.sprint ? 8.4 : 5.7) : 1.6;
      this.vx = sin(angle) * speed;
      this.vz = -cos(angle) * speed;
      this.vy = input.jump ? 5.8 : -0.5;
      if (input.jump) this.emit('jump');
      else this.brace = { forward: input.forward, side: input.side };
    }
    this.footsteps();
  }

  inDen() {
    return this.y > 12.34 && this.y < 13.8 && this.z > -2.52 && nestPath(this.x, this.z);
  }

  obstacles() {
    for (const t of this.local.trees) {
      if (this.y > t.base + t.h * 0.96) continue;
      if (t.style === 'home' && this.inDen()) {
        this.z = min(this.z, -0.115);
        const limit = 0.69 - 0.49 * smooth(1.05, 1.92, -this.z) + 0.06 * smooth(2.15, 2.52, -this.z);
        this.x = clamp(this.x, -limit, limit);
        continue;
      }
      const dx = this.x - t.x,
        dz = this.z - t.z,
        r = treeRadius(t, this.y) + RADIUS;
      if (dx * dx + dz * dz > r * r) continue;
      this.pushOut(t, dx, dz, r);
    }
    for (const s of this.local.rocks) {
      const dx = this.x - s.x,
        dz = this.z - s.z;
      const radius = s.r + RADIUS * 0.75;
      if (dx * dx + dz * dz > radius * radius || this.y + GROUND_STEP >= s.y + s.h) continue;
      const ratio = clamp((this.y + 0.26 - s.y) / s.h, 0, 1);
      const r = radius * (1 - ratio * ratio) ** (s.standing ? 0.125 : 0.5);
      if (dx * dx + dz * dz < r * r) this.pushOut(s, dx, dz, r);
    }
  }
  pushOut(obstacle, dx, dz, r) {
    const d = hypot(dx, dz);
    const nx = d > 0.0001 ? dx / d : 0,
      nz = d > 0.0001 ? dz / d : 1;
    this.x = obstacle.x + nx * r;
    this.z = obstacle.z + nz * r;
    const inward = min(0, this.vx * nx + this.vz * nz);
    this.vx -= inward * nx;
    this.vz -= inward * nz;
  }

  balance(dt, ix, iz) {
    const limb = this.support.limb;
    const p = branchAt(limb, this.x, this.z, limb.crown ? 0.19 + dt * SPRINT : 0.12);
    if (!p) return;
    if (limb.crown && p.distance > p.r * 0.65) {
      // The final fork is a lookout. Plant the feet before the edge,
      // retaining tangential motion so walking back never feels sticky.
      const nx = (this.x - p.x) / p.distance;
      const nz = (this.z - p.z) / p.distance;
      this.x = p.x + nx * p.r * 0.65;
      this.z = p.z + nz * p.r * 0.65;
      const outward = max(0, nx * this.vx + nz * this.vz);
      this.vx -= nx * outward;
      this.vz -= nz * outward;
    } else {
      const parallel = abs(ix * p.dx + iz * p.dz) / max(0.001, hypot(p.dx, p.dz));
      const grip = smoothGrip(parallel) * (1 - exp(-dt * (limb.scan ? 16 : p.r < 0.35 ? 12 : 5)));
      this.x = mix(this.x, p.x, grip);
      this.z = mix(this.z, p.z, grip);
    }
  }

  move(dt, input) {
    const { sprint } = input;
    let { forward, side } = input;
    if (this.brace) {
      const held = forward * this.brace.forward + side * this.brace.side;
      if (input.jump || input.action || held <= 0.01) this.brace = null;
      else forward = side = 0;
    }
    const ix = sin(this.yaw) * forward + cos(this.yaw) * side;
    const iz = -cos(this.yaw) * forward + sin(this.yaw) * side;
    const strength = min(1, hypot(ix, iz));
    const tree = this.nearTree();
    this.nearest = tree;
    const perch = this.support?.limb?.crown && this.support.limb;
    const facing =
      tree && (!perch || tree.id === perch.tree) && (tree.x - this.x) * ix + (tree.z - this.z) * iz > 0;
    if (this.noGrab <= 0 && tree) {
      this.pushing = facing && this.speed < 1.3 && this.grounded ? this.pushing + dt : 0;
      if (
        input.action ||
        (input.jump && facing) ||
        this.pushing > 0.24 ||
        (!this.grounded && facing && this.vy < 0.6)
      ) {
        this.latch(tree);
        return;
      }
    } else this.pushing = 0;

    this.jumpBuffer = input.jump ? 0.14 : max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? 0.108 : max(0, this.coyote - dt);
    if (this.coyote > 0 && this.jumpBuffer > 0 && !this.inDen()) {
      this.vy = this.water ? 5.75 : sprint ? 7.46 : 6.96;
      this.grounded = false;
      this.jumpBuffer = this.coyote = 0;
      this.leap = 1;
      this.noGrab = 0.16;
      this.emit(this.water ? 'splash' : 'jump');
    }
    const maxSpeed = this.water ? 2.45 : sprint ? SPRINT : RUN;
    const speed = maxSpeed / max(1, hypot(ix, iz));
    const accel = this.grounded ? 18 : strength ? 6.6 : 1.75;
    const blend = 1 - exp(-accel * dt);
    this.vx = mix(this.vx, ix * speed, blend);
    this.vz = mix(this.vz, iz * speed, blend);
    if (strength > 0.04) this.face = wrap(this.face + wrap(atan2(ix, -iz) - this.face) * (1 - exp(-17 * dt)));
    const fromX = this.x,
      fromZ = this.z,
      fromY = this.y;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.obstacles();
    if (this.grounded && this.support?.limb && (strength > 0.2 || this.support.limb.crown))
      this.balance(dt, ix, iz);
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    const top = fromY + (this.grounded ? GROUND_STEP : 0.03);
    const below = surface(this.local, this.x, this.z, top, this.support);
    this.base = below.y;
    if (this.vy <= 0 && this.y <= below.y + (this.grounded ? 0.16 : 0)) {
      if (!this.grounded && this.vy < -2.4) {
        this.impact = clamp(-this.vy * 0.075, 0, 1);
        this.emit(below.type === 'water' ? 'splash' : 'land', this.impact);
      } else if (!this.water && below.type === 'water') this.emit('splash');
      this.grounded = true;
      this.y = below.y;
      this.vy = 0;
      this.support = below;
      this.lastFloor = below.type;
      this.water = below.type === 'water';
    } else {
      this.grounded = false;
      this.water = false;
      this.support = null;
    }
    const delta = hypot(this.x - fromX, this.z - fromZ);
    this.distance += delta;
    this.speed = mix(this.speed, min(10, delta / dt), 1 - exp(-dt * 20));
    if (this.grounded) {
      this.gait += delta * (this.water ? 3.7 : 4.9);
      this.footsteps();
    }
  }

  footsteps() {
    if (this.gait - this.stepTime > Math.PI) {
      this.stepTime = this.gait;
      this.emit('step', this.climb ? 'bark' : this.lastFloor);
    }
  }

  trail() {
    let best = null,
      nearest = 24 ** 2;
    for (const n of this.local.nuts) {
      const d = dist2(n, this) + (n.y - this.y - 0.46) ** 2;
      if (!this.collected(n) && d < nearest) {
        nearest = d;
        best = n;
      }
    }
    return best;
  }

  gather() {
    for (const n of this.local.nuts) {
      if (this.collected(n) || dist2(n, this) > 0.71 || abs(n.y - this.y - 0.34) > 0.73) continue;
      this.taken.add(n.id);
      this.bag++;
      if (n.rare) this.gold.add(n.rare);
      this.lastRare = !!n.rare;
      this.grabbedAt = this.elapsed;
      this.emit('pickup', n);
    }
    for (const s of places)
      if (!this.found.has(s.id) && dist2(s, this) < s.radius * s.radius) {
        this.found.add(s.id);
        this.emit('discover', s);
      }
    if (this.bag > 0 && (this.inDen() || (this.x ** 2 + this.z ** 2 < 3.45 ** 2 && this.y < 2.5))) {
      const n = this.bag;
      this.stored += n;
      this.bag = 0;
      this.keepNut = false;
      this.emit('deposit', n);
    }
    if (this.waypoint && dist2(this.waypoint, this) < 3.2 ** 2) {
      this.waypoint = null;
      this.emit('arrive');
    }
  }
  collected(nut) {
    return this.taken.has(nut.id) || (!!nut.rare && this.gold.has(nut.rare));
  }

  tick(dt, input) {
    this.elapsed += dt;
    this.scent = max(0, this.scent - dt);
    this.impact = max(0, this.impact - 4 * dt);
    if (input.jump || (input.sprint && input.forward)) this.keepNut = false;
    this.leap = max(0, this.leap - 2.7 * dt);
    this.noGrab -= dt;
    this.local = this.forest.local(this.x, this.z);
    if (this.climb) this.onBark(dt, input);
    else {
      this.move(dt, input);
      this.walkingView(dt);
    }
    this.gather();
  }
}

function smoothGrip(dot) {
  return clamp((dot - 0.75) / 0.22, 0, 1);
}
