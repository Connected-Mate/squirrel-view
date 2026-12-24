import * as T from 'three';
import {
  TAU,
  TILE,
  WATER,
  autumn,
  clamp,
  grid,
  mix,
  noise,
  random,
  riverDistance,
  smooth,
  terrain,
  treeRadius,
} from './world.js';
import { Batch, color, createMesh, freeGroup, instances } from './art.js';

const { sin, cos, abs, hypot, min, max, PI } = Math;
const grassTints = [0x9cad48, 0xb4bf48, 0x709b3b, 0x93bd4b, 0x76a939, 0x668732].map(color);
const wood = color(0xe4c6a9),
  green = color(0xf4ffcb),
  white = color(0xffffff);
const litter = [0xb88144, 0xe89c3e, 0x994622, 0x9c8133, 0xe6a24f, 0x78913b].map(color);

function floor(tile, quality, art, parent) {
  const size = 32;
  const g = new T.PlaneGeometry(TILE, TILE, size, size);
  g.rotateX(-PI / 2);
  const a = g.attributes.position,
    uv = g.attributes.uv,
    colors = [],
    carpet = [];
  for (let i = 0; i < a.count; i++) {
    const x = tile.x + a.getX(i),
      z = tile.z + a.getZ(i);
    const y = terrain(x, z),
      wet = riverDistance(x, z);
    a.setXYZ(i, x, y, z);
    uv.setXY(i, x / 3.2, z / 3.2);
    const motes = noise(x * 0.6, z * 0.6, 74);
    const patch = noise(x * 0.15, z * 0.15, 44) * 0.94 + 0.42 * motes - 0.09;
    const strand = noise(x * 0.033, z * 0.033, 18);
    const path = Math.abs(Math.sin(0.17 * z + 0.44) + Math.sin(0.19 * x - 0.25));
    const road = 0.69 * smooth(0.28, 0.02, path);
    const blades = (patch - road * 0.82) * smooth(0.05, 1.4, wet);
    let occ = 1;
    for (const t of tile.trees) {
      const d = (x - t.x) ** 2 + (z - t.z) ** 2;
      if (d < 10) occ *= 0.4 + 0.6 * smooth(0.1, 2.4 + t.r * t.r, d);
    }
    const tone = occ * (0.84 + 0.23 * strand + 0.28 * motes);
    const bank = smooth(0.08, 1.9, wet);
    colors.push(tone * mix(1.7, 1.05, bank), tone * mix(1.53, 1.0, bank), tone * mix(1.45, 0.95, bank));
    carpet.push(blades);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setAttribute('carpet', new T.Float32BufferAttribute(carpet, 1));
  g.computeVertexNormals();
  createMesh(parent, g, art.ground, false, true);
}

function crown(batch, p, size, clr, g, detail) {
  // A glade opens over the starting limb. Keep both the jump and the
  // sightline towards the sun clear of oversized far-canopy cards.
  const trail = p.z < 1 && p.z > -34 && p.y > 9 && p.y < 29;
  const clear = trail
    ? Math.min(
        Math.hypot(p.x, p.y - 14.4),
        Math.hypot(p.x - 0.7 * (p.z + 2.18), p.y - 13.4 + 0.62 * (p.z + 2.18)),
      )
    : 100;
  if (clear < 3.36) return;
  size = Math.min(size, 1.17 * (clear - 2.95));
  const cards = detail === 0 ? 5 : detail === 1 ? 4 : 3;
  const a = g() * TAU;
  for (let k = 0; k < cards; k++) {
    const turn = a + k * 2.39;
    const w = size * (0.74 + g() * 0.28),
      z = 0.13 * size;
    const tilt = (0.15 + 0.47 * k + g() * 0.4) * (k % 2 ? 1 : -1);
    batch.spray(
      p.x + cos(turn) * z,
      p.y + (g() - 0.5) * size * 0.38,
      p.z + sin(turn) * z,
      w,
      w,
      turn,
      tilt,
      clr,
      0.85 + g() * 0.34,
    );
  }
}

function conifer(t, quality, point, bark, barkColor, needles) {
  const g = random(t.variant + 777);
  const count = quality === 2 ? 28 : quality === 1 ? 52 : 78;
  for (let i = 0; i < count; i++) {
    const u = i / count,
      f = 0.175 + 0.82 * u;
    const q = point(f);
    const a = 2.39996 * i + g() * 0.47;
    const reach = (0.86 + 0.25 * g()) * (t.h * 0.181) * (1 - u * 0.87);
    const rise = (u - 0.56 + g() * 0.37) * reach * 0.57;
    const end = { x: q.x + sin(a) * reach, z: q.z - cos(a) * reach, y: q.y + rise, r: 0.018 };
    const m = {
      x: mix(q.x, end.x, 0.54),
      y: q.y + rise * 0.56 - reach * 0.137,
      z: mix(q.z, end.z, 0.54),
      r: 0.061,
    };
    if (quality < 2) bark.tube([{ ...q, r: 0.091 }, m, end], 4, barkColor, { rough: 0.12 });
    const tone = color(0xb7daab)
      .lerp(color(0xe4eea8), u * 0.62)
      .multiplyScalar(0.69 + g() * 0.69);
    const length = reach * 1.03 + 0.49;
    const pitch = Math.atan2(rise, reach);
    for (const sign of [-1, 1]) {
      const angle = a + 0.33 * sign;
      needles.spray(
        m.x,
        m.y + 0.08,
        m.z,
        length * 0.84,
        length,
        angle + Math.PI,
        pitch + sign * 0.37,
        tone,
        1.05,
      );
    }
    needles.spray(end.x, end.y - 0.05, end.z, length * 0.56, length * 0.65, a + Math.PI, 0.26, tone, 1.12);
  }
}
function treeWood(t, quality, bark, top, leaves, needles) {
  const rng = random(t.variant);
  const { x, z, base, r, h } = t,
    near = quality === 0,
    distant = quality === 2;
  const angle = rng() * TAU,
    twist = rng() - 0.5,
    warm = autumn(x, z);
  const birch = t.r < 0.52 && rng() < 0.31;
  const barkColor = color(birch ? 0xffead9 : 0xe9c8ac).multiplyScalar((birch ? 1.95 : 0.86) + rng() * 0.23);
  const leafColor = color(0x9dae57)
    .lerp(color(0xefaa47), 0.13 + 0.69 * warm)
    .offsetHSL((rng() - 0.5) * 0.058, rng() * 0.09, (rng() - 0.46) * 0.17);
  const canopyBase = t.style === 'home' ? 0.52 : 0.43 + rng() * 0.13;
  const trunk = [];
  const point = (f) => {
    const lean = smooth(0.65, 1, f);
    const bend = r * 0.15 * smooth(0, 0.18, f);
    return {
      x: x + lean * (1.9 * twist + sin(f * 13 + twist) * r) + bend * sin(f * 11 + angle),
      z: z + lean * (1.7 * twist + cos(f * 11 + angle) * r) + bend * cos(f * 13 + twist),
      y: base + f * h,
      r: treeRadius(t, base + f * h) * mix(1, 0.12, smooth(0.68, 1, f)),
      tint: mix(0.53, 1, smooth(-0.04, 0.18, f)),
    };
  };
  const heights = distant
    ? [-0.078, 0.17, 0.76, 1]
    : [-0.06, 0, 0.033, 0.075, 0.17, 0.26, 0.34, 0.43, 0.52, 0.62, 0.71, 0.805, 0.89, 0.954, 1];
  for (const s of heights) trunk.push(point(s));
  if (t.style !== 'home')
    bark.tube(trunk, near ? 15 : distant ? 6 : 9, barkColor, { seed: angle, rough: 0.077 });
  if (!distant && t.style !== 'home') {
    const count = near ? 8 : 4;
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count + angle + 0.32 * rng();
      const roots = [];
      const length = r * (1.56 + rng() * 1.97);
      for (const f of [0, 0.28, 0.59, 1]) {
        const d = r * 0.56 + length * f;
        const px = x + d * sin(a + 0.22 * f),
          pz = z + d * cos(a + 0.22 * f);
        roots.push({
          x: px,
          z: pz,
          y: mix(base + r * 1.04, terrain(px, pz) - r * 0.21, f ** 0.46),
          r: r * (0.48 - 0.39 * f),
        });
      }
      bark.tube(roots, near ? 6 : 4, barkColor, { rough: 0.1 });
    }
  }
  for (const limb of t.limbs) {
    if (limb.scan) continue;
    const pts = limb.points;
    const end = pts.at(-1),
      m = pts[2],
      a = limb.angle;
    const reduced = near ? pts : [pts[0], m, end];
    bark.tube(reduced, near ? 9 : distant ? 4 : 6, barkColor, { seed: a, cap: true });
    if (!distant) top.tube(reduced, near ? 6 : 3, green, { seed: a, moss: true, scale: 0.62 });
    if (distant || t.pine) continue;
    const high = end.y - base > h * 0.31;
    const fork = random(t.variant + Math.floor(a * 1000));
    // Extend solid, traversable limbs into multiple narrowing woody tips.
    const tipLength = 0.84 + fork() * 1.34;
    for (const s of [-1, 1]) {
      const angle = a + s * (0.13 + 0.57 * fork());
      const ln = tipLength * (0.68 + 0.46 * fork());
      const pt = {
        x: end.x + sin(angle) * ln,
        y: end.y + 0.24 + fork() * 1.2,
        z: end.z - cos(angle) * ln,
        r: 0.014,
      };
      const mid = {
        x: mix(end.x, pt.x, 0.45),
        y: mix(end.y, pt.y, 0.26),
        z: mix(end.z, pt.z, 0.46),
        r: end.r * 0.46,
      };
      bark.tube([{ ...end, r: end.r * 0.82 }, mid, pt], near ? 5 : 3, barkColor);
      if (fork() > 0.27) crown(leaves, pt, high ? 2.54 : 1.55, leafColor, fork, quality);
    }
    // Secondary twigs break up the silhouette of straight runnable limbs.
    if (!t.style && near) {
      const axis = pts[Math.max(1, Math.floor(pts.length * 0.51))];
      const skew = a + (fork() < 0.5 ? 1 : -1) * (0.49 + fork() * 0.94);
      const side = 0.67 + fork() * 1.49;
      const tip = {
        x: axis.x + sin(skew) * side,
        z: axis.z - cos(skew) * side,
        y: axis.y + 0.3 + fork() * 0.95,
        r: 0.013,
      };
      const elbow = {
        x: mix(axis.x, tip.x, 0.43) + 0.25 * cos(skew),
        z: mix(axis.z, tip.z, 0.43) + 0.28 * sin(skew),
        y: mix(axis.y, tip.y, 0.55) + 0.33 * (fork() - 0.28),
        r: axis.r * 0.2,
      };
      bark.tube([{ ...axis, r: axis.r * 0.46 }, elbow, tip], 4, barkColor);
      if (fork() < 0.81) crown(leaves, tip, 1.58 + fork() * 0.85, leafColor, fork, quality);
    }
    const count = high ? 2 : 1;
    const noLeaves = limb.id === 'home-0' || limb.id === 'west-0' || limb.id === 'east-0';
    for (let j = 0; j < count && !noLeaves; j++) {
      const tip = pts.at(-2 - j);
      const dir = a + (j ? 1.11 : -1.07) * (0.63 + rng() * 0.64);
      const size = high ? 1.62 : 1.04;
      const ex = tip.x + sin(dir) * size,
        ez = tip.z - cos(dir) * size,
        ey = tip.y + 0.71 + rng() * size * 0.86;
      const q = { x: ex, y: ey, z: ez, r: 0.025 };
      bark.tube(
        [
          { ...tip, r: tip.r * 0.53 },
          { x: mix(tip.x, ex, 0.62), y: ey - 0.71, z: mix(tip.z, ez, 0.41), r: 0.073 },
          q,
        ],
        4,
        barkColor,
      );
      if (high || rng() < 0.61) crown(leaves, q, size * (high ? 1.75 : 1.45), leafColor, rng, quality);
    }
  }
  if (t.pine) {
    conifer(t, quality, point, bark, barkColor, needles);
    return;
  }
  // Crooked upper branches and translucent sprays form the crown. Each
  // canopy has its own spiral, lean and length instead of a solid ball.
  const count = near ? 16 : distant ? 9 : 13;
  for (let i = 0; i < count; i++) {
    const f = i / count;
    const q = point(canopyBase + (0.985 - canopyBase) * f);
    const angle = i * 2.39996 + rng() * 0.81 + twist * 5;
    const L = (h * 0.21 + r * 0.68) * (1.14 - f * f * 0.67) * (0.72 + 0.47 * rng());
    const height = L * (0.34 + f * 0.42 + rng() * 0.56);
    const ex = q.x + sin(angle) * L,
      ez = q.z - cos(angle) * L;
    const b = {
      x: mix(q.x, ex, 0.48) + cos(angle) * 0.34,
      y: q.y + height * 0.27,
      z: mix(q.z, ez, 0.54),
      r: q.r * 0.24,
    };
    const c = { x: ex, y: q.y + height, z: ez, r: 0.028 };
    bark.tube([{ ...q, r: q.r * 0.48 }, b, c], distant ? 3 : 5, barkColor, { rough: 0.06 });
    const area = (h * 0.184 + 0.78) * (0.75 + 0.45 * rng()) * (distant ? 1.48 : 1);
    const tint = leafColor.clone().multiplyScalar(0.7 + f * 0.49 + 0.14 * rng());
    crown(leaves, c, area, tint, rng, quality);
    if (!distant && i % 2 === 0) {
      const end = {
        x: b.x + cos(angle) * 1.59,
        y: b.y + height * 0.64,
        z: b.z + sin(angle) * 1.59,
        r: 0.026,
      };
      bark.tube([b, end], 4, barkColor);
      crown(leaves, end, area * 0.81, tint, rng, quality);
    }
  }
}

