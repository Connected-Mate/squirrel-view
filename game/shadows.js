import * as T from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

// A squirrel can turn a full circle while standing on a single twig.
// Centre both Three.js cascades on the player, with a fixed sun basis.
// Rotating the eye never invalidates a shadow or moves a shaft, and
// the maps can be reused between steps. Keep depth splits inside the
// valid atlas rectangles, including the widest corner of the eye.
class WoodlandShadow extends SunLightShadow {
  constructor(small, maxTextureSize) {
    super();
    this.center = new T.Vector3();
    this.span = small ? [10, 48] : [12.5, 65];
    this.mapSize.setScalar(Math.min(small ? 1280 : 2304, Math.floor(maxTextureSize / 2)));
    this.bias = -0.000047;
    this.normalBias = 0.007;
    this.radius = 1.38;
    this.intensity = 0.992;
    this.lightBasis = new T.Matrix4();
    this.origin = new T.Vector3();
    this.offset = new T.Vector3();
  }

  updateMatrices(light, view) {
    const z = light.position;
    const base = this.lightBasis.lookAt(z, this.origin, T.Object3D.DEFAULT_UP);
    const ray = Math.hypot(1, 1 / view.projectionMatrix.elements[0], 1 / view.projectionMatrix.elements[5]);
    const gap = 3 / this.mapSize.x;
    const width = 1 - 2 * gap;
    for (let i = 0; i < 2; i++) {
      const radius = this.span[i],
        units = (2 * radius) / (this.mapSize.x - 6);
      const far = (radius - 3.1) / ray;
      const start = i ? this._cascadeData[0].z : -1e8;
      this._cascadeData[i].set(start, far, far * (i ? 0.76 : 0.81), 0);
      const viewport = this.getViewport(i).set(i + gap, gap, width, width);
      const c = this.getCamera(i);
      c.quaternion.setFromRotationMatrix(base);
      const local = this.offset.copy(this.center).applyQuaternion(c.quaternion.clone().invert());
      local.x = Math.round(local.x / units) * units;
      local.y = Math.round(local.y / units) * units;
      local.z += 87;
      c.position.copy(local).applyQuaternion(c.quaternion);
      c.left = c.bottom = -radius;
      c.right = c.top = radius;
      c.near = 1;
      c.far = 172;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      this._updateMatrix(c, this.getMatrix(i), this.getFrustum(i), viewport);
    }
  }
}

export function woodlandSun(direction, small, maxTextureSize) {
  const light = new SunLight(0xffedcf, 12.52);
  light.position.copy(direction);
  light.castShadow = true;
  light.shadow = new WoodlandShadow(small, maxTextureSize);
  return light;
}
