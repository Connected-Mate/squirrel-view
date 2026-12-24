import * as T from 'three';
import { Batch, color, createMesh, instances } from './art.js';
import { clamp, random, TAU, smooth, mix } from './world.js';

const TYPES = { '<f4': Float32Array, '<u2': Uint16Array, '<i2': Int16Array, u1: Uint8Array };
export async function pack(name) {
  const res = await fetch('models/' + name + '.bin');
  if (!res.ok) throw Error('Missing model ' + name);
  const buffer = await res.arrayBuffer();
  const length = new DataView(buffer).getUint32(0, true);
  const spec = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const out = {};
  for (const [key, [offset, count, type]] of Object.entries(spec))
    out[key] = new TYPES[type](buffer, 4 + length + offset, count);
  return out;
}

export function unpackMesh(data, key) {
  const box = data[key + 'box'],
    v = data[key + 'v'];
  const position = [],
    uv = [],
    weight = [];
  for (let i = 0; i < v.length; i++) {
    const j = i % 6;
    const value = box[j] + (box[6 + j] * v[i]) / 65535;
    if (j < 3) position.push(value);
    else if (j < 5) uv.push(value);
    else weight.push(value);
  }
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(data[key + 'i'], 1));
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('weight', new T.Float32BufferAttribute(weight, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function oakSurface(art, kind) {
  const cavity = kind === 'cavity',
    nest = kind === 'nest';
  const surface = new T.MeshStandardMaterial({
    roughness: 0.97,
    side: T.DoubleSide,
    map: nest ? art.texture.earth : art.texture.bark,
    normalMap: art.texture['bark-n'],
    normalScale: new T.Vector2(cavity ? 0.42 : 0.85, cavity ? 0.42 : 0.85),
  });
  surface.shadowSide = T.DoubleSide;
  surface.customProgramCacheKey = () => kind;
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.moss = { value: art.texture.moss };
    shader.uniforms.mossBump = { value: art.texture['moss-n'] };
    shader.vertexShader =
      'attribute float weight; varying float vAmount; varying vec3 vTimber;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAmount=weight; vTimber=position;',
      );
    shader.fragmentShader =
      'uniform sampler2D moss,mossBump; varying float vAmount; varying vec3 vTimber;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          [
            'vec3 base=texture2D(map,vMapUv).rgb;',
            'vec3 matMoss=texture2D(moss,vMapUv*3.4).rgb;',
            'vec3 fibre=texture2D(map,vMapUv*vec2(4.7,1.9)).rgb;',
            'float cover=smoothstep(.22,.71,vAmount+(matMoss.g-.19)*1.3);',
            'float ao=1.;',
            cavity
              ? [
                  'float inside=smoothstep(-2.41,-1.24,vTimber.z);',
                  'vec2 hole=vec2(vTimber.x/.371,(vTimber.y-13.4)/.429);',
                  'float rim=1.-smoothstep(.2,1.6,length(hole));',
                  'vec2 ray=vTimber.xy+(vTimber.z+2.18)*vec2(-.7,.62)-vec2(0.,13.4);',
                  'float glow=1.-smoothstep(.22,.57,length(ray));',
                  'ao=mix(1.05,.17,inside)*(.62+1.25*rim+3.1*glow);',
                  'base=base*vec3(1.62,1.35,1.23)*(.57+fibre*2.7);',
                  'cover=0.;',
                ].join('\n')
              : nest
                ? [
                    'base=base*vec3(1.18,.88,.68)*(.59+fibre*3.7);',
                    'ao=(.25+.9*smoothstep(-.22,2.1,-vTimber.z))*clamp(1.15-.95*abs(vTimber.x),.24,1.);',
                    'cover=0.;',
                  ].join('\n')
                : [
                    'base=base*vec3(1.21,1.16,1.08)*(.83+1.7*fibre);',
                    'matMoss*=vec3(.76,.88,.49)*(.42+3.4*texture2D(moss,vMapUv*15.).g);',
                    'ao=.76+.24*smoothstep(.09,2.,vTimber.y);',
                  ].join('\n'),
            'diffuseColor.rgb*=mix(base,matMoss,cover)*ao;',
          ].join('\n'),
        )
        .replace(
          '#include <normal_fragment_maps>',
          [
            'vec3 mapN=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(mossBump,vNormalMapUv*5.).xyz,cover)*2.-1.;',
            'mapN.xy*=normalScale; normal=normalize(tbn*mapN);',
          ].join('\n'),
        );
  };
  return surface;
}