// Light-catching hazel shoots grow in small colonies between mature trunks.
function shrubs(tile, quality, bark, leaves) {
  if (quality === 2) return;
  const rng = random(tile.seed + 226);
  const twigTint = color(0xa58c65);
  for (let i = 0; i < 10; i++) {
    const x = tile.x + (rng() - 0.5) * TILE,
      z = tile.z + (rng() - 0.5) * TILE;
    if (riverDistance(x, z) < 0.69 || (abs(x) < 3.8 && z < 4 && z > -34)) continue;
    if (tile.sites.some((s) => hypot(s.x - x, s.z - z) < s.radius * 0.71)) continue;
    if (tile.trees.some((t) => hypot(t.x - x, t.z - z) < t.r + 1.24)) continue;
    const y = terrain(x, z) - 0.12;
    const h = 1.28 + 3.1 * rng(),
      a = rng() * TAU;
    const tint = color(0x94b63b)
      .lerp(color(0xe6982b), 0.73 * autumn(x, z) + rng() * 0.23)
      .multiplyScalar(0.62 + rng() * 0.49);
    for (let k = 0; k < 4; k++) {
      const angle = a + k * 2.39,
        d = 0.74 + rng() * 0.53;
      const ox = sin(angle) * d,
        oz = cos(angle) * d;
      const rise = h * (0.57 + rng() * 0.44);
      const elbow = { x: x + ox * 0.38, y: y + rise * 0.55, z: z + oz * 0.4, r: 0.022 };
      const tip = { x: x + ox, y: y + rise, z: z + oz, r: 0.005 };
      bark.tube([{ x, y, z, r: 0.052 }, elbow, tip], 3, twigTint);
      crown(leaves, tip, 0.83 + rng() * 0.86, tint, rng, 1);
      const fork = { x: elbow.x - oz * 0.57, z: elbow.z + ox * 0.57, y: elbow.y + rise * 0.16, r: 0.008 };
      bark.tube([elbow, fork], 3, twigTint);
      crown(leaves, fork, 0.8 + rng() * 0.51, tint, rng, 1);
    }
  }
}

