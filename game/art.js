import * as T from 'three';
import { clamp } from './world.js';

export const color = (value) => new T.Color(value);
export const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const UP = vec(0, 1, 0);

export function createMesh(parent, geometry, material, shadows = true, own = false) {
  const mesh = new T.Mesh(geometry, material);
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.userData.own = own;
  parent.add(mesh);
  return mesh;
}

// Construct a single indexed mesh per material in each terrain tile.
export class Batch {
  constructor({ sprays = false } = {}) {
    if (sprays) this.anchor = [];
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = [];
    this.index = [];
  }
  vertex(x, y, z, nx, ny, nz, u, v, c, tone = 1) {
    this.position.push(x, y, z);
    this.normal.push(nx, ny, nz);
    this.uv.push(u, v);
    this.color.push(c.r * tone, c.g * tone, c.b * tone);
    return this.position.length / 3 - 1;
  }
  quad(a, b, c, d) {
    this.index.push(a, b, d, b, c, d);
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [key, n] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['color', 3],
    ]) {
      g.setAttribute(key, new T.Float32BufferAttribute(this[key], n));
    }
    if (this.anchor) g.setAttribute('sprayAnchor', new T.Float32BufferAttribute(this.anchor, 4));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
  build(parent, material, shadow = true) {
    if (!this.index.length) return;
    return createMesh(parent, this.geometry(), material, shadow, true);
  }
  // Tubes have arc-length texture coordinates, a gently corrugated surface
  // and a continuous transported frame along the centreline.
  tube(points, segments, tint, options = {}) {
    const { moss = false, scale = 1, rough = 0.042, seed = 0, cap = false } = options;
    const stride = segments + 1;
    let length = 0,
      center,
      radial;
    const previous = vec(),
      p = vec(),
      next = vec(),
      tangent = vec(),
      binormal = vec();
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      p.copy(point);
      previous.copy(points[Math.max(0, i - 1)]);
      next.copy(points[Math.min(points.length - 1, i + 1)]);
      length += p.distanceTo(previous);
      tangent.subVectors(next, previous).normalize();
      if (!i) {
        const axis = Math.abs(tangent.y) > 0.89 ? vec(1, 0, 0) : UP.clone();
        radial = axis.addScaledVector(tangent, -axis.dot(tangent)).normalize();
      } else radial.addScaledVector(tangent, -radial.dot(tangent)).normalize();
      binormal.crossVectors(tangent, radial);
      const arc = moss ? 1.13 + 0.18 * Math.sin(seed + length * 2.7) : Math.PI;
      const offset = moss ? 0.13 * Math.sin(seed * 17 + length * 3.1) : 0;
      for (let j = 0; j <= segments; j++) {
        const f = j / segments,
          a = (2 * f - 1) * arc + offset;
        const cs = Math.cos(a),
          sn = Math.sin(a);
        const nx = radial.x * cs + binormal.x * sn,
          ny = radial.y * cs + binormal.y * sn,
          nz = radial.z * cs + binormal.z * sn;
        const ridge =
          0.62 * Math.sin(5 * a + seed + length * 0.29) + 0.38 * Math.cos(9 * a + seed * 3 - length * 0.4);
        const r = point.r * (1 + rough * ridge) + (moss ? 0.012 + 0.022 * Math.sin(Math.PI * f) : 0);
        const shade =
          (point.tint ?? 1) * (0.93 + 0.07 * ridge) * (moss ? 0.75 + 0.33 * Math.sin(Math.PI * f) : 1);
        const v = length / (3.5 * scale);
        const u = f * Math.max(1, Math.round(((points[0].r + 0.05) * (moss ? 1.24 : 3.2)) / scale));
        const k = this.vertex(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, u, v, tint, shade);
        if (i && j) this.quad(k - stride - 1, k - stride, k, k - 1);
        if (i === points.length - 1 && j === 0) center = k;
      }
    }
    if (cap) for (let k = 1; k < segments - 1; k++) this.index.push(center, center + k, center + k + 1);
  }
  // A cutout leaf spray oriented around a branch, with a soft canopy normal.
  spray(x, y, z, w, h, angle, tilt, tint, light = 1) {
    const a = Math.sin(angle),
      b = Math.cos(angle);
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    const ux = b * w * 0.5,
      uz = a * w * 0.5,
      vx = -a * c * h * 0.5,
      vy = s * h * 0.5,
      vz = b * c * h * 0.5;
    const k = this.vertex(
      x - ux - vx,
      y - vy,
      z - uz - vz,
      -0.3 * b,
      0.94,
      -0.3 * a,
      0,
      0,
      tint,
      light * 0.77,
    );
    this.vertex(x + ux - vx, y - vy, z + uz - vz, 0.3 * b, 0.94, 0.3 * a, 1, 0, tint, light * 0.88);
    this.vertex(x + ux + vx, y + vy, z + uz + vz, 0.39 * b, 0.92, 0.39 * a, 1, 1, tint, light * 1.14);
    this.vertex(x - ux + vx, y + vy, z - uz + vz, -0.39 * b, 0.92, -0.39 * a, 0, 1, tint, light);
    if (this.anchor) {
      const radius = Math.hypot(w, h) * 0.5;
      for (let i = 0; i < 4; i++) this.anchor.push(x, y, z, radius);
    }
    this.quad(k, k + 1, k + 2, k + 3);
  }
}

