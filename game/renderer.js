import * as T from 'three';
import { vec, color, makeArt } from './art.js';
import { Woods, Harvest } from './woods.js';
import { SquirrelModel } from './squirrel.js';
import { clamp, mix, random, TAU } from './world.js';
import { pack, buildOak } from './models.js';
import { GroundCover } from './flora.js';
import { Wildlife } from './life.js';
import { Stream } from './river.js';
import { Optics } from './optics.js';

const { sin, cos, exp, max, min, hypot } = Math;
// The same azimuth (35°) and elevation (27°) as src/stage.py.
const sunDir = vec(-0.511, 0.454, -0.73).normalize();

function skyDome(scene, clock) {
  const sky = new T.Mesh(
    new T.SphereGeometry(195, 40, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { uSun: { value: sunDir }, uClock: clock },
      vertexShader: [
        'varying vec3 ray;',
        'void main(){ray=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSun; uniform float uClock; varying vec3 ray;',
        'void main(){',
        'vec3 v=normalize(ray);float up=clamp(v.y,0.,1.);',
        'vec3 horizon=vec3(.99,1.,.89),blue=vec3(.15,.43,.75);',
        'vec3 c=mix(horizon,blue,pow(up,.54));',
        'float d=max(0.,dot(v,uSun));',
        'c+=vec3(1.,.77,.4)*(.55*pow(d,6.)+1.5*pow(d,54.)+6.*pow(d,380.)+18.*pow(d,6000.));',
        'gl_FragColor=vec4(c,1.);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}',
      ].join('\n'),
    }),
  );
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

class Motes {
  constructor(scene, art, small) {
    const rng = random(7977);
    this.seeds = Array.from({ length: small ? 130 : 380 }, () => [
      rng() * 32,
      rng() * 17,
      rng() * 32,
      rng() * TAU,
    ]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.seeds.length * 3), 3));
    const mat = new T.PointsMaterial({
      map: art.soft,
      size: 0.071,
      transparent: true,
      opacity: 0.77,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: 0xffe6a1,
    });
    this.object = new T.Points(g, mat);
    this.object.frustumCulled = false;
    scene.add(this.object);
  }
  update(time, player) {
    const attr = this.object.geometry.attributes.position;
    for (let i = 0; i < this.seeds.length; i++) {
      const [x, y, z, a] = this.seeds[i];
      attr.setXYZ(
        i,
        x + 32 * Math.round((player.x - x) / 32) - sin(a + time * 0.77) * 0.42,
        y + 17 * Math.round((player.y - y) / 17) + 0.46 * cos(a + time * 0.47),
        z + 32 * Math.round((player.z - z) / 32) + 0.41 * sin(time * 0.45 + a),
      );
    }
    attr.needsUpdate = true;
  }
}

export class ForestRenderer {
  constructor(canvas, forest, small) {
    this.canvas = canvas;
    this.forest = forest;
    this.small = small;
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.gl.outputColorSpace = T.SRGBColorSpace;
    this.gl.toneMapping = T.AgXToneMapping;
    this.gl.toneMappingExposure = 1.08;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.shadowMap.needsUpdate = true;
    this.scene = new T.Scene();
    this.scene.background = color(0xc7d7e5);
    this.scene.fog = new T.FogExp2(0xa6b8bf, small ? 0.026 : 0.0148);
    this.camera = new T.PerspectiveCamera(69, 1, 0.012, 260);
    this.scene.add(this.camera);
    this.clock = { value: 0 };
    this.light = new T.DirectionalLight(0xffead1, 8.35);
    this.light.castShadow = true;
    this.light.shadow.mapSize.setScalar(small ? 1536 : 3072);
    const radius = small ? 12 : 18;
    Object.assign(this.light.shadow.camera, {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      near: 1,
      far: 132,
    });
    this.light.shadow.camera.updateProjectionMatrix();
    this.light.shadow.bias = -0.00008;
    this.light.shadow.normalBias = 0.012;
    this.light.shadow.radius = 1.36;
    this.light.shadow.intensity = 0.96;
    this.scene.add(this.light, this.light.target);
    this.hemi = new T.HemisphereLight(0xe4f0ff, 0xb29478, 0.85);
    this.scene.add(this.hemi);
    this.sky = skyDome(this.scene, this.clock);
    this.water = new Stream(this.scene, small, sunDir);
    this.camera.layers.enable(1);
    this.lens = 1;
    this.optics = new Optics(this.gl, sunDir, this.small);
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.economy = false;
    this.reflect = true;
    this.extraSamples = false;
    this.eyeY = 0;
    this.eyeInside = 0;
    this.lastShadow = vec(1000, 0, 0);
    this.pixelBudget = small ? 1000000 : 2500000;
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const native = this.extraSamples ? max(1.48, devicePixelRatio) : devicePixelRatio;
    this.gl.setPixelRatio(min(native, Math.sqrt(this.pixelBudget / (w * h)), 2));
    this.gl.setSize(w, h, false);
    this.optics.resize();
  }