function grassTuft(batch, x, y, z, size, tint, rng, quality) {
  const n = quality ? 4 : 7;
  const phase = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const a = phase + i * 2.4,
      dx = sin(a),
      dz = cos(a);
    const r = size * rng() * 0.52;
    const X = x + dx * r,
      Z = z + dz * r,
      w = size * (0.032 + 0.066 * rng()),
      h = size * (0.56 + 0.58 * rng());
    const k = batch.vertex(X - w * dz, y, Z + w * dx, 0, 1, 0, 0, 0, tint, 0.32);
    batch.vertex(X + w * dz, y, Z - w * dx, 0, 1, 0, 1, 0, tint, 0.4);
    if (!quality) {
      batch.vertex(
        X + dx * h * 0.22 + dz * w * 0.53,
        y + h * 0.68,
        Z + dz * h * 0.22 - dx * w * 0.53,
        0.32 * dx,
        0.95,
        0.32 * dz,
        1,
        0.59,
        tint,
        0.93,
      );
      batch.vertex(
        X + dx * h * 0.22 - dz * w * 0.53,
        y + h * 0.68,
        Z + dz * h * 0.22 + dx * w * 0.53,
        0.32 * dx,
        0.95,
        0.32 * dz,
        0,
        0.59,
        tint,
        0.92,
      );
      batch.quad(k, k + 1, k + 2, k + 3);
    }
    const v = batch.vertex(
      X + dx * h * 0.68,
      y + h,
      Z + dz * h * 0.68,
      dx * 0.42,
      0.903,
      dz * 0.42,
      0.5,
      1,
      tint,
      1.42,
    );
    if (quality) batch.index.push(k, k + 1, v);
    else batch.index.push(k + 3, k + 2, v);
  }
}

