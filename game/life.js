import * as T from 'three';
import { unpackMesh } from './models.js';
import { createMesh, vec, color } from './art.js';
import { TAU, random, WATER, terrain, clamp, mix, smooth, places } from './world.js';

const { sin, cos, hypot, max, exp, PI } = Math;

function plumage(data, key) {
  const g = unpackMesh(data, key);
  const c = g.attributes.weight;
  const tone = color(0xb09572),
    shade = color(0x331f14);
  const rgb = [];
  for (let i = 0; i < c.count; i++) {
    const col = shade.clone().lerp(tone, c.getX(i));
    rgb.push(col.r, col.g, col.b);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  return g;
}

class Goshawk {
  constructor(scene, art, data) {
    this.root = new T.Group();
    scene.add(this.root);
    this.root.scale.setScalar(5.5);
    this.wings = [];
    this.center = vec();
    const shoulder = vec(-0.034, 0.012, -0.045),
      wrist = vec(-0.262, 0.016, -0.092);
    const arm = plumage(data, 'wing').translate(-shoulder.x, -shoulder.y, -shoulder.z);
    const tip = plumage(data, 'feathers').translate(-wrist.x, -wrist.y, -wrist.z);
    createMesh(this.root, plumage(data, 'hawk'), art.sprouts, false);
    for (const s of [-1, 1]) {
      const flank = new T.Group();
      this.root.add(flank);
      flank.scale.x = s;
      const elbow = createMesh(flank, arm, art.sprouts, false);
      elbow.position.copy(shoulder);
      const hand = createMesh(elbow, tip, art.sprouts, false);
      hand.position.subVectors(wrist, shoulder);
      this.wings.push({ elbow, hand });
    }
  }
  update(p, time, dt) {
    const t = time * 0.236;
    // Open glides alternate with short flapping runs. The centre of the
    // orbit follows the part of the valley that has streamed into view.
    const delta = 1 - exp(-dt * 0.26);
    this.center.x = mix(this.center.x, p.x, delta);
    this.center.z = mix(this.center.z, p.z, delta);
    const a = 26 * sin(t) - 10,
      b = -15 - 19 * cos(t * 1.07);
    const x = this.center.x + a,
      z = this.center.z + b;
    const y = 32.4 + 3.1 * sin(t * 1.57) + max(0, terrain(x, z)) * 0.38;
    this.root.position.set(x, y, z);
    this.root.rotation.set(
      0.095 * cos(t),
      Math.atan2(-26 * cos(t), -20.33 * sin(t * 1.07)),
      0.19 * sin(t * 1.2) - 0.16,
      'YXZ',
    );
    const flap = smooth(0.41, 0.84, sin(time * 1.38));
    const beat = 2 * PI * time * 3.13;
    for (const { elbow, hand } of this.wings) {
      elbow.rotation.z = -0.109 - 0.43 * flap * sin(beat) - 0.012 * sin(time * 6);
      hand.rotation.z = 0.041 - 0.36 * flap * sin(beat - 1.23);
      hand.rotation.y = 0.23 * flap * max(0, cos(beat));
    }
  }
}

function butterflyWing() {
  const shape = new T.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.29, 0.26, 0.44, 0.68, 0.94, 0.75);
  shape.bezierCurveTo(1.16, 0.71, 0.95, 0.18, 0.61, -0.031);
  shape.bezierCurveTo(0.88, -0.14, 0.86, -0.57, 0.51, -0.59);
  shape.bezierCurveTo(0.23, -0.52, 0.105, -0.18, 0, 0);
  const g = new T.ShapeGeometry(shape, 6);
  g.rotateX(-PI * 0.5);
  const pos = g.attributes.position,
    cols = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const v = smooth(0.02, 0.23, x) * (1 - smooth(0.68, 1, x));
    const dot = hypot(x - 0.81, z + 0.42);
    const lum = dot < 0.062 ? 2.36 : (0.12 + 0.92 * v) * (1 - 0.16 * sin(17 * Math.atan2(x, z)));
    cols.push(lum, lum, lum);
    pos.setY(i, 0.14 * x ** 2);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
  return g;
}

