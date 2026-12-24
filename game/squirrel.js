// First-person rig. Each control point is derived from src/pawpose.py.
// Animation weights come only from the game simulation and player input.
import * as T from 'three';
import { vec } from './art.js';
import { clamp, smooth, random, mix } from './world.js';

const { sin, cos, exp, max, min } = Math;
const asFloat = (a) => Float32Array.from(a, (n) => n / 215);
const attr = (geometry, key, data) => geometry.setAttribute(key, new T.Float32BufferAttribute(data, 3));
const poseName = ['position', 'reaching', 'gripping', 'hooked'];

function skin(data) {
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(data.faces, 1));
  attr(
    g,
    'tint',
    Float32Array.from(data.skin, (x) => (x / 255) ** 2),
  );
  for (let i = 3; i >= 0; i--) {
    const v = asFloat(data['p' + i]);
    attr(g, poseName[i], v);
    attr(g, 'position', v);
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    g.setAttribute('n' + i, g.attributes.normal);
  }
  return g;
}

function hairs(data, small) {
  const rng = random(1551);
  const g = new T.BufferGeometry();
  const count = small ? 18400 : data.hair.length / 3;
  const colors = [],
    index = [],
    widths = [];
  const factors = [0.34, 0.39, 1.26, 1.39, 2.26];
  for (let i = 0; i < count; i++) {
    const start = i * 5,
      width = (small ? 0.086 : 0.049) * (0.56 + rng() * 0.91);
    widths.push(width);
    for (let k = 0; k < 5; k++)
      for (let j = 0; j < 3; j++) colors.push((data.hair[i * 3 + j] / 255) ** 2 * factors[k]);
    index.push(start, start + 2, start + 1, start + 2, start + 3, start + 1, start + 2, start + 4, start + 3);
  }
  attr(g, 'tint', colors);
  g.setIndex(index);
  const a = vec(),
    b = vec(),
    c = vec(),
    v = vec(),
    d = vec(),
    normal = vec();
  const array = new Float32Array(count * 15),
    normals = new Float32Array(count * 15);
  for (let pose = 0; pose < 4; pose++) {
    const points = asFloat(data['h' + pose]);
    for (let i = 0; i < count; i++) {
      a.fromArray(points, 9 * i);
      b.fromArray(points, 9 * i + 3);
      c.fromArray(points, 9 * i + 6);
      d.subVectors(c, a).normalize();
      v.crossVectors(d, b).normalize().multiplyScalar(widths[i]);
      normal
        .fromArray(data['n' + pose], i * 3)
        .multiplyScalar(1 / 127.5)
        .subScalar(1)
        .normalize();
      for (let j = 0; j < 5; j++) {
        const p = j < 2 ? a : j < 4 ? b : c;
        const k = (i * 5 + j) * 3;
        const r = [-1, 1, -0.72, 0.72, 0][j];
        array[k] = p.x + v.x * r;
        array[k + 1] = p.y + v.y * r;
        array[k + 2] = p.z + v.z * r;
        normal.toArray(normals, k);
      }
    }
    attr(g, poseName[pose], array);
    attr(g, 'n' + pose, normals);
  }
  return g;
}