const pollen = color(0xffaf12);
const stem = color(0x729838);
function daisy(batch, x, y, z, rng, petals) {
  const h = 0.23 + 0.38 * rng(),
    size = 0.068 + 0.071 * rng();
  const phase = TAU * rng();
  const u = sin(phase),
    v = cos(phase);
  const cx = x + h * u * 0.21,
    cz = z + h * v * 0.21;
  const k = batch.vertex(x - 0.006, y, z, 0, 1, 0, 0, 0, stem, 0.39);
  batch.vertex(x + 0.006, y, z, 0, 1, 0, 1, 0, stem, 0.42);
  batch.vertex(cx + 0.004, y + h, cz, 0, 1, 0, 1, 1, stem, 0.86);
  batch.vertex(cx - 0.004, y + h, cz, 0, 1, 0, 0, 1, stem);
  batch.quad(k, k + 1, k + 2, k + 3);
  const n = 6 + Math.floor(size * 24);
  const cup = 0.25 * size;
  const center = batch.vertex(cx, y + h + cup * 0.81, cz, u * 0.29, 0.94, v * 0.29, 0.5, 1, pollen, 1.36);
  for (let i = 0; i < n; i++) {
    const a = phase + (i * TAU) / n;
    batch.vertex(
      cx + cup * sin(a),
      y + h - 0.12 * size * cos(a - phase),
      cz + cup * cos(a),
      sin(a) * 0.52,
      0.84,
      cos(a) * 0.52,
      0,
      1,
      pollen,
      0.7,
    );
  }
  for (let i = 0; i < n; i++) {
    const a = phase + ((i + 0.5) * TAU) / n;
    const dx = sin(a) * size,
      dz = cos(a) * size;
    const lean = -0.46 * cos(a - phase);
    const height = y + h + size * lean * 0.7;
    const s = batch.vertex(
      cx + dx * 0.17,
      y + h - 0.014,
      cz + dz * 0.17,
      u * 0.35,
      0.87,
      v * 0.35,
      0,
      1,
      petals,
      0.53,
    );
    for (const sign of [-1, 1])
      batch.vertex(
        cx + dx * 0.73 + dz * 0.248 * sign,
        height + size * 0.12,
        cz + dz * 0.73 - dx * 0.248 * sign,
        u * 0.38 - sign * 0.18,
        0.89,
        v * 0.38,
        1,
        1,
        petals,
        1.21,
      );
    batch.vertex(
      cx + dx,
      y + h + size * (0.15 + lean + 0.129 * sin(i * 2.8)),
      cz + dz,
      u * 0.56,
      0.81,
      v * 0.56,
      1,
      1,
      petals,
      1.43,
    );
    batch.index.push(
      center,
      center + 1 + i,
      center + 1 + ((i + 1) % n),
      s,
      s + 1,
      s + 2,
      s + 1,
      s + 3,
      s + 2,
    );
  }
}

