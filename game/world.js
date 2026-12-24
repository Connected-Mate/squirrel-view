// World coordinates are continuous. North is -Z. Tile boundaries only affect
// streaming, never the height function or the player's freedom to move.
import { limb as oakBranch, land as landing } from './oak.js';
export const TAU = Math.PI * 2;
export const TILE = 24;
export const WATER = -1.75;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const grid = (x) => Math.floor(x / TILE + 0.5);
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export function seed(x, z, offset = 0) {
  let n = Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801) ^ Math.imul(1719 + offset, 2654435761);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
export function random(initial) {
  let state = initial;
  return () => {
    let n = (state += 0x6d2b79f5);
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

const { sin, cos, abs, hypot, floor } = Math;
export function noise(x, z, salt = 0) {
  const i = floor(x),
    j = floor(z),
    u = smooth(0, 1, x - i),
    v = smooth(0, 1, z - j);
  return (
    mix(
      mix(seed(i, j, salt), seed(i + 1, j, salt), u),
      mix(seed(i, j + 1, salt), seed(i + 1, j + 1, salt), u),
      v,
    ) / 4294967296
  );
}

export const STREAM_GAP = 188;
export const river = (x) =>
  -24 + 6.8 * sin(x * 0.053 + 0.4) + 2.7 * sin(x * 0.136 + 0.53) + 8.5 * sin(x * 0.025);
export const riverWidth = (x) => 3.2 + sin(x * 0.092 + 0.5) * 0.8 + 0.26 * cos(x * 0.32);
export function riverDistance(x, z) {
  const d = z - river(x);
  return abs(d - STREAM_GAP * Math.round(d / STREAM_GAP)) - riverWidth(x);
}
export function terrain(x, z) {
  const d = riverDistance(x, z);
  const local = smooth(4, 19, hypot(x, z));
  const hills =
    (noise(x * 0.012, z * 0.012, 51) - 0.4) * 12 +
    3.9 * sin(0.072 * x + 0.027 * z) +
    2.15 * cos(z * 0.083 + x * 0.054) +
    1.65 * sin(0.11 * z - 0.075 * x) +
    2.1;
  const detail =
    1.2 * (noise(x * 0.11, z * 0.11, 12) - 0.5) + 0.13 * sin(0.82 * x + 0.35 * z) * cos(0.44 * z);
  let plateau = local * mix(0, hills, smooth(14, 47, hypot(x, z))) + detail * (0.32 + 0.68 * local);
  if (abs(x + 49) < 12 && abs(z - 20) < 12)
    plateau = mix(6.78 + 0.086 * detail, plateau, smooth(5.83, 11.78, hypot(x + 49, z - 20)));
  if (d < 0) return WATER - 0.09 + Math.max(-1.3, d * 0.51) + 0.07 * detail;
  const bank = WATER - 0.09 + d * 0.46 + 0.15 * detail;
  return mix(bank, Math.max(-0.42, plateau), smooth(0.9, 6 + Math.max(0, plateau) * 0.84, d));
}

export function autumn(x, z) {
  return smooth(
    0.29,
    0.75,
    noise((x + 120) * 0.014, (z - 50) * 0.014, 32) + 0.18 * sin(x * 0.086 + z * 0.054),
  );
}

export const places = [
  { id: 'nest', x: 0, z: 0, fr: 'Le Grand Chêne', en: 'The Great Oak', radius: 8 },
  { id: 'ford', x: 3, z: river(3), fr: 'Le Gué des loutres', en: 'Otter Ford', radius: 9 },
  { id: 'stones', x: -38, z: -51, fr: 'Le Cercle de pierre', en: 'The Standing Stones', radius: 11 },
  { id: 'mushrooms', x: 41, z: -44, fr: 'La Clairière aux amanites', en: 'Toadstool Glade', radius: 12 },
  { id: 'flowers', x: 52, z: 32, fr: 'Le Pré des papillons', en: 'Butterfly Meadow', radius: 13 },
  { id: 'ruin', x: -49, z: 20, fr: 'La Tour de mousse', en: 'Moss Tower', radius: 11 },
  { id: 'pines', x: -6, z: 74, fr: 'La Crête des pins', en: 'Pine Ridge', radius: 11 },
];

const planted = [
  // A connected set of broad limbs around the nest, then the open woods.
  [0, 0, 2.1, 32, 'home'],
  [-9.65, -9.6, 0.78, 23, 'west'],
  [8.6, -12.1, 0.78, 22, 'east'],
  [5.4, 2.4, 0.74, 15],
  [-9.2, 1.8, 0.63, 19],
  [-13.7, -19, 0.72, 18],
  [13.5, -18, 0.93, 21],
  [11.7, 8, 0.56, 17],
  [-3.6, 10.6, 0.93, 21],
  [0, -33.5, 1.09, 26, 'north'],
  [14, -27, 0.68, 16],
  [-15, -36, 0.86, 23],
  [38, -41, 1.05, 19],
  [-6, 74, 1.04, 21, 'peak'],
  [-41, 18, 0.72, 18],
  [-11, 68, 0.76, 22],
  [-13, 78, 0.65, 19],
  [-3, 81, 0.48, 16],
  [-1, 77, 0.61, 23],
  [-0.4, 68, 0.72, 20],
];

// The nest and both sides of the first jump are the source meshes.
// Retain their displaced bark height in the playable collision surface.
export const entrance = 2.21;
export function nestPath(x, z) {
  const u = -z;
  return u >= -0.14 && u < 2.86 && abs(x) < mix(0.97, 0.41, smooth(1.23, 1.88, u)) + 0.12;
}
export function nestFloor(z) {
  return 12.69 + 0.265 * smooth(1.35, 2.15, -z) + 0.11 * smooth(2.18, 2.6, -z);
}
function oakPath(id, vertices, dir, owner) {
  const pts = vertices.map(([x, y, z, r]) => ({ x, y, z, r }));
  const arm = limb(id, pts, owner, dir);
  arm.scan = true;
  return arm;
}
function branch(tree, i, angle, above, length, rise, radius, bend, tip, arch = 0.1) {
  const sx = sin(angle),
    sz = -cos(angle);
  const points = [];
  const count = length > 6 ? 8 : 5;
  for (let n = 0; n <= count; n++) {
    const t = n / count;
    const d = tree.r * 0.48 + t * (length - tree.r * 0.48);
    const s = sin(Math.PI * t) * bend;
    points.push({
      x: tree.x + sx * d - sz * s,
      z: tree.z + sz * d + sx * s,
      y: tree.base + above + rise * t + arch * sin(Math.PI * t * 2),
      r: mix(radius, tip, t ** 0.88),
    });
  }
  return limb(tree.id + '-' + i, points, tree.id, angle);
}
function limb(id, points, tree, angle) {
  const p = points[0],
    q = points.at(-1);
  return {
    id,
    tree,
    points,
    angle,
    x: (p.x + q.x) / 2,
    z: (p.z + q.z) / 2,
    reach: hypot(p.x - q.x, p.z - q.z) / 2 + p.r + 2,
  };
}
export function along(limb, t) {
  const pts = limb.points,
    f = clamp(t, 0, 0.9999999) * (pts.length - 1);
  const i = floor(f),
    a = pts[i],
    b = pts[i + 1];
  return {
    x: mix(a.x, b.x, f - i),
    z: mix(a.z, b.z, f - i),
    y: mix(a.y + a.r, b.y + b.r, f - i),
    r: mix(a.r, b.r, f - i),
  };
}
export function treeRadius(tree, y) {
  if (tree.style === 'home') return 2.11 - 0.014 * (y - 13.4) + 0.94 * Math.exp(-Math.max(0, y) * 1.5);
  const h = clamp((y - tree.base) / tree.h, 0, 1);
  return tree.r * (1 - 0.55 * h + 0.31 * Math.exp(-h * tree.h * 1.6));
}
function makeTree(x, z, r, h, id, style, variant) {
  const rand = random(variant);
  const pine =
    style === 'peak' ||
    hypot(x + 6, z - 74) < 17 ||
    (!style && hypot(x, z) > 96 && noise(x * 0.012, z * 0.012, 221) > 0.68);
  const tree = { x, z, r, h, base: terrain(x, z), id, style, variant, limbs: [], pine };
  const add = (...args) => tree.limbs.push(branch(tree, tree.limbs.length, ...args));
  if (style === 'home') {
    tree.limbs.push(oakPath('home-0', oakBranch, 0, id));
    add(1.37, 3.04, 6, 0.36, 0.56, 0.27, 0.25);
    add(-1.41, 4.14, 7.9, 0.86, 0.63, 0.36, 0.32);
    add(2.84, 6.3, 8.2, 0.12, 0.65, -0.79, 0.32);
  } else if (style === 'north') {
    tree.limbs.push(oakPath('north-0', [...landing].reverse(), Math.PI, id));
    add(-1.3, 4.1, 6.85, 0.89, 0.53, 0.27, 0.25);
    add(1.16, 7.5, 7.46, 1.07, 0.62, -0.54, 0.29);
  } else if (style === 'west') {
    add(Math.PI / 2 + 0.18, 10.48, 8.66, 0.51, 0.63, 0.5, 0.31);
    add(-0.7, 3.4, 6.1, -0.38, 0.47, -0.28, 0.21);
  } else if (style === 'east') {
    add(-Math.PI / 2 + 0.26, 10.43, 7.56, -0.06, 0.65, 0.14, 0.29);
    add(-0.55, 3.72, 6.5, 0.51, 0.55, -0.15, 0.2);
  } else if (style === 'peak') {
    add(0.3, 4, 7, 0.42, 0.68, -0.6, 0.23);
  }
  const low = style === 'home' ? 7.9 : style ? 5.8 : 1.55 + rand() * 2.2;
  const count = Math.max(3, Math.floor((h * 0.72 - low) / 1.8) + 1);
  let angle = rand() * TAU;
  for (let i = 0; i < count; i++) {
    angle += 2.4 + (rand() - 0.5) * 0.8;
    const base = low + i * 1.74,
      factor = 1 - (base / h) * 0.46;
    if (style === 'home' && Math.abs(wrap(angle)) < 0.96 && base < 17) angle += 1.38;
    if (style === 'north' && Math.abs(wrap(angle - Math.PI)) < 0.85 && base > 7 && base < 17) angle += 1.25;
    const rad = (0.22 + r * 0.33) * factor;
    add(
      angle,
      base,
      (4.4 + rand() * 3.4) * factor,
      0.32 + rand() * 1.7,
      rad,
      (rand() - 0.5) * 1.4,
      rad * 0.34,
      rand() * 0.16,
    );
  }
  tree.limbs.sort((a, b) => a.points[0].y - b.points[0].y);
  const highest = tree.limbs.at(-1);
  highest.crown = true;
  const fork = highest.points[0];
  tree.climbLimit = fork.y + fork.r + 0.33;
  return tree;
}

function log(id, x0, z0, x1, z1, r, sag) {
  const start = terrain(x0, z0) - r * 0.48,
    end = terrain(x1, z1) - r * 0.45;
  const points = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return {
      x: mix(x0, x1, t) + 0.12 * sin(t * Math.PI),
      z: mix(z0, z1, t),
      y: mix(start, end, t) + sag * sin(t * Math.PI),
      r: r * (1 - t * 0.27),
    };
  });
  return limb(id, points, null, Math.atan2(x1 - x0, z0 - z1));
}