// Each moss patch is fixed to a triangle of the original uneven surface.
// No camera-facing billboards on the branch that runs directly underfoot.
function cushion(shape, art, group, rng, budget) {
  const p = shape.attributes.position,
    n = shape.attributes.normal,
    w = shape.attributes.weight;
  const ids = shape.index.array;
  const batch = new Batch();
  const olive = color(0x729132),
    lime = color(0xb5c552),
    dark = color(0x365023);
  let emitted = 0;
  for (let k = 0; k < budget * 7 && emitted < budget; k++) {
    const tri = Math.floor((rng() * ids.length) / 3) * 3;
    const a = ids[tri],
      b = ids[tri + 1],
      c = ids[tri + 2];
    let u = rng(),
      v = rng();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const at = (attr, axis = 0) =>
      attr.array[a * attr.itemSize + axis] * (1 - u - v) +
      attr.array[b * attr.itemSize + axis] * u +
      attr.array[c * attr.itemSize + axis] * v;
    const weight = at(w);
    const ny = at(n, 1);
    if (weight < 0.31 + rng() * 0.26 || ny < 0.05) continue;
    emitted++;
    const x = at(p),
      y = at(p, 1) - 0.008,
      z = at(p, 2);
    const angle = rng() * TAU,
      r = 0.009 + rng() * 0.022;
    const h = (0.013 + rng() * 0.065) * weight ** 1.5;
    const phase = Math.sin(x * 5 + Math.sin(z * 12) + z * 3) * 0.12;
    const col = olive
      .clone()
      .lerp(rng() < 0.35 ? lime : dark, 0.6 * rng())
      .multiplyScalar(0.82 + phase + 0.28 * rng());
    for (let i = 0; i < 3; i++) {
      const s = angle + i * 2.1,
        dx = Math.sin(s),
        dz = Math.cos(s);
      const blade = r * (0.23 + 0.46 * rng());
      const nx = at(n) + 0.26 * dx,
        nz = at(n, 2) + 0.26 * dz;
      const X = x + dx * r * 0.45,
        Z = z + dz * r * 0.45;
      const j = batch.vertex(X - blade * dz, y, Z + blade * dx, nx, ny, nz, 0, 0, col, 0.18);
      batch.vertex(X + blade * dz, y, Z - blade * dx, nx, ny, nz, 1, 0, col, 0.32);
      batch.vertex(
        X + h * (nx + 0.11 * dx),
        y + h * (ny * 0.66 + 0.5) * (0.62 + rng() * 0.63),
        Z + h * (nz + 0.11 * dz),
        nx,
        ny,
        nz,
        0.5,
        1,
        col,
        1.6 + rng(),
      );
      batch.index.push(j, j + 1, j + 2);
    }
  }
  const tuft = batch.build(group, art.sprouts, false);
  if (tuft) tuft.userData.own = false;
}

function bedding(group, art, data, rng) {
  const twigs = new Batch();
  for (let i = 0; i < 590; i++) {
    const a = rng() * TAU,
      r = Math.sqrt(rng());
    const x = Math.cos(a) * r * 0.77,
      z = -1.05 + Math.sin(a) * r * 0.78;
    const d = rng() * TAU,
      length = 0.039 + 0.48 * rng();
    const points = [];
    for (let j = 0; j <= 4; j++) {
      const X = x + (Math.sin(d) * length * (j - 2)) / 4 + (rng() - 0.5) * 0.045;
      const Z = z + (Math.cos(d) * length * (j - 2)) / 4;
      const y = 12.645 + 0.15 * X * X + 0.18 * (Z + 0.89) ** 2 + 0.046 * rng();
      points.push({ x: X, y, z: Z, r: (0.002 + 0.006 * rng()) * (1 - j * 0.12) });
    }
    const tone = color(0xa7855a).multiplyScalar(0.14 + 1.42 * rng());
    twigs.tube(points, 3, tone);
  }
  const nest = twigs.build(group, art.hull, true);
  nest.userData.own = false;
  const acorns = new T.InstancedMesh(art.fruit, art.shell, data.pile.length / 16);
  for (let i = 0; i < acorns.count; i++)
    acorns.setMatrixAt(i, new T.Matrix4().fromArray(data.pile, i * 16).transpose());
  acorns.castShadow = acorns.receiveShadow = true;
  group.add(acorns);
}

export function buildOak(art, data, small) {
  const root = new T.Group();
  root.name = 'The Great Oak';
  const rng = random(3804);
  for (const key of ['trunk', 'cavity', 'nest', 'limb', 'land']) {
    const g = unpackMesh(data, key);
    const mesh = createMesh(root, g, oakSurface(art, key));
    mesh.name = key;
    if (key === 'limb' || key === 'land')
      cushion(g, art, root, rng, (key === 'limb' ? 35400 : 6700) * (small ? 0.56 : 1));
  }
  const nestDetails = new T.Group();
  bedding(nestDetails, art, data, rng);
  root.add(nestDetails);
  root.userData.nestDetails = nestDetails;
  return root;
}