function blades(tile, quality, art, parent) {
  if (quality > 1) return;
  const close = quality === 0;
  const rng = random(tile.seed + 5),
    batch = new Batch(),
    leaves = new Batch(),
    understory = new Batch();
  const flowers = tile.sites.some((s) => s.id === 'flowers');
  const whitePetals = color(0xfff9d5),
    bluePetals = color(0xae8eff),
    yellowPetals = color(0xffb415);
  const count = close ? 1700 : 440;
  for (let i = 0; i < count; i++) {
    const x = tile.x + (rng() - 0.5) * TILE,
      z = tile.z + (rng() - 0.5) * TILE;
    const damp = riverDistance(x, z);
    if (damp < -0.28) continue;
    const y = terrain(x, z) - 0.06;
    const thick = noise(x * 0.29, z * 0.29, 41);
    const size = 0.115 + 0.52 * thick ** 2 * rng() + 0.48 * Number(abs(damp) < 0.63);
    if (thick > 0.29 || flowers || damp < 1) {
      const tone = grassTints[Math.floor(rng() * grassTints.length)];
      grassTuft(batch, x, y, z, size, tone, rng, quality);
      if (close && rng() < (flowers ? 0.31 : 0.029)) {
        const hue = rng();
        daisy(batch, x, y, z, rng, hue < 0.54 ? whitePetals : hue < 0.85 ? yellowPetals : bluePetals);
      }
    }
    if (close && i % 3 === 0) {
      const size = 0.12 + rng() * 0.25,
        phi = rng() * TAU;
      leaves.spray(x, y + 0.094, z, size, size * 0.56, phi, rng() * 0.28, litter[i % litter.length], 1.2);
    }
  }
  if (hypot(tile.x - 52, tile.z - 32) < 29) {
    const sprig = random(1463);
    const petals = [whitePetals, bluePetals, yellowPetals, color(0xe35c29), color(0x9357bc)];
    for (let i = 0; i < 320; i++) {
      const a = sprig() * TAU,
        d = 0.5 + Math.sqrt(sprig()) * 10.4;
      const x = 52 + sin(a) * d,
        z = 32 + cos(a) * d;
      const paint = petals[Math.floor(sprig() * petals.length)];
      const candidates = random(i + 6481);
      for (let j = 0; j < 8; j++) {
        const px = x + candidates() - 0.5,
          pz = z + candidates() - 0.5;
        if (grid(px) !== tile.ix || grid(pz) !== tile.iz) continue;
        daisy(batch, px, terrain(px, pz) - 0.01, pz, candidates, paint);
      }
    }
  }
  for (const arm of tile.limbs) {
    if (arm.scan) continue;
    if (!close && arm.id !== 'home-0') continue;
    if (arm.points[0].r < 0.37 && rng() < 0.65) continue;
    const count = arm.id === 'home-0' ? 225 : arm.tree ? 16 : 65;
    for (let i = 0; i < count; i++) {
      const f = rng() * (arm.points.length - 1),
        index = Math.floor(f),
        p = arm.points[index],
        q = arm.points[index + 1],
        u = f - index;
      const r = mix(p.r, q.r, u);
      const side = (rng() < 0.5 ? -1 : 1) * (0.46 + rng() * 0.47);
      const x = mix(p.x, q.x, u) + r * side * cos(arm.angle),
        z = mix(p.z, q.z, u) + r * side * sin(arm.angle);
      const y = mix(p.y, q.y, u) + r * Math.sqrt(1 - side * side) - 0.025;
      grassTuft(batch, x, y, z, 0.052 + 0.101 * rng(), grassTints[i % 6], rng, 1);
    }
  }
  for (let i = 0; i < (close ? 1450 : 370); i++) {
    const x = tile.x + (rng() - 0.5) * TILE,
      z = tile.z + (rng() - 0.5) * TILE;
    const wet = riverDistance(x, z);
    if (wet < -0.18) continue;
    const forest = noise(x * 0.21, z * 0.21, 84);
    if (forest < 0.37 && wet > 1) continue;
    const s = (0.15 + rng() * 0.6) * forest + 0.37 * Number(wet < 0.75);
    const y = terrain(x, z) - 0.06;
    const tilt = 0.49 * PI;
    const angle = rng() * TAU;
    const tone = grassTints[Math.floor(rng() * 6)];
    for (let n = 0; n < 2; n++)
      understory.spray(
        x,
        y + 0.52 * s,
        z,
        1.5 * s,
        s * 1.14,
        angle + n * 1.48,
        tilt - 0.26 * rng(),
        tone,
        0.87 + rng() * 0.47,
      );
  }
  understory.build(parent, art.tufts, false);
  batch.build(parent, art.grass, false);
  leaves.build(parent, art.fallen, false);
}