export function instances(parent, geometry, material, list, shadow = true) {
  if (!list.length) return;
  const mesh = new T.InstancedMesh(geometry, material, list.length);
  const object = new T.Object3D();
  list.forEach((v, i) => {
    object.position.set(v.x, v.y, v.z);
    object.scale.set(v.w ?? v.size, v.h ?? v.size, v.d ?? v.size);
    object.rotation.set(v.ax || 0, v.ay || 0, v.az || 0, 'YXZ');
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
    if (v.tint) mesh.setColorAt(i, v.tint);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

export function freeGroup(group) {
  group.removeFromParent();
  group.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.userData.own) o.geometry?.dispose();
    if (o.userData.ownMaterial) o.material.dispose();
  });
}

function unpack(buffer) {
  const headerSize = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize)));
  const models = {};
  for (const [key, [offset, count, triangles, weightOffset]] of Object.entries(header)) {
    const start = 4 + headerSize + offset;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(buffer, start, count * 3), 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(buffer, start + 12 * count, triangles * 3), 1));
    if (weightOffset)
      g.setAttribute(
        'weight',
        new T.BufferAttribute(new Uint8Array(buffer, 4 + headerSize + weightOffset, count), 1, true),
      );
    g.computeVertexNormals();
    g.computeBoundingSphere();
    models[key] = g;
  }
  return models;
}

function assemble(source, parts, scale = 1) {
  const out = new Batch();
  for (const [name, base, shade] of parts) {
    const g = source[name],
      p = g.attributes.position,
      n = g.attributes.normal;
    const start = out.position.length / 3;
    const c = color(base);
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j);
      const brightness = shade ? shade(x, y, z, j, g.attributes.weight?.getX(j)) : 1;
      out.vertex(x * scale, y * scale, z * scale, n.getX(j), n.getY(j), n.getZ(j), 0, 0, c, brightness);
    }
    for (const index of g.index.array) out.index.push(index + start);
  }
  return out.geometry();
}

function stone(standing) {
  const shape = new T.IcosahedronGeometry(1, standing ? 3 : 2);
  const pos = shape.attributes.position,
    array = [];
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const noise =
      0.06 * Math.sin(x * 6 - z * 8) * Math.cos(y * 7 + x * 3) + 0.052 * Math.sin(13 * y + 3 * x + z * 2);
    const k = 1 + noise;
    const side = standing ? Math.pow(Math.max(0.003, 1 - y * y), -0.375) : 1;
    pos.setXYZ(i, x * k * side, y * (1 + noise * 0.36), z * k * side);
    const moss = clamp(2.4 * (y - 0.52 + noise * 5), 0, 1);
    const c = color(0x938a7a)
      .lerp(color(0x708332), moss)
      .multiplyScalar((0.73 + 0.26 * y) * (1 + noise * 1.7));
    array.push(c.r, c.g, c.b);
  }
  shape.setAttribute('color', new T.Float32BufferAttribute(array, 3));
  shape.computeVertexNormals();
  return shape;
}

