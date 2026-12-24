import * as T from 'three';
import { hollowMaterial } from './hollow.js';
import { Batch, color, createMesh, instances } from './art.js';
import { clamp, random, TAU, mix } from './world.js';

const TYPES = { '<f4': Float32Array, '<u2': Uint16Array, '<i2': Int16Array, u1: Uint8Array };
export async function pack(name) {
  const res = await fetch('models/' + name + '.bin?v=2');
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
  if (kind === 'cavity') return hollowMaterial(art.texture.heartwood);
  if (kind === 'nest') return hollowMaterial(art.texture.bedding, true);
  const surface = new T.MeshStandardMaterial({
    roughness: 0.97,
    side: T.DoubleSide,
    map: art.texture.bark,
    normalMap: art.texture['bark-n'],
    normalScale: new T.Vector2(0.91, 0.91),
  });
  surface.shadowSide = T.DoubleSide;
  surface.customProgramCacheKey = () => kind;
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.moss = { value: art.texture.moss };
    shader.uniforms.mossBump = { value: art.texture['moss-n'] };
    shader.vertexShader =
      'attribute float weight; attribute vec3 indirect; varying float vAmount; varying vec3 vTimber, vIrradiance;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAmount=weight; vTimber=position; vIrradiance=indirect*indirect;',
      );
    shader.fragmentShader =
      'uniform sampler2D moss,mossBump; varying float vAmount; varying vec3 vTimber, vIrradiance;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          [
            'vec3 base=texture2D(map,vMapUv).rgb;',
            'vec3 matMoss=texture2D(moss,vMapUv*3.4).rgb;',
            'vec3 fibre=texture2D(map,vMapUv*vec2(4.7,1.9)).rgb;',
            'float cover=smoothstep(.19,.62,vAmount+(matMoss.g-.19)*1.5);',
            'base=base*vec3(1.21,1.16,1.08)*(.83+1.7*fibre);',
            'matMoss*=vec3(.91,.97,.45)*(.56+3.1*texture2D(moss,vMapUv*15.).g);',
            'float ao=.76+.24*smoothstep(.09,2.,vTimber.y);',
            'diffuseColor.rgb*=mix(base,matMoss,cover)*ao;',
          ].join('\n'),
        )
        .replace(
          '#include <normal_fragment_maps>',
          [
            'vec3 mapN=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(mossBump,vNormalMapUv*5.).xyz,cover)*2.-1.;',
            'mapN.xy*=normalScale; normal=normalize(tbn*mapN);',
          ].join('\n'),
        )
        .replace(
          '#include <opaque_fragment>',
          [
            'float occlusion=mix(.43,1.,smoothstep(.24,.96,vIrradiance.b));',
            'float sky=.31+min(.77,vIrradiance.r*1.21);',
            'vec3 bounce=vec3(1.,.747,.545)*vIrradiance.g*4.;',
            'outgoingLight=occlusion*(outgoingLight+reflectedLight.indirectDiffuse*(sky-1.)+diffuseColor.rgb*bounce);',
            '#include <opaque_fragment>',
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
  const olive = color(0x7f9a2c),
    lime = color(0xbacc5c),
    dark = color(0x405923);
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
    if (weight < 0.28 + rng() * 0.26 || ny < 0.05) continue;
    emitted++;
    const x = at(p),
      y = at(p, 1) - 0.0025,
      z = at(p, 2);
    const angle = rng() * TAU,
      r = 0.005 + rng() * 0.016;
    const thicket = 0.83 + 0.24 * Math.cos(x * 20 + z * 13 + 1.2 * Math.sin(z * 65));
    const h = (0.011 + rng() * 0.024) * weight ** 1.25 * thicket;
    const phase = Math.sin(x * 5 + Math.sin(z * 12) + z * 3) * 0.12;
    const col = olive
      .clone()
      .lerp(rng() < 0.35 ? lime : dark, 0.6 * rng())
      .multiplyScalar(0.76 + phase + 0.37 * rng());
    for (let i = 0; i < 3; i++) {
      const s = angle + i * 2.1,
        dx = Math.sin(s),
        dz = Math.cos(s);
      const blade = r * (0.115 + 0.27 * rng());
      const nx = at(n) * 0.66 + 0.22 * dx,
        nz = at(n, 2) * 0.66 + 0.22 * dz;
      const X = x + dx * r * 0.45,
        Z = z + dz * r * 0.45;
      const j = batch.vertex(X - blade * dz, y, Z + blade * dx, nx, ny, nz, 0, 0, col, 0.43);
      batch.vertex(X + blade * dz, y, Z - blade * dx, nx, ny, nz, 1, 0, col, 0.53);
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
        1.14 + rng() * 0.69,
      );
      batch.index.push(j, j + 1, j + 2);
    }
  }
  const tuft = batch.build(group, art.filaments, false);
  if (tuft) tuft.userData.own = false;
}

// The original bed is a 103 x 85 height field. Use the same triangle
// diagonal as the packed mesh and interpolate under each curled leaf.
function bedSurface(positions) {
  const size = 85;
  return (x, z) => {
    const u = clamp((0.36 - z) / 0.024, 0, 101.999);
    const v = clamp((1.008 - x) / 0.024, 0, 83.999);
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    const k = i * size + j;
    return (
      positions.getY(k) * (1 - Math.max(a, b)) +
      positions.getY(k + size + 1) * Math.min(a, b) +
      (a > b ? positions.getY(k + size) * (a - b) : positions.getY(k + 1) * (b - a))
    );
  };
}