function makeTile(ix, iz) {
  const prefix = ix + '_' + iz;
  const X = ix * TILE,
    Z = iz * TILE;
  const rand = random(seed(ix, iz, 11));
  const tile = {
    ix,
    iz,
    x: X,
    z: Z,
    seed: seed(ix, iz, 27),
    trees: [],
    limbs: [],
    nuts: [],
    rocks: [],
    caps: [],
    sites: [],
  };
  const owns = (x, z) => grid(x) === ix && grid(z) === iz;
  const addTree = (x, z, r, h, style = '', id = prefix + 't' + tile.trees.length) => {
    const tree = makeTree(x, z, r, h, id, style, seed(Math.round(x * 11), Math.round(z * 11), 54));
    tile.trees.push(tree);
    tile.limbs.push(...tree.limbs);
    return tree;
  };
  const nut = (p, rare = '', id = prefix + 'n' + tile.nuts.length) => {
    tile.nuts.push({ id, x: p.x, y: p.y + 0.22, z: p.z, rare, phase: rand() * TAU });
  };
  const groundNut = (x, z, key = '') => nut({ x, z, y: terrain(x, z) }, key);
  const stone = (x, z, r, h, standing = false) => {
    tile.rocks.push({ x, z, y: terrain(x, z) - 0.13 * r, r, h, standing, spin: rand() * TAU });
  };
  const mushroom = (x, z, size) => tile.caps.push({ x, z, y: terrain(x, z), size, spin: rand() * TAU });
  for (const [x, z, r, h, kind] of planted)
    if (owns(x, z)) {
      const tree = addTree(x, z, r, h, kind, kind || undefined);
      if (kind === 'home') {
        const first = tree.limbs.find((l) => l.id === 'home-0');
        for (const t of [0.207, 0.53, 0.82]) nut(along(first, t));
        for (const t of [0.51, 0.89])
          nut(
            along(
              tree.limbs.find((l) => l.id === 'home-2'),
              t,
            ),
          );
      } else if (kind === 'north') {
        for (const t of [0.25, 0.52, 0.73])
          nut(
            along(
              tree.limbs.find((l) => l.id === 'north-0'),
              t,
            ),
          );
      } else if (kind === 'east' || kind === 'west') {
        for (const t of [0.24, 0.49, 0.79]) nut(along(tree.limbs[0], t));
      } else if (kind === 'peak') nut(along(tree.limbs[0], 0.73), 'pines');
    }
  for (const site of places)
    if (owns(site.x, site.z)) {
      tile.sites.push(site);
      const { id, x, z } = site;
      if (id === 'stones') {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          stone(x + cos(a) * 5.5, z + sin(a) * 5.5, 1.1 + rand() * 0.65, 2.7 + rand() * 2.9, true);
        }
        groundNut(x, z, id);
      } else if (id === 'mushrooms') {
        for (let i = 0; i < 34; i++) {
          const a = (i / 34) * TAU,
            r = 3 + rand() * 4;
          mushroom(x + cos(a) * r, z + sin(a) * r, 0.78 + rand() * 1.65);
        }
        groundNut(x, z, id);
      } else if (id === 'ruin') {
        // The broken wall is a staircase of separate jumpable courses.
        for (let i = 0; i < 7; i++) {
          const a = (i * TAU) / 9;
          stone(x + cos(a) * 4.3, z + sin(a) * 4.3, 1.52, 1.01 + 0.786 * i, true);
          const block = tile.rocks.at(-1);
          block.course = i + 1;
          if (i === 6) nut({ x: block.x, z: block.z, y: block.y + block.h }, id);
        }
      } else if (id === 'flowers') groundNut(x, z, id);
    }
  // One jittered candidate per cell. Neighbouring chunks share a safe margin.
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x = X + (i - 1) * 8 + (rand() - 0.5) * 5.1,
        z = Z + (j - 1) * 8 + (rand() - 0.5) * 5.1;
      if ((abs(x) < 15 && z > -30 && z < 12) || riverDistance(x, z) < 0.7) continue;
      if (planted.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 18)) continue;
      if (places.some((p) => dist2(p, { x, z }) < p.radius ** 2 * 0.56)) continue;
      if (rand() < 0.13 + 0.28 * smooth(0.52, 0.9, noise(x * 0.032, z * 0.032, 92))) continue;
      const tree = addTree(x, z, 0.34 + rand() ** 1.5 * 0.69, 12 + rand() * 12);
      if (rand() < 0.86)
        nut(along(tree.limbs[Math.floor(rand() * Math.min(3, tree.limbs.length))], 0.3 + rand() * 0.53));
    }
  // Fallen trees are physical bridges. The water is also safe to swim in.
  const bi = Math.round((X - 3) / 43);
  const bx = 3 + 43 * bi,
    bz = river(bx) + STREAM_GAP * Math.round((Z - river(bx)) / STREAM_GAP);
  if (owns(bx, bz)) {
    const bridge = log(
      prefix + 'bridge',
      bx - 1,
      bz + riverWidth(bx) + 2.5,
      bx + 1,
      bz - riverWidth(bx) - 2.5,
      0.61,
      0.66,
    );
    tile.limbs.push(bridge);
    for (const t of [0.25, 0.5, 0.75])
      nut(along(bridge, t), t === 0.5 && bi === 0 && abs(bz) < 50 ? 'ford' : '');
  }
  if (rand() < 0.68 && hypot(X, Z) > 15 && riverDistance(X, Z) > 7) {
    const a = rand() * TAU;
    const fall = log(
      prefix + 'dead',
      X + cos(a) * 4,
      Z + sin(a) * 4,
      X - cos(a) * 4,
      Z - sin(a) * 4,
      0.35 + rand() * 0.27,
      0.33,
    );
    tile.limbs.push(fall);
    nut(along(fall, 0.48));
  }
  if (ix === 0 && iz === 0) {
    for (const [x, z] of [
      [-0.7, -9.6],
      [2, -7.2],
      [1.3, -4.8],
      [-1.1, -2.35],
      [-4, 1.55],
      [4.4, 1.4],
    ])
      groundNut(x, z);
    for (const [x, z, h] of [
      [1, -2, 0.78],
      [1.47, -2.3, 0.46],
      [-1.4, -3, 0.51],
      [-2.2, -2.7, 0.76],
      [2.75, -9, 0.82],
    ])
      mushroom(x, z, h);
  }
  const point = () => [X + (rand() - 0.5) * TILE, Z + (rand() - 0.5) * TILE];
  for (let n = 0; n < 11; n++) {
    const [x, z] = point();
    if (Math.abs(x) < 2 && z >= -15 && z < 3) continue;
    if (tile.trees.some((t) => dist2(t, { x, z }) < (t.r + 1) ** 2)) continue;
    if (places.some((p) => dist2(p, { x, z }) < 5)) continue;
    const d = riverDistance(x, z);
    if (n < 4) {
      if (d > 0) groundNut(x, z);
    } else if (n < 8 || Math.abs(d) < 1.9) {
      const r = 0.31 + rand() ** 2 * 1.26;
      stone(x, z, r, r * (0.65 + rand() * 0.6));
    } else if (d > 0.2) {
      mushroom(x, z, 0.37 + rand() * 0.55);
      mushroom(x + 0.25 + rand() * 0.27, z + rand() * 0.42, 0.2 + rand() * 0.25);
    }
  }
  return tile;
}

export class Forest {
  constructor() {
    this.tiles = new Map();
    this.home = this.tile(0, 0).trees.find((t) => t.style === 'home');
    this.start = { x: 0, z: -0.88, y: nestFloor(-0.88) };
  }
  tile(ix, iz) {
    const key = ix + ':' + iz;
    if (!this.tiles.has(key)) this.tiles.set(key, makeTile(ix, iz));
    return this.tiles.get(key);
  }
  around(x, z, range = 1) {
    const i = grid(x),
      j = grid(z),
      group = [];
    for (let dz = -range; dz <= range; dz++)
      for (let dx = -range; dx <= range; dx++) group.push(this.tile(i + dx, j + dz));
    return group;
  }
  local(x, z) {
    const i = grid(x),
      j = grid(z);
    if (this.last?.i === i && this.last?.j === j) return this.last;
    const group = this.around(x, z);
    const data = { i, j };
    for (const key of ['trees', 'limbs', 'nuts', 'rocks', 'caps']) data[key] = group.flatMap((t) => t[key]);
    this.last = data;
    for (const [key, t] of this.tiles) if (Math.max(abs(t.ix - i), abs(t.iz - j)) > 7) this.tiles.delete(key);
    return data;
  }
}
