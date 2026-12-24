// The cavity in src/geo_hero.py already contains the mask for the callus,
// the freshly gnawed rim and the soft inner wood. Sample the fibres in
// object space as in src/mats.py, so they run vertically up the tree.
import * as T from 'three';
import { random } from './world.js';

function woodGrain() {
  const n = 64;
  const noise = random(53711);
  const bytes = Uint8Array.from({ length: n * n * n }, () => noise() * 256);
  const t = new T.Data3DTexture(bytes, n, n, n);
  t.format = T.RedFormat;
  t.minFilter = t.magFilter = T.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const varying = 'varying float interior; varying vec3 timber, indirectWood; varying vec2 uvWood;\n';
const helpers = `
  uniform highp sampler3D grainField;
  uniform sampler2D uCavitySky;
  float noiseWood(vec3 p){
    vec3 f=fract(p);
    return texture(grainField,(floor(p)+f*f*(3.-2.*f)+.5)/64.).r;
  }
  float grainWood(vec3 p){
    return .46*noiseWood(p)+.29*noiseWood(p*2.08+15.2)
          +.16*noiseWood(p*4.11-7.5)+.09*noiseWood(p*8.46+31.);
  }
  vec3 ridge(vec3 p,vec3 n,float r){
    vec3 dx=dFdx(p),dy=dFdy(p);
    vec3 a=cross(dy,n),b=cross(n,dx);
    float det=dot(dx,a);
    vec3 slope=dFdx(r)*a+dFdy(r)*b;
    return normalize(max(abs(det),1.e-9)*n-sign(det)*slope);
  }
`;

const colour = `
  vec3 wood=vec3(-timber.z,-timber.x,timber.y-13.4)*.125;
  float fib=.68*grainWood(wood*vec3(170.,170.,15.))+
            .32*grainWood(wood*vec3(640.,640.,60.));
  float split=.20+.80*smoothstep(.373,.493,grainWood(wood*vec3(74.,74.,9.)));
  float gr=grainWood(wood*420.);
  float bl=grainWood(wood*26.);
  vec3 callus=mix(vec3(.060,.047,.034),vec3(.225,.180,.125),fib);
  callus=mix(callus,mix(vec3(.03,.045,.01),vec3(.12,.15,.04),gr),
    smoothstep(.46,.69,grainWood(wood*38.)));
  vec3 rim=mix(vec3(.20,.105,.048),vec3(.44,.275,.145),fib);
  vec3 core=mix(vec3(.036,.020,.011),vec3(.175,.098,.050),fib);
  core*=split*(1.-.45*smoothstep(.45,.65,bl));
  float k=interior+(bl-.5)*.25;
  vec3 pigment=mix(callus,rim,smoothstep(.02,.18,k));
  pigment=mix(pigment,core,smoothstep(.55,.98,k));
  diffuseColor.rgb*=pigment*(.7+.5*smoothstep(.3,.7,gr));
  float relief=.023*fib+.0048*gr;
`;

const bedding = `
  vec3 wood=vec3(-timber.z,-timber.x,timber.y-13.4)*.125;
  float k=grainWood(wood*90.);
  float fib=mix(grainWood(wood*vec3(430.,130.,300.)),
      grainWood(wood*vec3(110.,420.,300.)),smoothstep(.42,.58,k));
  float gr=grainWood(wood*900.);
  vec3 shreds=mix(vec3(.020,.012,.007),vec3(.165,.100,.054),smoothstep(.32,.68,fib));
  diffuseColor.rgb*=shreds*(.75+.48*smoothstep(.3,.7,gr));
  float relief=.027*fib+.0062*gr;
`;

const rebound = `
  // The ellipse of skylight entering the hole, integrated on the
  // original 420x420 mesh. Keep the sun fully shadowable at runtime.
  vec3 indirectSky=texture2D(uCavitySky,uvWood).rgb;
  indirectSky*=indirectSky;
  indirectSky*=indirectSky;
  float ao=smoothstep(.19,.96,indirectWood.b);
  vec3 bounce=vec3(1.,.727,.491)*(.009+3.99*indirectWood.g);
  outgoingLight=(outgoingLight-reflectedLight.indirectDiffuse)*(.55+.45*ao)+
    indirectSky*1.98+diffuseColor.rgb*bounce*(.17+.83*ao);
  #include <opaque_fragment>
`;

export function hollowMaterial(skylight, bed = false) {
  const coords = bed ? '(uv+vec2(.135,.378))/vec2(.918,.756)' : 'uv*vec2(1.,1.25)';
  const surface = new T.MeshStandardMaterial({ roughness: bed ? 0.91 : 0.82, side: T.DoubleSide });
  surface.shadowSide = T.DoubleSide;
  surface.customProgramCacheKey = () => (bed ? 'bedding' : 'hollow');
  const grain = woodGrain();
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.grainField = { value: grain };
    shader.uniforms.uCavitySky = { value: skylight };
    shader.vertexShader =
      varying +
      'attribute float weight; attribute vec3 indirect;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ninterior=weight;timber=position;indirectWood=indirect*indirect;uvWood=' +
          coords +
          ';',
      );
    shader.fragmentShader =
      varying +
      helpers +
      shader.fragmentShader
        .replace('#include <map_fragment>', bed ? bedding : colour)
        .replace('#include <normal_fragment_maps>', 'normal=ridge(-vViewPosition,normal,relief);')
        .replace('#include <opaque_fragment>', rebound);
  };
  return surface;
}
