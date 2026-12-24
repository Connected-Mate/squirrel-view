import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { WATER, riverDistance, clamp, smooth } from './world.js';

const vertexShader = `
  uniform mat4 textureMatrix;
  varying vec4 projected;
  varying vec3 world;
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    projected=textureMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

const fragmentShader = `
  uniform float seconds, reflection;
  uniform vec3 sunlight;
  uniform highp sampler2DShadow shadowAtlas;
  uniform mat4 nearSun,farSun;
  uniform vec4 rings[4];
  uniform sampler2D tDiffuse;
  varying vec4 projected;
  varying vec3 world;
  float hash(vec2 p){
    vec3 n=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    n+=dot(n,n.yzx+19.19);
    return fract((n.x+n.y)*n.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    vec2 u=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
  float profile(vec2 p){
    float t=seconds;
    vec2 a=p*vec2(1.7,4.7);
    vec2 b=mat2(.93,.38,-.38,.93)*p*vec2(4.,11.);
    float large=noise(a-vec2(t*.54,t*.17));
    float small=noise(b+vec2(t*.66,t*.29)+large*.83);
    float broad=.74*sin(a.y+noise(p*.6)*5.5+t*1.65)+large;
    return broad*.38+.29*small+.12*noise(b*1.9-t*.6);
  }
  void main(){
    vec2 p=world.xz;
    float t=seconds;
    vec3 eye=normalize(cameraPosition-world);
    float len=distance(cameraPosition,world);
    float w=profile(p);
    vec2 n=vec2(w-profile(p+vec2(.037,0.)),w-profile(p+vec2(0.,.037)));
    float foam=0.;
    for(int i=0;i<4;i++){
      vec4 ring=rings[i];
      float age=seconds-ring.z;
      vec2 diff=p-ring.xy;
      float r=length(diff),f=r-age*1.63;
      float force=exp(-19.*f*f-1.42*age)*ring.w;
      n+=.24*(diff/(r+.04))*sin(38.*f)*force;
      foam+=smoothstep(.72,1.,cos(f*39.))*force;
    }
    vec3 normal=normalize(vec3(n.x,.87,n.y));
    float fresnel=.14+.84*pow(1.-clamp(dot(normal,eye),0.,1.),3.);
    vec3 dir=reflect(-eye,normal);
    vec2 perturbation=vec2(n.x,n.y)*mix(.027,.15,smoothstep(.04,.66,eye.y));
    vec3 horizon=mix(vec3(.24,.337,.282),vec3(.42,.65,.82),clamp(dir.y,0.,1.));
    vec3 sky=horizon;
    if(reflection>.01){
      vec2 uv=projected.xy/projected.w+perturbation;
      vec3 mirror=texture2D(tDiffuse,clamp(uv,.002,.998)).rgb;
      float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
      sky=mix(horizon,mirror*vec3(.92,.98,1.),smoothstep(.0,.05,edge)*reflection);
    }
    float d=p.y+24.-6.8*sin(p.x*.053+.4)-2.7*sin(p.x*.136+.53)-8.5*sin(p.x*.025);
    float bank=abs(d-188.*floor(d/188.+.5))-3.2-.8*sin(p.x*.092+.5)-.26*cos(p.x*.32);
    float shoal=smoothstep(-1.41,.2,bank);
    vec3 bottom=mix(vec3(.021,.116,.093),vec3(.093,.134,.072),shoal);
    // The trees which break up a shaft also shade the moving water.
    vec3 closeCoord=(nearSun*vec4(world,1.)).xyz;
    vec3 farCoord=(farSun*vec4(world,1.)).xyz;
    vec3 lightUV=len<6.?closeCoord:farCoord;
    float lit=texture(shadowAtlas,lightUV-vec3(0.,0.,.00005));
    lit=mix(lit,.46,smoothstep(29.,41.,len));
    bottom*=mix(vec3(.48,.54,.67),vec3(1.46,1.29,1.03),lit);
    float alignment=max(0.,dot(dir,sunlight));
    float sun=lit*(.64*pow(alignment,190.)+3.89*pow(alignment,1330.));
    float gleam=smoothstep(.9,1.,sin(w*7.+t*.55))*(.4+noise(p*6.));
    vec3 river=mix(bottom*(.93+w*.32),sky,fresnel);
    river+=vec3(1.,.86,.64)*(sun*5.2+.019*gleam*lit)+vec3(.29,.41,.39)*foam;
    gl_FragColor=vec4(mix(river,vec3(.46,.51,.49),smoothstep(25.,80.,len)),.945-.31*shoal);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Stream {
  constructor(scene, small, sun, light) {
    const uniforms = {
      tDiffuse: { value: null },
      textureMatrix: { value: new T.Matrix4() },
      color: { value: null },
      seconds: { value: 0 },
      reflection: { value: 0 },
      sunlight: { value: sun },
      shadowAtlas: { value: null },
      nearSun: { value: null },
      farSun: { value: null },
      rings: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, -12, 0)) },
    };
    const resolution = small ? 384 : 768;
    this.object = new Reflector(new T.PlaneGeometry(230, 230), {
      clipBias: 0.0006,
      textureWidth: resolution,
      textureHeight: resolution,
      multisample: 0,
      shader: { uniforms, vertexShader, fragmentShader, name: 'Stream' },
    });
    this.object.rotation.x = -Math.PI * 0.5;
    this.object.material.transparent = true;
    this.object.material.depthWrite = true;
    this.object.renderOrder = 2;
    this.uniforms = this.object.material.uniforms;
    this.nextDrop = 0;
    this.nextRing = 0;
    this.reflection = false;
    const render = this.object.onBeforeRender.bind(this.object);
    this.uniforms.nearSun.value = light.shadow.getMatrix(0);
    this.uniforms.farSun.value = light.shadow.getMatrix(1);
    this.object.onBeforeRender = (renderer, target, camera) => {
      this.uniforms.shadowAtlas.value = light.shadow.map.depthTexture;
      if (!this.reflection) return;
      // The reflected camera sees trees but never the first-person rig.
      this.object.getReflectionCamera(camera).layers.set(0);
      render(renderer, target, camera);
    };
    scene.add(this.object);
  }
  update(p, time, enabled) {
    const d = Math.max(0, riverDistance(p.x, p.z));
    this.object.position.set(p.x, WATER, p.z);
    const strength = enabled
      ? smooth(19, 9, d) * smooth(9, 4, p.y - WATER) * (1 - smooth(0.37, 0.84, -p.pitch))
      : 0;
    this.reflection = strength > 0.01;
    const u = this.uniforms;
    u.reflection.value = strength;
    u.seconds.value = time;
    if (p.water && time > this.nextDrop) {
      const size = clamp(0.17 + 0.16 * p.speed + p.impact * 0.63, 0, 1.28);
      u.rings.value[this.nextRing++ % 4].set(p.x, p.z, time, size);
      this.nextDrop = time + (p.speed > 0.31 ? 0.25 : 1.04);
    }
  }
}
