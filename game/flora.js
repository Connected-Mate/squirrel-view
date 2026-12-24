import * as T from 'three';
import { unpackMesh } from './models.js';
import { color } from './art.js';
import {
  WATER,
  TILE,
  grid,
  random,
  seed,
  smooth,
  clamp,
  noise,
  terrain,
  riverDistance,
  TAU,
  along,
  mix,
} from './world.js';

const { sin, cos, hypot, floor } = Math;
const step = TILE / 32;

// Match the triangles that the renderer actually draws on steep banks.
// The simulation has a continuous, smoother height function.
export function soilY(x, z) {
  const x0 = floor(x / step) * step,
    z0 = floor(z / step) * step;
  const a = (x - x0) / step,
    b = (z - z0) / step;
  const p = terrain(x0 + step, z0),
    q = terrain(x0, z0 + step);
  if (a + b <= 1) return a * p + b * q + (1 - a - b) * terrain(x0, z0);
  return (1 - b) * p + (1 - a) * q + (a + b - 1) * terrain(x0 + step, z0 + step);
}

function paint(g, c, lo, hi) {
  const shade = g.attributes.weight;
  const data = [];
  c = color(c);
  for (let i = 0; i < shade.count; i++) {
    const k = mix(lo, hi, clamp(shade.getX(i), 0, 1));
    data.push(c.r * k, c.g * k, c.b * k);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(data, 3));
  return g;
}

// Instance pools are re-used between steps. No image tiles, scene swaps or
// network loads are involved when crossing a sector.
class Pool {
  constructor(scene, geometry, mat, maxCount, cast = false) {
    this.object = new T.InstancedMesh(geometry, mat, maxCount);
    this.object.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.object.receiveShadow = true;
    this.object.castShadow = cast;
    this.object.count = 0;
    this.object.frustumCulled = false;
    this.mover = new T.Object3D();
    scene.add(this.object);
  }
  put(x, y, z, scale, turn = 0, pitch = 0, tilt = 0, tone = 1) {
    const o = this.object;
    if (o.count >= o.instanceMatrix.count) return;
    const node = this.mover;
    node.position.set(x, y, z);
    node.scale.setScalar(scale);
    node.rotation.set(pitch, turn, tilt, 'YXZ');
    node.updateMatrix();
    o.setMatrixAt(o.count, node.matrix);
    o.setColorAt(o.count++, new T.Color(tone, tone, tone));
  }
  flush() {
    this.object.instanceMatrix.needsUpdate = true;
    if (this.object.instanceColor) this.object.instanceColor.needsUpdate = true;
    this.object.visible = this.object.count > 0;
  }
}

