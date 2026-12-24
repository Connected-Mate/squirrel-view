// The canopy keeps each leaf's original position and growth direction.
// Share its mesh per species across the streaming woodland.
import * as T from 'three';
import { unpackMesh } from './models.js';
import { color, instances, vec } from './art.js';
import { random, seed, terrain, riverDistance, TAU, TILE, autumn, smooth } from './world.js';

const names = ['oakA', 'oakB', 'oakC', 'under', 'under2', 'br1', 'br2'];
const palette = [0x829336, 0x506829, 0xb7af32, 0xda8e23, 0xa26b2b].map(color);

function sheets(data, key, skip) {
  const scale = data[key + 'scale'];
  const b = data[key + 'blades'],
    m = data[key + 'mid'];
  const count = Math.floor(m.length / (3 * skip));
  const position = new Float32Array(count * 12),
    normals = new Float32Array(count * 12);
  const tints = new Float32Array(count * 12),
    uv = new Float32Array(count * 8);
  const indices = new Uint16Array(count * 6);
  const centre = vec(),
    across = vec(),
    axis = vec(),
    n = vec(),
    p = vec(),
    tint = color(0);
  const size = (key.startsWith('br') ? 1.12 : 1.38) * Math.pow(skip, 0.389);
  for (let i = 0; i < count; i++) {
    const a = 3 * i,
      l = 8 * i;
    for (let k = 0; k < 3; k++) {
      centre.setComponent(k, scale[k] + (scale[3 + k] * m[a + k]) / 65535);
      axis.setComponent(k, (b[l + k] / 127.5 - 1) * scale[6] * size * 0.57);
      across.setComponent(k, (b[l + 3 + k] / 127.5 - 1) * scale[7] * size * 0.8);
    }
    const tone = b[l + 7] / 255;
    tint.copy(palette[b[l + 6]]).multiplyScalar((1.28 + tone * 1.35) * (0.87 + (0.26 * centre.y) / scale[8]));
    n.crossVectors(axis, across).normalize();
    for (let c = 0; c < 4; c++) {
      const s = c & 1,
        t = c >> 1;
      const j = 4 * i + c;
      p.copy(centre)
        .addScaledVector(axis, 2 * s - 1)
        .addScaledVector(across, 2 * t - 1);
      p.toArray(position, 3 * j);
      n.toArray(normals, 3 * j);
      p.set(tint.r, tint.g, tint.b)
        .multiplyScalar(0.69 + 0.55 * s + 0.08 * t)
        .toArray(tints, 3 * j);
      uv[2 * j] = s;
      uv[2 * j + 1] = t;
    }
    const v = 4 * i;
    indices.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], 6 * i);
  }
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.setAttribute('position', new T.BufferAttribute(position, 3));
  g.setAttribute('normal', new T.BufferAttribute(normals, 3));
  g.setAttribute('color', new T.BufferAttribute(tints, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

export function treeLibrary(data, small) {
  return names.map((key) => {
    const branches = unpackMesh(data, key);
    const close = sheets(data, key, small ? 2 : 1);
    const middle = sheets(data, key, small ? 6 : 5);
    return { branches, close, middle, height: data[key + 'scale'][8] };
  });
}

// Allow old oaks to grow well above their last playable fork. Leave
// openings between the tree crowns along the azimuth of the rising sun.
export function canopyHeight(tree) {
  const { h, x, z, base, variant, style, pine } = tree;
  if (pine || style === 'home') return h;
  const old = 1 - smooth(24, 78, Math.hypot(x, z + 13));
  const potential = h * (1.027 + random(variant + 1258)() * 0.414) + old * 6.86;
  const through = z - x / 0.7;
  const wedge = x < 0 && x > -40 && through > -17.7 && through < 1.78;
  return wedge ? Math.max(h, Math.min(potential, 11.23 - 0.887 * x - base)) : potential;
}

// Smaller boughs from the original home oak grow out of the side of
// the playable branch. Leave the centre clear for sight and movement.
export function lateralShoots(parent, art) {
  for (const [which, x, y, z, az, rise, roll] of [
    [5, 0.16, 12.92, -9.02, -1.05, -0.1, 0.88],
    [6, -0.48, 13.32, -12.05, 1, -0.05, 2.73],
  ]) {
    const detail = art.trees[which];
    const aim = vec(-Math.sin(az) * Math.cos(rise), Math.sin(rise), -Math.cos(az) * Math.cos(rise));
    const q = new T.Quaternion().setFromUnitVectors(vec(0, 1, 0), aim);
    q.multiply(new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), roll));
    for (const [g, m] of [
      [detail.branches, art.twigBark],
      [detail.close, art.leaflets],
    ]) {
      const o = new T.Mesh(g, m);
      o.scale.setScalar(1.99);
      o.quaternion.copy(q);
      o.position.set(x, y, z);
      o.receiveShadow = o.castShadow = true;
      parent.add(o);
    }
  }
}

function foliageTint(x, z, rng) {
  const tone = autumn(x, z) * (0.53 + 0.45 * rng());
  return color(0xf4ffec)
    .lerp(color(0xff9827), tone)
    .offsetHSL(0, 0.01, (rng() - 0.55) * 0.17)
    .multiplyScalar(0.81 + rng() * 0.49);
}

function hazels(tile, groups, quality) {
  const rng = random(seed(tile.ix, tile.iz, 7469));
  for (let i = 0; i < (quality ? 5 : 10); i++) {
    const x = tile.x + (rng() - 0.5) * TILE,
      z = tile.z + (rng() - 0.5) * TILE;
    if (riverDistance(x, z) < 0.69 || (Math.abs(x) < 3.15 && z > -34 && z < 4)) continue;
    if (tile.trees.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + 1.13)) continue;
    if (tile.sites.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius * 0.8)) continue;
    const k = 3 + Number(rng() < 0.45);
    const width = 0.86 + rng() * 0.72,
      height = 0.84 + rng() * 0.76 + (i % 3 === 0 ? 0.73 : 0);
    groups[k].push({
      x,
      y: terrain(x, z) - 0.057,
      z,
      w: width,
      d: width,
      h: height,
      ay: TAU * rng(),
      tint: foliageTint(x, z, rng),
    });
  }
}

// The tree trunks and primary limbs are still those of the simulation.
// Fine upper forks and intermediate shoots are also real shadow casters.
export function growTrees(tile, quality, art, parent) {
  if (quality === 2) return;
  const groups = names.map(() => []);
  for (const tree of tile.trees) {
    if (tree.pine) continue;
    const rng = random(tree.variant + 7283);
    const id = Math.floor(rng() * 3);
    const { x, z, base } = tree;
    const h = canopyHeight(tree);
    const height = h / art.trees[id].height;
    const width = Math.min(1.91, 1.04 + height * (0.16 + rng() * 0.29));
    const stretch = tree.style === 'home' ? 0.7 : 1;
    groups[id].push({
      x,
      y: base + h * (1 - stretch),
      z,
      ay: TAU * rng(),
      w: width,
      d: width,
      h: height * stretch,
      tint: foliageTint(x, z, rng),
    });
  }
  hazels(tile, groups, quality);
  for (let i = 0; i < groups.length; i++) {
    const list = groups[i];
    if (!list.length) continue;
    const tree = art.trees[i];
    instances(parent, tree.branches, art.twigBark, list, true);
    instances(parent, quality ? tree.middle : tree.close, art.leaflets, list, true);
  }
}