class Butterflies {
  constructor(scene, art, small) {
    const group = (this.group = new T.InstancedMesh(butterflyWing(), art.sprouts, 96));
    group.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.frustumCulled = false;
    this.mover = new T.Object3D();
    this.swarm = [];
    const rng = random(827);
    const tones = [0xffd75a, 0xff9633, 0x68bbff, 0xffffec].map(color);
    const flower = places.find((s) => s.id === 'flowers');
    for (let i = 0; i < (small ? 22 : 43); i++) {
      const meadow = i < 20;
      const x = meadow ? flower.x + (rng() - 0.5) * 18 : (rng() - 0.5) * 32;
      const z = meadow ? flower.z + (rng() - 0.5) * 16 : (rng() - 0.5) * 32;
      this.swarm.push({
        x,
        z,
        meadow,
        speed: rng() * 0.67 + 0.67,
        az: rng() * TAU,
        size: 0.056 + rng() * 0.088,
        col: tones[Math.floor(rng() * 4)],
      });
    }
    scene.add(group);
  }
  update(p, time) {
    const m = this.mover,
      g = this.group;
    g.count = 0;
    for (const v of this.swarm) {
      const a = time * v.speed + v.az;
      let x = v.x + sin(a) * 0.69 + 0.38 * cos(a * 1.69);
      let z = v.z + cos(a * 0.77) * 0.59 + 0.23 * sin(a * 2.7);
      if (!v.meadow) {
        x += Math.round((p.x - x) / 32) * 32;
        z += Math.round((p.z - z) / 32) * 32;
      }
      const d = hypot(p.x - x, p.z - z);
      if (d > 15) continue;
      const y =
        max(WATER, terrain(x, z)) +
        0.68 +
        0.29 * sin(a * 2.01) +
        0.22 * cos(a * 1.58) +
        0.78 * smooth(2, 0, d);
      if (Math.abs(y - p.y) > 7) continue;
      const scale = v.size * smooth(15, 9, d);
      m.position.set(x, y, z);
      for (const sign of [-1, 1]) {
        m.scale.set(sign * scale, scale, scale);
        m.rotation.set(
          0.14 + 0.24 * cos(a * 1.33),
          a + 0.47 * cos(a * 2),
          sign * (0.31 + 0.93 * sin(time * 37 + v.az)),
          'YXZ',
        );
        m.updateMatrix();
        g.setMatrixAt(g.count, m.matrix);
        g.setColorAt(g.count++, v.col);
      }
    }
    g.instanceMatrix.needsUpdate = true;
    if (g.instanceColor) g.instanceColor.needsUpdate = true;
  }
}

export class Wildlife {
  constructor(scene, art, data, small) {
    this.hawk = new Goshawk(scene, art, data);
    this.butterflies = new Butterflies(scene, art, small);
    this.leaves = new T.InstancedMesh(unpackMesh(data, 'fallen2'), art.leafSkin, small ? 29 : 76);
    this.leaves.frustumCulled = false;
    const rng = random(7391);
    this.positions = Array.from({ length: this.leaves.count }, () => [
      rng() * 36,
      rng() * 23,
      rng() * 36,
      TAU * rng(),
      0.09 + rng() * 0.25,
    ]);
    this.leaf = new T.Object3D();
    scene.add(this.leaves);
  }
  update(p, time, dt) {
    this.hawk.update(p, time, dt);
    this.butterflies.update(p, time);
    const m = this.leaf;
    this.leaves.count = 0;
    for (const [a, b, c, phase, s] of this.positions) {
      const w = time * 0.86 + phase;
      const px = a + 0.91 * sin(w) + time * 0.58,
        py = b - time * (0.76 + s),
        pz = c + 0.74 * cos(w * 1.77) + 0.25 * time;
      const x = px + 36 * Math.round((p.x - px) / 36);
      const z = pz + 36 * Math.round((p.z - pz) / 36);
      const y = py + 23 * Math.round((p.y - py) / 23) + 0.17 * cos(3 * w);
      if (y < max(terrain(x, z), WATER) || x * x + z * z < 7 || hypot(p.x - x, p.z - z) > 17.9) continue;
      m.position.set(x, y, z);
      m.scale.setScalar(
        s * smooth(17.9, 12, hypot(p.x - x, p.z - z)) * smooth(0.5, 1.3, hypot(p.x - x, p.y - y, p.z - z)),
      );
      m.rotation.set(w * 2.2, sin(w * 1.25) + phase, w * 1.36);
      m.updateMatrix();
      this.leaves.setMatrixAt(this.leaves.count++, m.matrix);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
  }
}