  async load(p, onProgress) {
    const [art, paws, oak, flora] = await Promise.all([
      makeArt(this.gl, this.clock),
      pack('paws'),
      pack('oak'),
      pack('flora'),
    ]);
    this.art = art;
    this.life = new Wildlife(this.scene, art, flora, this.small);
    this.cover = new GroundCover(this.scene, art, flora, this.small);
    this.oak = buildOak(art, oak, this.small);
    this.scene.add(this.oak);
    this.woods = new Woods(this.scene, this.forest, art, this.small);
    this.motes = new Motes(this.scene, art, this.small);
    this.harvest = new Harvest(this.scene, art);
    this.model = new SquirrelModel(this.scene, art, paws, this.small);
    this.woods.refresh(p.x, p.z);
    const n = this.woods.queue.length;
    while (this.woods.queue.length) {
      const start = performance.now();
      do this.woods.addNext();
      while (this.woods.queue.length && performance.now() - start < 13);
      onProgress(1 - this.woods.queue.length / n);
      await new Promise(requestAnimationFrame);
    }
    this.ready = true;
    this.draw(p, 0, 0, true);
  }

  follow(p, time, dt, menu) {
    const camera = this.camera;
    const portrait = camera.aspect < 0.93;
    const focus = p.keepNut || p.scent > 2.42;
    this.lens = mix(this.lens, focus ? 0.86 : 1, 1 - exp(-dt * 9));
    const fov =
      (portrait ? 89 : clamp((2 * Math.atan(1.4 / camera.aspect) * 180) / Math.PI, 63, 84)) * this.lens;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const step = p.grounded ? clamp(p.speed / 6, 0, 1) * 0.015 * sin(p.gait * 2) * Number(!this.reduced) : 0;
    const d = p.climb ? -0.11 : 0;
    const y = p.y + 0.463 + step - p.impact * 0.07;
    if (!this.eyeY || Math.abs(this.eyeY - y) > 0.4 || menu || !p.grounded) this.eyeY = y;
    else this.eyeY = mix(this.eyeY, y, 1 - exp(-dt * 28));
    const inside = p.inDen() ? clamp((2.46 + p.z) * 1.48, 0, 1) : 0;
    this.eyeInside = mix(this.eyeInside, inside, 1 - exp(-dt * 7));
    this.gl.toneMappingExposure = 1.04 + this.eyeInside * 1.1;
    const yaw = menu ? (portrait ? -0.039 : -0.414) + 0.014 * sin(time * 0.45) : p.yaw;
    const pitch = menu ? (portrait ? 0.18 : 0.02) + 0.016 * cos(time * 0.54) : p.pitch;
    camera.position.set(
      p.x + sin(p.yaw) * d,
      this.eyeY + (menu ? 0.014 * sin(time * 1.52) : 0),
      p.z - cos(p.yaw) * d,
    );
    camera.rotation.set(-pitch, -yaw, p.grounded ? 0.004 * clamp(p.speed / 7, 0, 1) * sin(p.gait) : 0, 'YXZ');
    camera.updateMatrixWorld();
    this.model.update(p, time, dt, camera, sunDir, inside, menu);
    this.sky.position.copy(camera.position);
    this.water.update(p, time, this.reflect && this.optics.hdr && !menu);
  }

  draw(p, time, dt, menu = false) {
    this.clock.value = time;
    this.follow(p, time, dt, menu);
    // The hoard sits deep inside the hollow. Skip the tiny meshes when
    // the player is on the forest floor or exploring another tree.
    this.oak.userData.nestDetails.visible = hypot(p.x, p.y - 12.69, p.z + 0.88) < 9;
    this.woods.refresh(p.x, p.z);
    const last = this.woods.queue.length;
    const changed = this.woods.addNext();
    const center = this.lastShadow;
    if (
      this.previousCount !== p.bag ||
      hypot(p.x - center.x, p.y - center.y, p.z - center.z) > 2.1 ||
      (changed && (last === 1 || last % 4 === 0))
    ) {
      this.previousCount = p.bag;
      center.set(p.x, p.y, p.z);
      this.light.target.position.copy(center);
      this.light.position.copy(center).addScaledVector(sunDir, 59);
      this.gl.shadowMap.needsUpdate = true;
    }
    this.cover.update(p);
    this.harvest.update(p, time);
    this.motes.update(time, p);
    this.life.update(p, time, dt);
    if (this.economy) this.gl.render(this.scene, this.camera);
    else this.optics.draw(this.scene, this.camera, p, this.eyeInside, this.model.closeUp, time, this.reduced);
  }
}