function blockGeometry() {
  const profile = [
    [0, 0],
    [0.74, 0],
    [0.937, 0.04],
    [0.992, 0.12],
    [1, 0.81],
    [0.957, 0.924],
    [0.87, 0.99],
    [0.65, 1],
    [0, 1],
  ];
  const g = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    13,
  );
  const a = g.attributes.position,
    c = [];
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    const k = 1 + 0.025 * Math.cos(x * 13 + z * 2 + y * 2.7) + 0.043 * Math.sin(z * 12 - 3 * x);
    a.setXYZ(i, x * k, y + 0.028 * Math.sin((x + z) * 3), z * k);
    const green = clamp(0.65 * Math.sin(x * 5 - z * 4.5 + 9 * y) + 0.72 * y, 0, 1);
    const tone = color(0xfde5c7)
      .lerp(color(0x99ac58), green * 0.71)
      .multiplyScalar(0.53 + 0.59 * y);
    c.push(tone.r, tone.g, tone.b);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}

function granite(texture) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.89 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uStone = { value: texture.granite };
    shader.uniforms.uLichen = { value: texture.moss };
    shader.uniforms.uSplit = { value: texture['granite-n'] };
    shader.vertexShader =
      'varying vec3 vCrag, vSlope;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        [
          '#include <begin_vertex>',
          'vCrag=(instanceMatrix*vec4(position,1.)).xyz;',
          'vSlope=mat3(instanceMatrix)*normal;',
        ].join('\n'),
      );
    shader.fragmentShader =
      'varying vec3 vCrag, vSlope; uniform sampler2D uStone,uLichen,uSplit;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          [
            'vec3 pStone=vCrag*.45;',
            'vec3 wStone=pow(abs(normalize(vSlope)),vec3(3.));',
            'wStone/=max(.001,wStone.x+wStone.y+wStone.z);',
            'vec3 stone=texture2D(uStone,pStone.zy).rgb*wStone.x+texture2D(uStone,pStone.xz).rgb*wStone.y+texture2D(uStone,pStone.xy).rgb*wStone.z;',
            'float spotDensity=texture2D(uLichen,pStone.xy+pStone.zy*.53).r;',
            'float mossMix=smoothstep(.22,.58,.67*spotDensity+.56*normalize(vSlope).y);',
            'vec3 cover=texture2D(uLichen,pStone.xz*1.7+pStone.zy*1.06).rgb;',
            'diffuseColor.rgb*=mix(stone*1.82,cover*vec3(.69,.93,.58),mossMix);',
          ].join('\n'),
        )
        .replace(
          '#include <normal_fragment_maps>',
          [
            'vec3 bump=texture2D(uSplit,pStone.zy).rgb*wStone.x+texture2D(uSplit,pStone.xz).rgb*wStone.y+texture2D(uSplit,pStone.xy).rgb*wStone.z;',
            'normal=normalize(normal+.68*(bump*2.-1.));',
          ].join('\n'),
        );
  };
  return mat;
}

export function softTexture(power = 2.1) {
  const size = 96,
    rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      rgba.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d * d) ** power)], 4 * (y * size + x));
    }
  const texture = new T.DataTexture(rgba, size, size);
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function wind(mat, clock, amount, sprays = false) {
  mat.customProgramCacheKey = () => 'wind-' + amount + '-' + sprays;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uForestTime = clock;
    shader.uniforms.uBreeze = { value: amount };
    shader.vertexShader =
      'uniform float uForestTime, uBreeze;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
          vec2 sway=position.xz;
          #ifdef USE_INSTANCING
            sway+=instanceMatrix[3].xz;
          #endif
          float gust=sin(sway.x*.83+sway.y*.46+uForestTime*1.21)+.38*sin(sway.y*1.23-uForestTime*1.84);
          transformed.xz+=vec2(1.,.51)*gust*uBreeze*uv.y;`,
      );
    // Pull whole sprays in towards their twigs as the player brushes past.
    // Clipping individual pixels leaves floating tips in front of the eyes.
    if (sprays) {
      shader.vertexShader =
        'attribute vec4 sprayAnchor;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `float room=distance(cameraPosition,sprayAnchor.xyz)-.61;
         float spread=clamp(room/(sprayAnchor.w+.16),0.,1.);
         transformed=mix(sprayAnchor.xyz,transformed,spread);
         #include <project_vertex>`,
        );
    }
  };
  return mat;
}