// The paws occupy their own short depth interval ahead of the landscape.
// The same target and post-processing pass keep the effect continuous.
function material(uniforms, type) {
  const nut = type === 'nut',
    fur = type === 'fur';
  return new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: [
      'uniform vec2 lens; uniform vec3 lightDir,offset;uniform vec4 blend;',
      'uniform float sideSign, roll, strength, gilded, examine, holding; uniform mat4 worldToSun; varying vec3 vSunCoord;',
      'varying vec3 vTint,vNormal,vEye;',
      nut
        ? 'attribute vec3 color; varying vec3 fruitPoint;'
        : 'attribute vec3 tint,reaching,gripping,hooked,n0,n1,n2,n3;',
      'void main(){',
      nut
        ? [
            'vec3 pt=(modelMatrix*vec4(position,1.)).xyz;',
            'vNormal=normalize(mat3(modelMatrix)*normal);',
            'fruitPoint=position*1000.;',
            'vTint=mix(color,vec3(.99,.52,.057)*(.48+1.93*color.r),gilded);',
          ].join('\n')
        : [
            'vec3 pt=position*blend.x+reaching*blend.y+gripping*blend.z+hooked*blend.w;',
            'vec3 n=n0*blend.x+n1*blend.y+n2*blend.z+n3*blend.w;',
            'pt.x*=sideSign;n.x*=sideSign;',
            'float c=cos(roll),s=sin(roll); mat2 R=mat2(c,s,-s,c);',
            'pt.xy=R*pt.xy; n.xy=R*n.xy;',
            'pt+=offset;vNormal=normalize(n);vTint=tint;',
          ].join('\n'),
      'vEye=-pt;',
      'vSunCoord=(worldToSun*vec4(cameraPosition+transpose(mat3(viewMatrix))*pt*.0046,1.)).xyz;',
      'pt.xy*=1.+.128*examine;',
      'float q=-pt.z;',
      'pt.y-=q*max(0.,lens.y-.65)*(.59-.55*holding);',
      'gl_Position=vec4(pt.xy/lens,q*(-.72+q*.0084),q);',
      '}',
    ].join('\n'),
    fragmentShader: [
      nut ? 'varying vec3 fruitPoint;' : '',
      'varying vec3 vTint,vNormal,vEye,vSunCoord; uniform float strength;uniform vec3 lightDir;',
      'uniform highp sampler2DShadow canopy; uniform vec2 spread;',
      'void main(){',
      // The limbs and the nut are drawn near the camera. Sample the same
      // woodland shadow atlas at the physical position of each forepaw.
      'vec3 coord=vSunCoord-vec3(0.,0.,.00005);',
      'float shade=texture(canopy,coord)*.24;',
      'vec2 tap=vec2(1.,0.);',
      'for(int i=0;i<8;i++){',
      '  vec2 shift=spread*tap*sqrt((float(i)+1.)*.125);',
      '  shade+=texture(canopy,coord+vec3(shift,0.))*.095;',
      '  tap=mat2(-.73737,-.67549,.67549,-.73737)*tap;',
      '}',
      'float sun=.084+.916*shade;',
      'vec3 eye=normalize(vEye); vec3 n=normalize(vNormal);',
      'float facing=clamp(dot(n,eye),0.,1.);float rim=pow(1.-facing,3.);',
      'float light=dot(n,lightDir);',
      'vec3 halfDir=normalize(lightDir+eye);',
      'float spec=pow(max(0.,dot(n,halfDir)),28.);',
      'vec3 warm=vec3(1.,.839,.645);',
      'vec3 skylight=vec3(.337,.404,.506)*(.71+.31*n.y);',
      fur
        ? [
            'float back=pow(max(.0,-dot(eye,lightDir)),1.6);',
            'float fringe=pow(1.-clamp(abs(dot(n,eye)),0.,1.),2.8);',
            'float sunward=clamp(dot(n,normalize(vec3(lightDir.xy,.025))),0.,1.);',
            'vec3 color=vTint*vec3(1.13,1.09,1.)*(skylight*.86+warm*(.12+sun*(5.17*max(0.,light)+back*fringe*3.65)));',
            'color+=warm*(sun*(spec*.43+back*fringe*(.026+.91*pow(sunward,2.4)))+.008*fringe);',
          ].join('\n')
        : nut
          ? [
              'float cap=1.-smoothstep(1.6,2.,fruitPoint.y);',
              'vec3 reflection=reflect(-eye,n);',
              'float wet=1.-.96*cap;',
              'float fleck=fract(sin(dot(floor(fruitPoint.xy*12.),vec2(65.81,91.37)))*451.39);',
              'float point=clamp(dot(reflection,lightDir),0.,1.);',
              'float glint=2.7*pow(point,138.)+.33*pow(point,20.);',
              'float sky=smoothstep(.04,.67,reflection.y);',
              'float diffuse=.114+.337*max(n.y,0.)+sun*2.16*max(light,0.);',
              'vec3 color=vTint*(skylight*.73+warm*diffuse)*(.952+.091*fleck);',
              'color*=mix(vec3(.86,.78,.62),vec3(.89,.94,.97),cap);',
              'color+=warm*sun*(3.25*glint+.963*spec+.14*rim)*(.077+wet);',
              'color+=vec3(.177,.225,.31)*sky*(.037+wet*.136)*(.75+.27*fleck);',
              'color+=warm*.009*max(.0,n.y);',
            ].join('\n')
          : [
              'vec3 color=vTint*(skylight+warm*(.22+sun*2.3*max(0.,light)))+warm*sun*(spec*.29+.046*rim);',
            ].join('\n'),
      'gl_FragColor=vec4(color*strength,1.);',
      '#include <tonemapping_fragment>',
      '#include <colorspace_fragment>',
      '}',
    ].join('\n'),
  });
}