function details(tile, quality, art, parent) {
  const close = quality === 0;
  if (quality === 2) return;
  const rocks = [],
    columns = [],
    wall = [];
  for (const s of tile.rocks) {
    const piece = { ...s, w: s.r, h: s.h, d: s.r, ay: s.spin };
    if (s.course) {
      const count = s.course + 1,
        d = s.h / count;
      for (let j = 0; j < count; j++) {
        const w = s.r * (1 - (0.055 * j) / count);
        wall.push({ x: s.x, y: s.y + j * d - 0.03, z: s.z, w, h: d + 0.046, d: w, ay: s.spin + j * 1.37 });
      }
    } else if (s.standing) columns.push(piece);
    else rocks.push(piece);
  }
  const rng = random(tile.seed + 149);
  if (close)
    for (let i = 0; i < 42; i++) {
      const x = tile.x + (rng() - 0.5) * TILE,
        z = tile.z + (rng() - 0.5) * TILE;
      const r = (0.042 + 0.144 * rng()) * (abs(riverDistance(x, z)) < 1.6 ? 1.84 : 1);
      rocks.push({ x, y: terrain(x, z), z, w: r, h: r * 0.65, d: r * 0.85, ay: rng() * TAU });
    }
  instances(parent, art.rock, art.stoneSkin, rocks, close);
  instances(parent, art.pillar, art.stoneSkin, columns, true);
  instances(parent, art.masonry, art.stoneSkin, wall, true);
  if (!close) return;
  instances(
    parent,
    art.mushroom,
    art.solid,
    tile.caps.map((c) => ({ ...c, ay: c.spin, az: 0.09 * sin(c.spin) })),
  );
  const ferns = [];
  for (let i = 0; i < 2; i++) {
    const x = tile.x + (rng() - 0.5) * TILE,
      z = tile.z + (rng() - 0.5) * TILE;
    if (riverDistance(x, z) < 0.14) continue;
    const y = terrain(x, z);
    for (let n = 0; n < 4; n++)
      ferns.push({
        x,
        y: y - 0.035,
        z,
        size: 0.95 + 1.5 * rng(),
        ay: rng() + n * 1.57,
        ax: -0.25 + rng() * 0.52,
      });
  }
  instances(parent, art.fern, art.sprouts, ferns, false);
}

