// Petals, stems and florets share one instanced mesh per species.
// The cupped corolla has real curvature so backlighting follows its folds.
import { Batch, color, instances } from './art.js';
import { TAU, random } from './world.js';

const { sin, cos, sqrt } = Math;
const colours = [0xfff9df, 0x9665e6, 0xffbb17, 0xe05a2d, 0x8c4eb5];
const grass = color(0x7d9d3e),
  pollen = color(0xf4a510),
  tip = color(0xffdd59);

function bloom(type, fine) {
  const flower = new Batch();
  const petal = color(colours[type]);
  const rng = random(11519 + type);
  const count = [14, 7, 10, 7, 8][type],
    turn = rng() * TAU;
  const core = type === 0 ? 0.246 : 0.184;
  const lean = (rng() - 0.5) * 0.136;
  const sections = fine ? 5 : 3;
  for (let k = 0; k <= sections; k++) {
    const t = k / sections,
      r = 0.056 - 0.028 * t;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const j = flower.vertex(
        r * cos(a) + 0.21 * sin(t * Math.PI),
        t,
        r * sin(a),
        cos(a),
        0.21,
        sin(a),
        0,
        t,
        grass,
        0.34 + 0.53 * t,
      );
      if (!k) continue;
      const q = j + (i === 4 ? -4 : 1);
      flower.quad(j - 5, j, q, q - 5);
    }
  }
  for (let i = 0; i < count; i++) {
    const a = turn + ((i + (rng() - 0.5) * 0.19) * TAU) / count;
    const dx = cos(a),
      dz = sin(a);
    const length = 0.88 + rng() * 0.16,
      bend = (rng() - 0.38) * 0.17;
    const broad = (type === 0 ? 0.184 : 0.317) * (0.82 + rng() * 0.29);
    const roll = (rng() - 0.5) * 0.36;
    const across = fine ? 2 : 1,
      span = across + 1;
    const tint = petal.clone().multiplyScalar(0.77 + rng() * 0.31);
    for (let j = 0; j <= sections; j++) {
      const t = j / sections;
      const reach = 0.68 * core + t * (length - 0.68 * core);
      const width = broad * (0.16 + 0.84 * Math.pow(sin(Math.PI * t ** 1.36), 0.47));
      for (let k = 0; k <= across; k++) {
        const s = (k * 2) / across - 1;
        const x = reach * dx - dz * width * s,
          z = reach * dz + dx * width * s;
        const lift = 0.081 * sin(Math.PI * t) + (bend - 0.021) * t * t;
        const curl = (0.035 * s * s + roll * width * s) * sin(Math.PI * t);
        const ny = 0.92,
          nx = -lean * 3.4 - 0.14 * dx * cos(Math.PI * t) + 0.47 * s * dz;
        const nz = -0.14 * dz * cos(Math.PI * t) - 0.47 * s * dx;
        const l = flower.vertex(
          x,
          1 + lean * x + lift + curl,
          z,
          nx,
          ny,
          nz,
          0.5 + 0.5 * s,
          1,
          tint,
          (0.32 + 1.01 * sqrt(t)) * (0.92 + 0.08 * s * s),
        );
        if (j && k) flower.quad(l - span - 1, l - 1, l, l - span);
      }
    }
  }
  // Sunflower spiral across the raised pollen disc.
  const peak = flower.vertex(0, 1.083, 0, -lean, 1, 0, 0.5, 1, pollen, 0.94);
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12,
      x = core * cos(a),
      z = core * sin(a);
    const j = flower.vertex(x, 1.004 + lean * x, z, 0.65 * cos(a), 0.73, 0.65 * sin(a), 0, 1, pollen, 0.5);
    flower.index.push(peak, peak + 1 + ((i + 1) % 12), j);
  }
  if (fine) {
    for (let i = 0; i < 44; i++) {
      const t = sqrt((i + 0.5) / 44),
        a = i * 2.39996323;
      const x = core * t * cos(a),
        z = core * t * sin(a);
      const y = 1.077 - 0.074 * t + lean * x;
      const r = 0.024 + rng() * 0.017;
      const c = rng() < 0.54 ? tip : pollen;
      const j = flower.vertex(
        x,
        y + 0.019 + rng() * 0.019,
        z,
        0.23 * cos(a),
        1,
        0.23 * sin(a),
        0,
        1,
        c,
        1.27,
      );
      for (let m = 0; m < 3; m++) {
        const b = a + (m * TAU) / 3;
        flower.vertex(x + r * cos(b), y - 0.003, z + r * sin(b), cos(b), 0.3, sin(b), 0, 1, c, 0.58);
      }
      flower.index.push(j, j + 2, j + 1, j, j + 3, j + 2, j, j + 1, j + 3);
    }
  }
  return flower.geometry();
}

export class Wildflowers {
  constructor(material, near) {
    this.material = material;
    this.near = near;
    this.beds = colours.map(() => []);
  }
  add(x, y, z, rng, type) {
    const height = 0.187 + 0.357 * rng(),
      size = 0.054 + 0.061 * rng(),
      turn = TAU * rng();
    this.beds[type].push({
      x,
      y,
      z,
      ay: turn,
      ax: 0.094,
      az: -0.119,
      w: size,
      h: height,
      d: size,
      tint: color(0xffffff).multiplyScalar(0.73 + 0.32 * sin(turn) ** 2),
    });
  }
  build(parent) {
    const shapes = (this.material.userData.flowers ??= new Map());
    for (let i = 0; i < this.beds.length; i++) {
      const list = this.beds[i];
      if (!list.length) continue;
      const key = i + 5 * Number(this.near);
      if (!shapes.has(key)) shapes.set(key, bloom(i, this.near));
      instances(parent, shapes.get(key), this.material, list, this.near);
    }
  }
}
