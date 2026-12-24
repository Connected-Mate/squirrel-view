import * as T from 'three';
import { clamp } from './world.js';
import {
  filmTransform,
  pupilFragment,
  volumeFragment,
  glowFragment,
  resolveFragment,
  printFragment,
} from './daylight.js';

const vertexShader = `
  varying vec2 coord;
  void main(){
    coord=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

function pass(fragmentShader, uniforms) {
  const scene = new T.Scene();
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return scene;
}

export class Optics {
  constructor(gl, sun, light, small) {
    this.gl = gl;
    this.sun = sun;
    this.light = light;
    this.small = small;
    this.hdr =
      gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
    const type = this.hdr ? T.HalfFloatType : T.UnsignedByteType;
    this.target = new T.WebGLRenderTarget(1, 1, {
      type,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      samples: small || !this.hdr ? 0 : Math.min(4, gl.capabilities.maxSamples),
    });
    const target = () => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.half = target();
    this.developed = new T.WebGLRenderTarget(1, 1, {
      type,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
    this.glow = [target(), target(), target(), target()];
    this.meter = [target(), target()];
    const uniform = (value) => ({ value });
    this.uniforms = {
      hdr: uniform(this.target.texture),
      depth: uniform(this.target.depthTexture),
      previous: uniform(null),
      meter: uniform(null),
      film: uniform(null),
      shade: uniform(null),
      sunMatrix: uniform(light.shadow.getMatrix(0)),
      wideSun: uniform(light.shadow.getMatrix(1)),
      atmosphere: uniform(this.half.texture),
      developed: uniform(this.developed.texture),
      glowFine: uniform(this.glow[0].texture),
      glowMid: uniform(this.glow[1].texture),
      glowWide: uniform(this.glow[2].texture),
      glowVeil: uniform(this.glow[3].texture),
      sunlight: uniform(sun),
      uTime: uniform(0),
      delta: uniform(0),
      adaptation: uniform(0),
      cabin: uniform(0),
      grip: uniform(0),
      sunFacing: uniform(1),
      focusNear: uniform(0),
      rushing: uniform(0),
      eyeToWorld: uniform(new T.Matrix4()),
      toPrevious: uniform(new T.Matrix4()),
      sunPoint: uniform(new T.Vector2()),
      scale: uniform(new T.Vector2()),
      texel: uniform(new T.Vector2()),
      clipping: uniform(new T.Vector2()),
      shutter: uniform(0),
      raySteps: uniform(small ? 20 : 40),
      lensTaps: uniform(small ? 9 : 16),
    };
    this.proj = new T.Vector3();
    this.dir = new T.Vector3();
    this.lastView = new T.Matrix4();
    this.lastPos = new T.Vector3(10000, 0, 0);
    this.lastAim = new T.Quaternion();
    this.screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.meterPass = pass(pupilFragment, this.uniforms);
    this.volumePass = pass(volumeFragment, this.uniforms);
    this.resolvePass = pass(resolveFragment, this.uniforms);
    this.blurParams = {
      depth: this.uniforms.depth,
      source: uniform(null),
      strideUV: uniform(new T.Vector2()),
      first: uniform(1),
    };
    this.glowPass = pass(glowFragment, this.blurParams);
    this.print = pass(printFragment, this.uniforms);
    const defines = '#define ECONOMY\n' + (this.hdr ? '' : '#define LDR\n');
    this.simple = pass(defines + printFragment, this.uniforms);
  }
  async load() {
    this.uniforms.film.value = await filmTransform();
  }
  resize(economy = false) {
    const w = this.gl.domElement.width,
      h = this.gl.domElement.height;
    this.economy = economy || !this.hdr;
    const k = this.economy ? 0.25 : this.small ? 0.34 : 0.462;
    const samples = this.small || this.economy ? 0 : Math.min(4, this.gl.capabilities.maxSamples);
    if (samples !== this.target.samples) {
      this.target.dispose();
      this.target.samples = samples;
    }
    this.uniforms.raySteps.value = this.economy ? 12 : this.small ? 22 : 40;
    this.target.setSize(w, h);
    this.developed.setSize(this.economy ? 1 : w, this.economy ? 1 : h);
    this.half.setSize(Math.ceil(w * k), Math.ceil(h * k));
    this.glow.forEach((g, i) => {
      const factor = [4, 8, 16, 32][i];
      g.setSize(Math.ceil(w / factor), Math.ceil(h / factor));
    });
    this.uniforms.texel.value.set(1 / w, 1 / h);
  }
  run(pass, target) {
    this.gl.setRenderTarget(target);
    this.gl.render(pass, this.screen);
  }
  draw(scene, camera, player, inside, grip, time, reduced, dt) {
    const u = this.uniforms;
    u.eyeToWorld.value.copy(camera.matrixWorld);
    u.clipping.value.set(camera.near, camera.far);
    const y = Math.tan((camera.fov * Math.PI) / 360);
    u.scale.value.set(camera.aspect * y, y);
    u.uTime.value = time;
    u.cabin.value = inside;
    u.grip.value = grip;
    u.focusNear.value = clamp((player.pitch - 0.3) * 2.1, 0, 1);
    u.rushing.value = reduced ? 0 : clamp((player.speed - 3) / 5, 0, 1);
    u.sunFacing.value = camera.getWorldDirection(this.dir).dot(this.sun);
    this.proj.copy(camera.position).addScaledVector(this.sun, 100).project(camera);
    u.sunPoint.value.set(this.proj.x * 0.5 + 0.5, this.proj.y * 0.5 + 0.5);
    const cut =
      this.lastPos.distanceTo(camera.position) > 1.86 || this.lastAim.angleTo(camera.quaternion) > 0.64;
    u.delta.value = dt;
    u.adaptation.value = Number(!cut);
    u.shutter.value = cut || reduced || dt <= 0 || dt > 0.082 ? 0 : clamp(0.0067 / dt, 0.08, 0.77);
    u.toPrevious.value.multiplyMatrices(this.lastView, camera.matrixWorld);
    this.lastView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.lastAim.copy(camera.quaternion);
    this.lastPos.copy(camera.position);

    this.gl.setRenderTarget(this.target);
    this.gl.render(scene, camera);
    u.shade.value = this.light.shadow.map.depthTexture;
    const [prior, current] = this.meter;
    u.previous.value = prior.texture;
    this.run(this.meterPass, current);
    u.meter.value = current.texture;
    this.meter.reverse();
    let source = this.target;
    for (const level of this.glow) {
      this.blurParams.source.value = source.texture;
      const radius = source === this.target ? 1.13 : 1.04;
      this.blurParams.strideUV.value.set(radius / source.width, radius / source.height);
      this.blurParams.first.value = Number(source === this.target);
      this.run(this.glowPass, level);
      source = level;
    }
    this.run(this.volumePass, this.half);
    if (this.economy) this.run(this.simple, null);
    else {
      this.run(this.resolvePass, this.developed);
      this.run(this.print, null);
    }
  }
}
