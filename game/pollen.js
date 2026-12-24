import * as T from 'three';
import { random } from './world.js';

// Two populations share a single draw. Grains in the hollow are anchored
// to the oak. The outside field repeats with a soft boundary as we run.
const vertexShader = `
  uniform mat4 worldToSun;
  uniform highp sampler2DShadow occluders;
  uniform float seconds, heightPx, inside;
  uniform vec3 sunlight;
  attribute vec4 grain;
  varying float radiance;
  varying float focus;
  void main(){
    float phase=grain.x*6.283185;
    float t=seconds*(.41+grain.y*.58);
    bool home=grain.w>.5;
    vec3 p=position;
    vec3 drift=vec3(sin(phase+.49*t),cos(t+phase*.56),sin(.62*t+8.1*grain.z));
    float size=grain.z*grain.z;
    float weight=1.;
    if(home){
      p+=drift*.056;
      vec2 hole=p.xy+sunlight.xy*((-2.18-p.z)/sunlight.z)-vec2(.0,13.4);
      weight=inside*(1.-smoothstep(.77,1.14,length(hole/vec2(.339,.413))));
    }else{
      vec3 box=vec3(19.,11.,19.);
      p+=box*floor((cameraPosition-p)/box+.5);
      p+=drift*.28;
      weight=(1.-inside)*(1.-smoothstep(.31,.5,length((p-cameraPosition)/box)));
      weight*=pow(.5+.5*sin(p.x*3.1+1.3)*sin(p.y*4.3+p.z*2.7),2.);
    }
    vec3 toPoint=p-cameraPosition;
    float range=max(.01,length(toPoint));
    float mu=dot(toPoint/range,sunlight);
    vec3 sunCoord=(worldToSun*vec4(p,1.)).xyz;
    float seen=texture(occluders,vec3(sunCoord.xy,sunCoord.z-.000021));
    float blink=.57+.43*sin(phase+seconds*(.84+3.1*grain.y));
    float lighting=weight*mix(home?.123:.018,1.,seen)*(.37+.63*max(0.,mu));
    lighting*=smoothstep(.17,.49,range);
    focus=home?smoothstep(.03,1.,abs(1./range-.91)):smoothstep(.01,.91,abs(1./range-.27));
    float extent=home?2.45+size*3.9:2.6+size*6.;
    float unsharp=1.+focus*2.42;
    gl_PointSize=clamp(extent*unsharp*heightPx/1060.,1.4,22.);
    radiance=min(3.9,lighting*(.03+pow(size,2.4)*4.7)*(.34+blink*1.8)/(unsharp*unsharp));
    if(!home) radiance*=1.24/(.72+.19*range);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    if(radiance<.001)gl_Position=vec4(0.,0.,2.,1.);
  }
`;
const fragmentShader = `
  varying float radiance;
  varying float focus;
  void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float d=dot(p,p);
    float disc=mix(exp(-d*6.67),.4*(1.-smoothstep(.21,.91,d)),focus);
    gl_FragColor=vec4(vec3(1.,.815,.496)*(radiance*disc),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Pollen {
  constructor(scene, light, sun, clock, small) {
    const rng = random(7977);
    const count = small ? 4100 : 9300;
    const points = [],
      grains = [];
    for (let i = 0; i < count; i++) {
      const home = i < count * 0.425;
      if (home) points.push((rng() - 0.5) * 1.61, 12.68 + rng() * 1.23, -2.36 + rng() * 2.13);
      else points.push(19 * rng(), 11 * rng(), 19 * rng());
      grains.push(rng(), rng(), rng(), Number(home));
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geometry.setAttribute('grain', new T.Float32BufferAttribute(grains, 4));
    const u = (this.uniforms = {
      seconds: clock,
      heightPx: { value: 1 },
      inside: { value: 0 },
      worldToSun: { value: light.shadow.getMatrix(0) },
      sunlight: { value: sun },
      occluders: { value: null },
    });
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: u,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    this.dust = new T.Points(geometry, material);
    this.dust.frustumCulled = false;
    this.dust.layers.set(1);
    this.dust.onBeforeRender = () => {
      u.occluders.value = light.shadow.map.depthTexture;
    };
    scene.add(this.dust);
  }
  update(inside, height) {
    this.uniforms.inside.value = inside;
    this.uniforms.heightPx.value = height;
  }
}
