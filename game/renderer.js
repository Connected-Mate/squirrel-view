import * as T from 'three';
import { vec, color, makeArt } from './art.js';
import { Woods, Harvest } from './woods.js';
import { SquirrelModel } from './squirrel.js';
import { clamp, mix, smooth } from './world.js';
import { pack, buildOak } from './models.js';
import { GroundCover } from './flora.js';
import { Wildlife } from './life.js';
import { Stream } from './river.js';
import { Optics } from './optics.js';
import { Pollen } from './pollen.js';
import { treeLibrary, lateralShoots } from './trees.js';
import { woodlandSun } from './shadows.js';
import { skyFragment } from './daylight.js';

const { sin, cos, exp, max, min, hypot } = Math;
// The same azimuth (35°) and elevation (27°) as src/stage.py.
const sunDir = vec(-0.511, 0.454, -0.73).normalize();

function skyDome(scene) {
  const sky = new T.Mesh(
    new T.SphereGeometry(195, 40, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { uSun: { value: sunDir }, upperSky: { value: null } },
      vertexShader: [
        'varying vec3 ray;',
        'void main(){ray=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      ].join('\n'),
      fragmentShader: skyFragment,
    }),
  );
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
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
    this.scene.fog = new T.FogExp2(0x4d5c6a, small ? 0.026 : 0.0216);
    this.camera = new T.PerspectiveCamera(69, 1, 0.012, 260);
    this.scene.add(this.camera);
    this.clock = { value: 0 };
    this.light = woodlandSun(sunDir, small, this.gl.capabilities.maxTextureSize);
    this.scene.add(this.light);
    this.hemi = new T.HemisphereLight(0xc8dfff, 0xb2916c, 0.86);
    this.scene.add(this.hemi);
    this.sky = skyDome(this.scene);
    this.water = new Stream(this.scene, small, sunDir, this.light);
    this.camera.layers.enable(1);
    this.lens = 1;
    this.optics = new Optics(this.gl, sunDir, this.light, this.small);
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
    this.optics.resize(this.economy);
    this.gl.shadowMap.needsUpdate = true;
  }

  async load(p, onProgress) {
    const [art, paws, oak, flora, trees] = await Promise.all([
      makeArt(this.gl, this.clock),
      pack('paws'),
      pack('oak'),
      pack('flora'),
      pack('trees'),
      this.optics.load(),
    ]);
    this.art = art;
    this.sky.material.uniforms.upperSky.value = art.texture.sky;
    art.trees = treeLibrary(trees, this.small);
    this.life = new Wildlife(this.scene, art, flora, this.small);
    this.cover = new GroundCover(this.scene, art, flora, this.small);
    this.oak = buildOak(art, oak, this.small, this.cover.fallen);
    lateralShoots(this.oak, art);
    this.scene.add(this.oak);
    this.woods = new Woods(this.scene, this.forest, art, this.small);
    this.motes = new Pollen(this.scene, this.light, sunDir, this.clock, this.small);
    this.harvest = new Harvest(this.scene, art, this.oak);
    this.model = new SquirrelModel(this.scene, art, paws, this.small, this.light);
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
    // A tall viewport still needs a useful horizontal view of the boughs.
    // In landscape leave headroom for the sun at its true elevation.
    const vertical = portrait
      ? menu
        ? 89
        : clamp((2 * Math.atan(0.873 / camera.aspect) * 180) / Math.PI, 88, 123.5)
      : clamp((2 * Math.atan(1.4 / camera.aspect) * 180) / Math.PI, menu ? 63 : 80.5, 88);
    const fov = vertical * this.lens;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const step = p.grounded ? clamp(p.speed / 6, 0, 1) * 0.015 * sin(p.gait * 2) * Number(!this.reduced) : 0;
    // Head clearance follows the grip on the trunk, even when looking away.
    const radial = p.climb ? p.climbAngle : 0;
    const d = p.climb ? (p.climb.style === 'home' ? 0.34 : 0.14) : 0;
    const outside = p.inDen() ? smooth(2.16, 2.77, -p.z) : 1;
    const denLean = p.inDen() ? smooth(1.82, 0.85, -p.z) * smooth(0.56, 0.08, Math.abs(p.x)) : 0;
    const stride = clamp(p.speed / 7, 0, 1);
    const low = p.grounded && p.lastFloor === 'ground' ? 0 : outside * (0.056 + 0.034 * stride);
    const height = 0.463 + 0.057 * denLean - low;
    const y = p.y + height + step - p.impact * 0.07;
    if (!this.eyeY || Math.abs(this.eyeY - y) > 0.4 || menu || !p.grounded) this.eyeY = y;
    else this.eyeY = mix(this.eyeY, y, 1 - exp(-dt * 28));
    const inside = p.inDen() ? clamp((2.46 + p.z) * 1.48, 0, 1) : 0;
    this.eyeInside = this.wasMenu === menu ? mix(this.eyeInside, inside, 1 - exp(-dt * 7)) : inside;
    this.wasMenu = menu;
    this.gl.toneMappingExposure = 1.04 + this.eyeInside * 1.1;
    const yaw = menu ? (portrait ? -0.415 : -0.902) + 0.014 * sin(time * 0.45) : p.yaw;
    const pitch = menu ? (portrait ? -0.037 : -0.218) + 0.016 * cos(time * 0.54) : p.pitch;
    camera.position.set(
      p.x + sin(radial) * d - denLean * (portrait ? 0.046 : 0.174),
      this.eyeY + (menu ? 0.014 * sin(time * 1.52) : 0),
      p.z - cos(radial) * d,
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
    const ground = this.cover.underfoot,
      crown = this.cover.branchKey;
    this.cover.update(p);
    if (
      ground !== this.cover.underfoot ||
      crown !== this.cover.branchKey ||
      this.previousCount !== p.bag ||
      hypot(p.x - center.x, p.y - center.y, p.z - center.z) > 2.1 ||
      (changed && (last === 1 || last % 4 === 0))
    ) {
      this.previousCount = p.bag;
      center.set(p.x, p.y, p.z);
      this.light.shadow.center.copy(this.camera.position);
      this.gl.shadowMap.needsUpdate = true;
    }
    this.harvest.update(p, time);
    this.motes.update(this.eyeInside, this.gl.domElement.height);
    this.life.update(p, time, dt);
    this.optics.draw(this.scene, this.camera, p, this.eyeInside, this.model.closeUp, time, this.reduced, dt);
  }
}