function bedding(group, art, data, rng, litter, floor) {
  const height = bedSurface(floor.attributes.position);
  const alignment = new T.Euler(0, 0, 0, 'YXZ');
  const v = new T.Vector3();
  for (let i = 2; i < 8; i++) {
    const layer = [];
    const shape = litter[i].object.geometry;
    const points = shape.attributes.position;
    for (let k = 0; k < 110 && layer.length < 20; k++) {
      const turn = TAU * rng(),
        radius = Math.sqrt(rng());
      const x = -0.22 + Math.cos(turn) * radius * 0.66,
        z = -0.66 + Math.sin(turn) * radius * 0.81;
      if (x > 0.21 || x < -0.83 || height(x, z) > 12.959) continue;
      const ay = TAU * rng(),
        ax = (rng() - 0.5) * 0.51,
        az = (rng() - 0.48) * 0.59,
        size = 0.23 + rng() * 0.255;
      alignment.set(ax, ay, az);
      const offsets = [];
      let tip = 0;
      for (let j = 0; j < points.count; j += 2) {
        v.fromBufferAttribute(points, j).multiplyScalar(size).applyEuler(alignment);
        offsets.push(height(x + v.x, z + v.z) - v.y);
        tip = Math.max(tip, v.y);
      }
      offsets.sort((a, b) => a - b);
      const y = offsets[Math.floor(offsets.length * 0.71)] + 0.026 * rng();
      if (y + tip > 12.997) continue;
      layer.push({ x, y, z, ay, ax, az, size, tint: color(0xffcc9d).multiplyScalar(0.69 + rng() * 0.84) });
    }
    instances(group, shape, art.leafSkin, layer, true);
  }
  // The longer strips follow the floor, with a second layer of chips
  // heaped against the sunlit wall under the acorns.
  const twigs = new Batch();
  for (let i = 0; i < 865; i++) {
    const chip = i >= 470;
    const x0 = chip ? 0.3 + 0.59 * rng() : -0.82 + 1.6 * rng(),
      z0 = -0.06 - 1.42 * rng();
    const length = chip ? 0.046 + 0.203 * rng() : 0.164 + 0.387 * rng();
    const width = 0.0011 + rng() * 0.0039;
    const turn = (rng() - 0.5) * 1.3,
      arch = (rng() - 0.18) * 0.088 * length;
    const lift = 0.006 + rng() * (chip ? 0.019 : 0.052);
    const points = [];
    let a = rng() * TAU,
      x = x0,
      z = z0,
      high = 0;
    const n = chip ? 7 : 10;
    for (let j = 0; j <= n; j++) {
      a += turn / n + (rng() - 0.5) * 0.53;
      x += (Math.sin(a) * length) / n;
      z += (Math.cos(a) * length) / n;
      if (Math.abs(x) > 0.964 || z < -1.73 || z > 0.25) break;
      const y = height(x, z);
      high = Math.max(high, y);
      const end = 1 - ((2 * j) / n - 1) ** 2;
      points.push({ x, y, z, r: width * (0.36 + 0.64 * Math.sqrt(end)), tint: 0.75 + 0.42 * rng() });
    }
    if (points.length < 4 || high > 13.088) continue;
    for (let j = 0; j < points.length; j++) {
      const p = points[j],
        mid = 1 - ((2 * j) / n - 1) ** 2;
      p.y = Math.max(p.y + 0.001, mix(p.y, high, 0.39) + lift + mid * arch);
    }
    const tone = color(0xc9a16c).multiplyScalar(0.058 + 0.57 * rng() ** 1.68);
    twigs.tube(points, 4, tone);
  }
  const nest = twigs.build(group, art.hull, true);
  nest.userData.own = false;
  const acorns = new T.InstancedMesh(art.fruit, art.shell, data.pile.length / 16);
  for (let i = 0; i < acorns.count; i++)
    acorns.setMatrixAt(i, new T.Matrix4().fromArray(data.pile, i * 16).transpose());
  acorns.castShadow = acorns.receiveShadow = true;
  group.add(acorns);
}

export function buildOak(art, data, small, litter) {
  const root = new T.Group();
  root.name = 'The Great Oak';
  const rng = random(3804);
  for (const key of ['trunk', 'cavity', 'nest', 'limb', 'land']) {
    const g = unpackMesh(data, key);
    g.setAttribute('indirect', new T.Uint8BufferAttribute(data[key + 'Light'], 3, true));
    const mesh = createMesh(root, g, oakSurface(art, key));
    mesh.name = key;
    if (key === 'limb' || key === 'land')
      cushion(g, art, root, rng, (key === 'limb' ? 62000 : 11900) * (small ? 0.386 : 1));
  }
  const nestDetails = new T.Group();
  bedding(nestDetails, art, data, rng, litter, root.getObjectByName('nest').geometry);
  root.add(nestDetails);
  root.userData.nestDetails = nestDetails;
  return root;
}