export class SquirrelModel {
  constructor(scene, art, data, small, light) {
    const skinMesh = skin(data),
      coat = hairs(data, small);
    this.shared = {
      lightDir: { value: vec() },
      lens: { value: new T.Vector2() },
      strength: { value: 1 },
      gilded: { value: 0 },
      examine: { value: 0 },
      holding: { value: 0 },
      canopy: { value: null },
      worldToSun: { value: light.shadow.getMatrix(0) },
      spread: { value: new T.Vector2(0.023, 0.046).divideScalar(light.shadow.span[0]) },
    };
    this.hands = [];
    const create = (g, mat) => {
      const mesh = new T.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.layers.set(1);
      mesh.renderOrder = 4;
      mesh.onBeforeRender = () => {
        this.shared.canopy.value = light.shadow.map.depthTexture;
      };
      scene.add(mesh);
      return mesh;
    };
    for (const sign of [1, -1]) {
      const u = {
        ...this.shared,
        sideSign: { value: sign },
        blend: { value: new T.Vector4() },
        offset: { value: vec() },
        roll: { value: 0 },
      };
      const body = create(skinMesh, material(u, 'skin'));
      const fur = create(coat, material(u, 'fur'));
      this.hands.push({ sign, u, body, fur });
    }
    this.held = create(art.fruit, material(this.shared, 'nut'));
    this.reach = 0;
    this.climb = 0;
    this.grasp = 0;
    this.motion = 0;
  }
  update(p, time, dt, cam, sun, inside, menu) {
    const lensX = clamp(cam.aspect * 0.66, 0.67, 1.38);
    this.shared.lens.value.set(lensX, lensX / cam.aspect);
    this.shared.lightDir.value.copy(sun).transformDirection(cam.matrixWorldInverse);
    this.shared.strength.value = (1 - inside * 0.83) * (menu ? 0.78 : 1);
    this.shared.gilded.value = Number(p.lastRare);
    const age = p.elapsed - p.grabbedAt;
    const grab = !menu && p.bag > 0 && !p.climb && (p.keepNut || (age < 0.67 && p.grounded));
    const examine = p.keepNut || (p.lastRare && p.speed < 0.31);
    const target = grab ? (p.keepNut ? 1 : smooth(0, 0.158, age) * smooth(0.65, 0.39, age)) : 0;
    this.grasp = mix(this.grasp, target, 1 - exp(-dt * 23));
    const hold = this.grasp;
    this.closeUp = mix(this.closeUp || 0, examine ? hold : 0, 1 - exp(-dt * 12));
    this.shared.examine.value = this.closeUp;
    this.shared.holding.value = hold;
    const lower = hold * (1 - this.closeUp) * 17 - this.closeUp * (5.06 + 0.81 * sin(2.6 * time));
    const grip = p.climb && !p.atTop ? smooth(0, 0.76, cos(p.yaw - p.face)) : 0;
    this.climb = mix(this.climb, grip, 1 - exp(-dt * 12));
    this.reach = mix(this.reach, Number(!p.climb && !p.grounded), 1 - exp(-dt * 12));
    this.motion = mix(this.motion, clamp(p.speed / 4.5, 0, 1), 1 - exp(-dt * 9));
    const narrow = smooth(0.98, 0.48, cam.aspect);
    const gait = p.gait,
      active = this.motion;
    const roll = hold * (0.086 * sin(4.4 * age) + 0.185 * sin(age * 2.14 + 0.89));
    for (const { sign: s, u } of this.hands) {
      const step = sin(gait + s * 1.57);
      const climb = this.climb * (1 - hold);
      const reach =
        (1 - climb - hold) *
        clamp(
          this.reach * (0.85 + 0.053 * sin(time * 4)) + (p.water ? 0.51 : 0.27) * active * (1 + step),
          0,
          1,
        );
      const rest = max(0, 1 - reach - hold - climb);
      u.blend.value.set(rest, reach, hold, climb);
      const low = rest * (menu ? 0 : -2.7) + min(p.impact, 1) * 8;
      const forward = climb * max(0, step);
      const breathe = sin(time * 2.2) * 0.82;
      const x = rest * (-s * 1.1 * (1 + step * active)) + climb * s * 2.2 * sin(gait * 0.5);
      const y =
        rest * (breathe + active * cos(gait + s * 1.57) * 4.3) -
        low -
        climb * (13 - 19 * step * active) +
        reach * (2.3 * sin(time * 5 + s) - 1.4);
      const z = 6 * active * rest * step + climb * (4 - 8 * forward);
      // Bring the wrists just inside the mobile controls without changing the grip.
      u.offset.value.set(x + s * narrow * (7.7 * rest + 4.57 * reach), y - lower + narrow * 2.7 * rest, z);
      u.roll.value = roll + (1 - hold) * s * (0.026 + 0.04 * step * active);
    }
    // Lift a full-size acorn from below the field of view as the
    // fingers meet. From a tall viewport more of the forearms are visible.
    this.held.visible = hold > 0.16;
    this.held.scale.setScalar(1000);
    const lift = (1 - hold) ** 1.16 * (87 + 66 * narrow);
    this.held.position.set(6 * sin(roll), -9.45 - lift - lower, -62 - 8 * (1 - hold));
    this.held.rotation.set(0.19 + 0.23 * sin(time * 1.1), 0.89 * sin(age * 1.6), roll + 0.045, 'ZXY');
  }
}