export class GroundCover {
  constructor(scene, art, data, small) {
    this.small = small;
    this.groups = [];
    const pool = (...params) => {
      const group = new Pool(scene, ...params, true);
      this.groups.push(group);
      return group;
    };
    const geometry = (key) => unpackMesh(data, key);
    this.fallen = Array.from({ length: 8 }, (_, i) => pool(geometry('fallen' + i), art.leafSkin, 520));
    this.trefoil = Array.from({ length: 3 }, (_, i) =>
      pool(paint(geometry('sorrel' + i), 0x6da829, 0.23, 1.55), art.sprouts, 140),
    );
    this.crumbs = pool(art.rock, art.hull, 430);
    this.stick = pool(paint(geometry('twig'), 0x815e3e, 0.65, 1.12), art.hull, 90);
    this.moss = pool(paint(geometry('moss'), 0x819d39, 0.28, 1.89), art.sprouts, 96);
    this.fronds = [
      art.fern,
      ...[0, 1].map((i) => paint(geometry('fern' + i), i ? 0x76ad25 : 0x83b933, 0.51, 1.37)),
    ].map((g) => pool(g, art.sprouts, 42));
    this.chips = Array.from({ length: 6 }, (_, i) => pool(geometry('chips' + i), art.leafSkin, 580));
    const grit = new T.IcosahedronGeometry(1, 0);
    const pos = grit.attributes.position,
      tints = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const n = 1 + 0.22 * sin(x * 11 - y * 3 + z * 6);
      pos.setXYZ(i, x * n, y * 0.73 * n, z * 0.76 * n);
      const k = 0.74 + 0.25 * y + 0.34 * cos(x * 36 - z * 11);
      tints.push(0.15 * k, 0.092 * k, 0.052 * k);
    }
    grit.computeVertexNormals();
    grit.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
    this.grit = pool(grit, art.hull, 1650);
    this.sprays = Array.from({ length: 6 }, (_, i) => ({
      twigs: new Pool(scene, paint(geometry('sprig' + i), 0x7b6235, 0.81, 1.35), art.hull, 28, true),
      leaves: new Pool(scene, geometry('blades' + i), art.leafSkin, 28, true),
    }));
    this.underfoot = null;
  }

  // Dry oak fragments, soil grains and stone chips belong to the ground
  // cell. Match the rendered slope so small leaves rest on steep banks.
  humus(ix, iz, p, radius) {
    const rng = random(seed(ix, iz, 91051));
    const n = this.small ? 138 : 175;
    for (let i = 0; i < n; i++) {
      const x = ix * 2 + 2 * rng(),
        z = iz * 2 + 2 * rng();
      const grit = i % 3 === 1;
      const spin = rng() * TAU,
        tip = rng() - 0.5,
        roll = rng() - 0.5;
      const tint = 0.41 + rng() * 1.14,
        size = rng(),
        entry = Math.floor(rng() * 6);
      const r = hypot(x - p.x, z - p.z);
      const fade = smooth(radius * 2 + 0.96, radius * 1.41, r);
      if (fade < 0.06 || riverDistance(x, z) < 0.094) continue;
      const y = soilY(x, z);
      if (grit) {
        this.grit.put(x, y + 0.002, z, (0.009 + 0.033 * size * size) * fade, spin, tip, roll, tint);
      } else {
        const sx = (soilY(x + 0.057, z) - y) / 0.057;
        const sz = (soilY(x, z + 0.057) - y) / 0.057;
        const a = Math.atan(sx * cos(spin) - sz * sin(spin));
        const b = -Math.atan(sz * cos(spin) + sx * sin(spin));
        const w = 0.08 + 0.215 * size;
        this.chips[entry].put(
          x,
          y + 0.018 + 0.023 * (roll + 0.5),
          z,
          w * fade,
          spin,
          b + tip * 0.6,
          a + 0.32 * roll,
          tint * 1.31,
        );
      }
    }
  }

  scatter(p) {
    for (const g of this.groups) g.object.count = 0;
    const ix = floor(p.x / 2),
      iz = floor(p.z / 2);
    const radius = this.small ? 1 : 2;
    for (let i = ix - radius; i <= ix + radius; i++)
      for (let j = iz - radius; j <= iz + radius; j++) {
        this.humus(i, j, p, radius);
        const rng = random(seed(i, j, 789));
        const x0 = i * 2,
          z0 = j * 2;
        const richness = noise(x0 * 0.16, z0 * 0.16, 156);
        const n = floor(43 + 86 * richness);
        for (let k = 0; k < n; k++) {
          const x = x0 + rng() * 2,
            z = z0 + rng() * 2;
          const y = soilY(x, z);
          const turn = rng() * TAU;
          const d = hypot(x - p.x, z - p.z);
          const f = smooth((radius + 0.69) * 2, radius * 1.65, d);
          const damp = riverDistance(x, z);
          const type = floor(rng() * 8);
          const light = 0.63 + rng() * 0.91;
          const size = 0.194 + rng() * 0.39;
          const perturb = rng() - 0.5;
          if (f === 0 || y < WATER - 0.04 || Math.abs(y - p.y) > 7) continue;
          const slopeX = (soilY(x + 0.06, z) - y) / 0.06;
          const slopeZ = (soilY(x, z + 0.06) - y) / 0.06;
          const tilt = Math.atan(slopeX * cos(turn) - slopeZ * sin(turn));
          const pitch = -Math.atan(slopeZ * cos(turn) + slopeX * sin(turn));
          const high = y + 0.056 + 0.084 * perturb;
          if (k % 11 === 5) {
            this.crumbs.put(x, y, z, (0.017 + 0.061 * light) * f, turn, pitch, tilt, 0.47 + light * 0.23);
          } else if (k % 48 === 9) {
            this.stick.put(x, high - 0.018, z, (1.9 + light) * f, turn, pitch, tilt, 0.5 + light * 0.4);
          } else if (k % 28 === 7 && damp > 0.1) {
            this.moss.put(x, y, z, (5.6 + light * 4.7) * f, turn, pitch, tilt, light);
          } else if (k % 19 === 1 && damp > 0.19) {
            for (let l = 0; l < 3; l++)
              this.trefoil[l].put(
                x,
                y - 0.023,
                z,
                (3.88 + light + perturb * 1.68) * f,
                turn + l * 2,
                pitch,
                tilt,
                light,
              );
          } else if (k === 6 && richness > 0.36 && damp > 0.79 && type < 4) {
            for (let l = 0; l < 7; l++)
              this.fronds[l % 3].put(
                x,
                y - 0.086,
                z,
                (1.09 + 0.53 * perturb + 0.095 * sin(l * 1.41)) * f,
                turn + l * 0.899,
                0.23 * sin(l),
                tilt * 0.3,
                light,
              );
          } else if (damp > 0.12) {
            const leaf = this.fallen[type <= 1 && k % 3 !== 0 ? 4 + (k % 4) : type];
            leaf.put(x, high, z, size * f, turn, pitch + perturb * 0.57, tilt + perturb * 0.52, light * 1.36);
          }
        }
      }
    for (const group of this.groups) group.flush();
  }

  branches(p) {
    for (const s of this.sprays) {
      s.twigs.object.count = 0;
      s.leaves.object.count = 0;
    }
    const issue = (x, y, z, scale, turn, angle, rng) => {
      const s = this.sprays[floor(rng() * this.sprays.length)];
      s.twigs.put(x, y, z, scale, turn, 0, angle);
      s.leaves.put(x, y, z, scale, turn, 0, angle, 1.14 + rng() * 0.87);
    };
    for (const branch of p.local.limbs) {
      const rng = random(seed(Math.round(branch.x * 100), Math.round(branch.z * 100), 8275));
      if (!branch.tree) continue;
      if (branch.scan) {
        for (let i = 0; i < 23; i++) {
          const a = along(branch, 0.145 + (0.8 * (i + 0.33)) / 23);
          const s = i % 2 === 0 ? 1 : -1;
          const x = a.x + s * a.r * 0.5;
          const scale = 2.26 + rng() * 2.43;
          const turn = (s > 0 ? 0 : Math.PI) + (rng() - 0.5) * 1.45;
          const angle = -0.094 + 0.58 * rng();
          if (hypot(a.x - p.x, a.z - p.z, a.y - p.y) > 19) {
            rng();
            rng();
            continue;
          }
          issue(x, a.y - a.r * 0.81, a.z, scale, turn, angle, rng);
        }
      } else {
        const a = along(branch, 0.947);
        if (hypot(a.x - p.x, a.z - p.z, a.y - p.y) > 12) continue;
        issue(
          a.x,
          a.y - a.r * 0.85,
          a.z,
          3.8 + rng() * 2.2,
          Math.PI / 2 - branch.angle + (rng() - 0.5),
          0.2 + rng() * 0.57,
          rng,
        );
      }
    }
    for (const s of this.sprays) {
      s.twigs.flush();
      s.leaves.flush();
    }
  }
  update(p) {
    const near = Math.abs(p.y - terrain(p.x, p.z)) < 5.4;
    const cell = near ? floor(p.x / 2) + ':' + floor(p.z / 2) : null;
    if (cell !== this.underfoot) {
      this.underfoot = cell;
      if (near) this.scatter(p);
      else for (const pool of this.groups) pool.object.visible = false;
    }
    const key = [grid(p.x), grid(p.z), Math.round(p.x / 6), Math.round(p.y / 6), Math.round(p.z / 6)].join(
      ':',
    );
    if (this.branchKey !== key) {
      this.branchKey = key;
      this.branches(p);
    }
  }
}