// Thin leaves scatter direct light through the lower face. Use the
// shadowed light from Three's lighting pass, including the neighbours
// above each blade. A narrow, waxy reflection breaks up the silhouette.
function backlight(material, transmission, gloss, ageing = false) {
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => 'thin-' + transmission + '-' + gloss + '-' + ageing + '-' + key;
  material.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer);
    if (ageing) {
      // The top half of the source atlas contains the dry oak leaves.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
          #include <roughnessmap_fragment>
          float dry=step(.5,vMapUv.y);
          float vein=texture2D(bumpMap,vBumpMapUv).r;
          roughnessFactor=mix(.397,.648,dry);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.923,.837,.794),dry);
          diffuseColor.rgb*=.972+vein*.106;
        `,
      );
    }
    const code = `
      #if NUM_SUN_LIGHTS > 0
        vec3 sunDirection=directLight.direction;
        vec3 sunRadiance=directLight.color;
        vec3 toEye=normalize(vViewPosition);
        vec3 surface=faceforward(normal,-toEye,normal);
        float nDl=dot(surface,sunDirection);
        float toward=clamp(dot(sunDirection,-toEye),0.,1.);
        float transmitted=max(0.,(.14-nDl)*.865)*(.42+.64*toward*toward);
        vec3 chlorophyll=diffuseColor.rgb*vec3(1.19,1.06,.53);
        ${ageing ? 'transmitted*=(1.-dry*.46)*(1.08-.49*vein);' : ''}
        outgoingLight+=TRANSMISSION*sunRadiance*chlorophyll*transmitted;
        vec3 h=normalize(toEye+sunDirection);
        float glint=pow(max(0.,dot(surface,h)),57.);
        float edge=pow(1.-clamp(dot(surface,toEye),0.,1.),4.);
        ${ageing ? 'glint*=1.-.61*dry;' : ''}
        outgoingLight+=GLOSS*sunRadiance*glint*(.033+.17*edge);
      #endif
      #include <opaque_fragment>
    `
      .replace('TRANSMISSION', transmission.toFixed(3))
      .replace('GLOSS', gloss.toFixed(3));
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', code);
  };
  return material;
}

// Project the original oak leaf silhouettes along the light direction.
// Two soft layers break up the diffuse light reaching the forest floor,
// independent of the high-resolution shadow map used for nearby geometry.
function canopyLight(material, silhouette, clock, flexible) {
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => (flexible ? 'flexible-' : 'understory-') + key;
  material.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer);
    shader.uniforms.uBranches = { value: silhouette };
    shader.uniforms.uSunTime = clock;
    const varying = 'varying vec3 vForestPosition;\n';
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        [
          '#include <project_vertex>',
          'vec4 woodPoint = vec4(transformed, 1.);',
          '#ifdef USE_INSTANCING',
          'woodPoint = instanceMatrix * woodPoint;',
          '#endif',
          'vForestPosition = (modelMatrix * woodPoint).xyz;',
          // Push nearby stems aside so broad leaves cannot intersect the eye.
          flexible
            ? [
                'vec3 toEye = vForestPosition - cameraPosition;',
                'float flex = 1. - smoothstep(.08, .55, length(toEye));',
                'vForestPosition.y -= flex * .21;',
                'vForestPosition.xz += toEye.xz * (.67 * flex);',
                'mvPosition = viewMatrix * vec4(vForestPosition, 1.);',
                'gl_Position = projectionMatrix * mvPosition;',
              ].join('\n')
            : '',
        ].join('\n'),
      );
    shader.fragmentShader =
      varying +
      'uniform sampler2D uBranches; uniform float uSunTime;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        [
          '#if NUM_SUN_LIGHTS > 0',
          'vec2 proj = vForestPosition.xz + vForestPosition.y * vec2(1.126, 1.608);',
          'float gust = .041 * sin(uSunTime * .68 + proj.x * .85) + .022 * sin(uSunTime * 1.52 + proj.y * 1.37);',
          'vec2 sunUV = proj * .107;',
          'float upper = texture2D(uBranches, sunUV + gust * .158, 3.2).a;',
          'float lower = texture2D(uBranches, mat2(.96,-1.3,1.3,.96) * sunUV + .31 - gust * .103, 2.45).a;',
          'float rays = 1. - smoothstep(.16, .86, upper + lower * 1.24);',
          'float incidence = clamp(dot(normal, sunLights[0].direction), 0., 1.);',
          'float nearGround = 1. - smoothstep(7., 17., vForestPosition.y);',
          'float fill = (nearGround * .34 + .07) * (incidence * .84 + .018);',
          'outgoingLight *= mix(vec3(.76,.814,.92),vec3(1.),rays);',
          'outgoingLight += diffuseColor.rgb * vec3(1.,.80,.48) * fill * rays;',
          // Specular sky and forest fill reach the cache only through the mouth.
          'float nest=1.-smoothstep(.85,1.28,length((vForestPosition-vec3(0.,13.14,-.94))*vec3(1.,1.02,.742)));',
          'vec3 entrance=mat3(viewMatrix)*(vec3(.01,13.4,-2.16)-vForestPosition);',
          'float portal=max(0.,dot(normal,normalize(entrance)))/(.38+dot(entrance,entrance));',
          'outgoingLight=mix(outgoingLight,outgoingLight*vec3(.194,.134,.101)+diffuseColor.rgb*vec3(.64,.53,.42)*portal,nest);',
          '#endif',
          '#include <opaque_fragment>',
        ].join('\n'),
      );
  };
  return material;
}

export async function makeArt(renderer, clock) {
  const loader = new T.TextureLoader();
  const texture = {};
  async function load(name) {
    const t = await loader.loadAsync('textures/' + name + '.webp');
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = Math.min(
      renderer.capabilities.getMaxAnisotropy(),
      name === 'bark' || name === 'moss' ? 8 : 4,
    );
    const light = name === 'sky' || name === 'heartwood' || name === 'bedding';
    if (light) t.wrapT = T.ClampToEdgeWrapping;
    else if (!name.endsWith('-n') && name !== 'veins') t.colorSpace = T.SRGBColorSpace;
    texture[name] = t;
  }
  const [shapes] = await Promise.all([
    fetch('models/forest.bin')
      .then((r) => {
        if (!r.ok) throw Error('Missing mesh data');
        return r.arrayBuffer();
      })
      .then(unpack),
    ...[
      'sky',
      'heartwood',
      'bedding',
      'granite',
      'granite-n',
      'needles',
      'blades',
      'veins',
      'earth-n',
      'tufts',
      'canopy',
      'bark',
      'bark-n',
      'moss',
      'moss-n',
      'earth',
      'oak-leaf',
    ].map(load),
  ]);
  const lambert = (opts) => new T.MeshLambertMaterial(opts);
  const options = { vertexColors: true };
  const both = { vertexColors: true, side: T.DoubleSide };
  const ground = new T.MeshStandardMaterial({
    ...options,
    map: texture.earth,
    normalMap: texture['earth-n'],
    roughness: 0.96,
    normalScale: new T.Vector2(0.58, 0.58),
  });
  ground.onBeforeCompile = (shader) => {
    shader.uniforms.tMoss = { value: texture.moss };
    shader.uniforms.tFuzz = { value: texture['moss-n'] };
    shader.vertexShader =
      'attribute float carpet; varying float vCarpet;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarpet=carpet;');
    shader.fragmentShader =
      'uniform sampler2D tMoss,tFuzz; varying float vCarpet;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          [
            'vec3 earth=texture2D(map,vMapUv).rgb;',
            'vec3 moss=texture2D(tMoss,vMapUv*1.27).rgb;',
            'float patchiness=smoothstep(.43,.88,vCarpet+.87*moss.g-.19);',
            'diffuseColor.rgb*=mix(earth*1.63,moss*vec3(.69,.85,.67),patchiness);',
          ].join('\n'),
        )
        .replace(
          '#include <normal_fragment_maps>',
          [
            'vec3 mapN=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(tFuzz,vNormalMapUv*1.27).xyz,patchiness)*2.-1.;',
            'mapN.xy*=normalScale; normal=normalize(tbn*mapN);',
          ].join('\n'),
        );
  };
  const bark = new T.MeshStandardMaterial({
    ...options,
    map: texture.bark,
    normalMap: texture['bark-n'],
    normalScale: new T.Vector2(0.74, 0.74),
    roughness: 0.93,
  });
  const moss = new T.MeshStandardMaterial({
    ...options,
    map: texture.moss,
    normalMap: texture['moss-n'],
    normalScale: new T.Vector2(0.55, 0.55),
    roughness: 1,
  });
  const foliage = wind(lambert({ ...both, map: texture.canopy, alphaTest: 0.386 }), clock, 0.05, true);
  // A thin leaf transmits light to the lower face.
  const tweak = foliage.onBeforeCompile;
  foliage.onBeforeCompile = (shader) => {
    tweak(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;',
      )
      .replace(
        '#include <opaque_fragment>',
        ['outgoingLight+=diffuseColor.rgb*vec3(.059,.076,.036);', '#include <opaque_fragment>'].join('\n'),
      );
  };
  const leafSkin = backlight(
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      map: texture.blades,
      bumpMap: texture.veins,
      bumpScale: 0.0032,
      roughness: 0.39,
    }),
    0.348,
    1.24,
    true,
  );
  const leaflets = backlight(
    wind(lambert({ ...both, map: texture['oak-leaf'], alphaTest: 0.39 }), clock, 0.022),
    0.252,
    0.74,
  );
  const twigBark = lambert({ map: texture.bark, color: 0xbb9276, side: T.DoubleSide });
  const needle = wind(lambert({ ...both, map: texture.needles, alphaTest: 0.32 }), clock, 0.076, true);
  const stoneSkin = granite(texture),
    masonry = blockGeometry();
  const tufts = wind(lambert({ ...both, map: texture.tufts, alphaTest: 0.39 }), clock, 0.024);
  const grass = wind(lambert({ ...both }), clock, 0.039);
  // Fibres sit on the oriented bark. Both sides of a tiny blade share
  // its tuft's normal, plus forward scattering at the bright tips.
  const filaments = lambert(both);
  filaments.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;',
      )
      .replace(
        '#include <opaque_fragment>',
        `
        #if NUM_SUN_LIGHTS > 0
          vec3 V=normalize(vViewPosition);
          float back=pow(max(0.,dot(-V,directLight.direction)),1.6);
          float edge=pow(1.-clamp(dot(normal,V),0.,1.),2.);
          outgoingLight += diffuseColor.rgb*(vec3(.077,.115,.033)+
            directLight.color*(.022+back*(.046+.108*edge))*vec3(1.,.945,.61));
        #endif
        #include <opaque_fragment>`,
      );
  };
  const petals = backlight(wind(lambert(both), clock, 0.128), 0.189, 0.393);
  const sprouts = backlight(lambert(both), 0.253, 0.94);
  const fallen = lambert({ ...both, map: texture['oak-leaf'], alphaTest: 0.51 });
  backlight(fallen, 0.28, 1.04);
  backlight(tufts, 0.16, 0.44);
  backlight(grass, 0.16, 0.37);
  const rock = stone(false),
    pillar = stone(true);
  const acorn = assemble(
    shapes,
    [
      ['nut', 0xe18628, (x, y, z) => 0.84 + 0.19 * Math.sin(Math.atan2(x, z) * 24) + y * 16],
      ['cup', 0x945126, (x, y) => 0.83 + 0.24 * Math.cos(1120 * y)],
      ['stalk', 0x673c1b],
    ],
    12,
  );
  const golden = assemble(
    shapes,
    [
      ['nut', 0xffdf62],
      ['cup', 0xffac20],
      ['stalk', 0xffba39],
    ],
    16,
  );
  const mushroom = assemble(
    shapes,
    [
      ['acap', 0xe34016, (x, y) => clamp(0.65 + (y - 0.081) * 28, 0.6, 1.3)],
      ['awart', 0xffebc9],
      ['agill', 0xd1ae8d],
      ['astem', 0xf3dbba, (x, y) => 0.45 + y * 6],
    ],
    10,
  );
  const fern = assemble(shapes, [
    ['frond', 0x7dba32, (x, y, z) => 0.38 + 1.55 * y + 0.14 * Math.cos(235 * z)],
  ]);
  const fruit = assemble(shapes, [
    [
      'full_nut',
      0x945323,
      (x, y, z) => {
        const theta = Math.atan2(x, z);
        const streak =
          0.17 * Math.sin(theta * 63 + 0.58 * Math.sin(y * 320)) +
          0.11 * Math.sin(theta * 93 + y * 120) +
          0.13 * Math.sin(theta * 16 + y * 70);
        return (0.93 + streak + Math.min(1, y * 72) * 0.32) * (y < 0.003 ? 0.62 : 1);
      },
    ],
    [
      'full_cup',
      0xa48d68,
      (x, y, z, j, w) => (0.155 + w * 1.14) * (0.86 + 0.16 * Math.sin(x * 7643 - z * 8211)),
    ],
    ['full_stalk', 0x715432],
  ]);
  const shell = new T.MeshStandardMaterial({ ...both, roughness: 0.41 });
  shell.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(.28,.83,step(.49,diffuseColor.g/max(.0001,diffuseColor.r)));',
      )
      .replace(
        '#include <opaque_fragment>',
        `
      #if NUM_SUN_LIGHTS > 0
        float peel=1.-smoothstep(.36,.54,diffuseColor.g/max(.0001,diffuseColor.r));
        vec3 viewDir=normalize(vViewPosition);
        vec3 env=reflect(-viewDir,normal);
        float sky=smoothstep(.21,.89,env.y);
        float fresnel=pow(1.-clamp(dot(viewDir,normal),0.,1.),4.);
        float gleam=pow(max(0.,dot(env,directLight.direction)),67.);
        outgoingLight+=directLight.color*(.004+.28*peel)*gleam;
        outgoingLight+=vec3(.16,.224,.32)*(.03+.14*peel)*sky;
        outgoingLight+=directLight.color*(.003+.015*peel)*fresnel*max(0.,dot(directLight.direction,normal));
      #endif
      #include <opaque_fragment>`,
      );
  };
  for (const surface of [
    ground,
    grass,
    leafSkin,
    tufts,
    moss,
    bark,
    fallen,
    sprouts,
    stoneSkin,
    shell,
    petals,
  ])
    canopyLight(surface, texture.canopy, clock, [sprouts, grass, tufts, leafSkin, petals].includes(surface));
  return {
    texture,
    stoneSkin,
    masonry,
    needle,
    leafSkin,
    leaflets,
    twigBark,
    tufts,
    ground,
    bark,
    moss,
    foliage,
    grass,
    filaments,
    petals,
    fallen,
    sprouts,
    rock,
    pillar,
    acorn,
    golden,
    mushroom,
    fern,
    fruit,
    barkFar: lambert({ ...options, map: texture.bark }),
    mossFar: lambert({ ...options, map: texture.moss }),
    solid: new T.MeshStandardMaterial({ ...both, roughness: 0.84 }),
    hull: new T.MeshStandardMaterial({ ...options, roughness: 0.93 }),
    shell,
    soft: softTexture(),
    glow: softTexture(3.9),
  };
}