function buildSector(tile, quality, art) {
  const parent = new T.Group();
  parent.name = 'grove ' + tile.ix + ' ' + tile.iz;
  floor(tile, quality, art, parent);
  const bark = new Batch(),
    moss = new Batch(),
    canopy = new Batch(),
    needles = new Batch();
  for (const tree of tile.trees) treeWood(tree, quality, bark, moss, canopy, needles);
  shrubs(tile, quality, bark, canopy);
  needles.build(parent, art.needle, quality === 0);
  for (const limb of tile.limbs)
    if (!limb.tree) {
      bark.tube(limb.points, quality ? 7 : 13, wood, { cap: true });
      moss.tube(limb.points, quality ? 3 : 7, green, { moss: true, scale: 0.66 });
    }
  const high = quality === 0;
  bark.build(parent, high ? art.bark : art.barkFar, quality !== 2);
  moss.build(parent, high ? art.moss : art.mossFar, false);
  canopy.build(parent, art.foliage, high);
  blades(tile, quality, art, parent);
  details(tile, quality, art, parent);
  return parent;
}

export class Woods {
  constructor(scene, forest, art, small) {
    this.scene = scene;
    this.forest = forest;
    this.art = art;
    this.small = small;
    this.sections = new Map();
    this.queue = [];
  }
  refresh(x, z) {
    const i = grid(x),
      j = grid(z);
    if (this.lastX === i && this.lastZ === j) return;
    this.lastX = i;
    this.lastZ = j;
    const wanted = new Set(),
      tasks = [];
    const radius = this.small ? 2 : 3;
    for (let b = -radius; b <= radius; b++)
      for (let a = -radius; a <= radius; a++) {
        const u = i + a,
          v = j + b,
          k = u + ':' + v;
        const d = hypot(a, b);
        if (d > radius + 0.58) continue;
        wanted.add(k);
        const quality = d < (this.small ? 0.9 : 1.55) ? 0 : d < (this.small ? 1.55 : 2.55) ? 1 : 2;
        if (this.sections.get(k)?.quality !== quality) tasks.push({ u, v, k, d, quality });
      }
    for (const [k, item] of this.sections)
      if (!wanted.has(k)) {
        freeGroup(item.mesh);
        this.sections.delete(k);
      }
    tasks.sort((a, b) => a.d - b.d);
    this.queue = tasks;
    if (tasks[0]?.d === 0) this.addNext();
  }
  addNext() {
    const task = this.queue.shift();
    if (!task) return false;
    const { u, v, k, quality } = task;
    const mesh = buildSector(this.forest.tile(u, v), quality, this.art);
    const old = this.sections.get(k);
    if (old) freeGroup(old.mesh);
    this.sections.set(k, { mesh, quality });
    this.scene.add(mesh);
    return true;
  }
}

export class Harvest {
  constructor(scene, art) {
    this.acorns = new T.InstancedMesh(art.acorn, art.shell, 220);
    this.rare = new T.InstancedMesh(art.golden, art.shell, 12);
    // Close nuts use the same individually sculpted cup scales as the paws.
    // Transform the original hand coordinate system to the forest mesh axes.
    this.close = new T.InstancedMesh(art.fruit, art.shell, 6);
    this.upend = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, -1).normalize(), PI);
    this.sprite = new T.Object3D();
    for (const set of [this.acorns, this.rare, this.close]) {
      set.frustumCulled = false;
      set.castShadow = set === this.close;
      set.receiveShadow = set !== this.rare;
      set.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(set);
    }
    const p = new T.BufferGeometry();
    p.setAttribute('position', new T.BufferAttribute(new Float32Array(240 * 3), 3));
    const glow = new T.PointsMaterial({
      color: 0xffac38,
      map: art.glow,
      size: 1.58,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    this.glints = new T.Points(p, glow);
    this.glints.frustumCulled = false;
    scene.add(this.glints);
  }
  update(player, time) {
    this.acorns.count = this.rare.count = this.close.count = 0;
    const sprite = this.sprite,
      dots = this.glints.geometry;
    let count = 0;
    for (const nut of player.local.nuts) {
      const range = (nut.x - player.x) ** 2 + (nut.z - player.z) ** 2;
      if (player.collected(nut) || range > 21 ** 2) continue;
      const near = range + (nut.y - player.y - 0.43) ** 2 < 3.8 ** 2;
      const set = nut.rare ? this.rare : near && this.close.count < 6 ? this.close : this.acorns;
      if (set.count >= set.instanceMatrix.count) continue;
      const y = nut.y - (nut.rare ? 0.021 : 0.083);
      sprite.position.set(nut.x, y, nut.z);
      sprite.rotation.set(0.39 + sin(nut.phase) * 0.42, nut.phase, 1.22 + 0.25 * sin(nut.phase));
      if (set === this.close) sprite.quaternion.multiply(this.upend);
      sprite.scale.setScalar(set === this.close ? 12 : 1);
      sprite.updateMatrix();
      set.setMatrixAt(set.count++, sprite.matrix);
      if (player.scent > 0 || nut.rare) dots.attributes.position.setXYZ(count++, nut.x, y, nut.z);
    }
    this.glints.material.opacity = player.scent > 0 ? 0.73 : 0.45 + 0.16 * sin(time * 4);
    dots.attributes.position.needsUpdate = true;
    dots.setDrawRange(0, count);
    this.acorns.instanceMatrix.needsUpdate = this.rare.instanceMatrix.needsUpdate = true;
    this.close.instanceMatrix.needsUpdate = true;
  }
}
