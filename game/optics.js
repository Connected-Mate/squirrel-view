import * as T from 'three';
import { clamp } from './world.js';

const vertex = `
  varying vec2 coord;
  void main(){
    coord=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const shared = `
  varying vec2 coord;
  uniform sampler2D hdr, depth;
  uniform mat4 eyeToWorld;
  uniform vec3 sunlight;
  uniform vec2 sunPoint, texel, scale, clipping;
  uniform float sunFacing, uTime, cabin, grip, focusNear, rushing;
  const vec3 warm=vec3(1.,.839,.594);
  float unit(float x){return clamp(x,0.,1.);}
  float random2(vec2 xy){return fract(52.982*fract(dot(xy,vec2(.06711056,.00583715))));}
  float distAt(vec2 uv){
    float d=texture2D(depth,uv).r;
    return clipping.x*clipping.y/(clipping.y-d*(clipping.y-clipping.x));
  }
  vec3 direction(vec2 uv){
    return mat3(eyeToWorld)*normalize(vec3((2.*uv-1.)*scale,-1.));
  }
  float energy(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`;

// Reduced-resolution ambient occlusion, forward scattering and glare.
// Light passing through the den mouth is integrated along the live eye ray.
const scatter =
  shared +
  `
  void main(){
    vec2 uv=coord;
    vec3 rd=direction(uv);
    float d=distAt(uv);
    float theta=random2(gl_FragCoord.xy);
    float contact=0.;
    vec2 unitStep=vec2(texel.x/texel.y,1.);
    vec2 dir=vec2(cos(theta*6.28),sin(theta*6.28));
    mat2 spiral=mat2(-.73737,-.67549,.67549,-.73737);
    vec3 bloom=vec3(0.);
    float radius=clamp(.05/(d+.3),.005,.046);
    for(int i=0;i<13;i++){
      float r=(float(i)+.4)/13.;
      vec2 pt=uv+unitStep*dir*(r*radius);
      float dz=d-distAt(pt);
      float k=.017+min(d,5.)*.064;
      contact+=smoothstep(.0,.25*k,dz)*(1.-smoothstep(.37*k,2.1*k,dz));
      vec3 h=texture2D(hdr,uv+dir*unitStep*(r*r*.041+.001)).rgb;
      bloom+=clamp(h-.76,0.,3.7);
      dir=spiral*dir;
    }
    float ao=1.-min(.61,contact*.099)*smoothstep(.04,.18,d)*(1.-smoothstep(8.,21.,d));
    vec3 light=bloom*(.104/13.);
    float cosine=max(0.,dot(rd,sunlight));
    if(cosine>.35&&sunFacing>.13){
      float bright=0.;
      // March towards the projected sun. Shadowed rays receive far less light
      // than clear rays through gaps between the actual leaves and branches.
      for(int i=0;i<25;i++){
        float f=(float(i)+theta)/25.;
        vec2 st=mix(uv,sunPoint,f*.88);
        float sky=smoothstep(29.,81.,distAt(st));
        float border=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
        bright+=sky*(1.-f*.63)*smoothstep(.0,.059,border);
      }
      float direct=bright/17.;
      float g=pow(cosine,9.);
      float lobe=pow(cosine,154.);
      light+=warm*(.009+g*.24+lobe*.58)*direct*smoothstep(.35,7.,d);
    }
    if(cabin>.01){
      float lit=0.;
      for(int i=0;i<15;i++){
        float s=(float(i)+theta)/15.*min(2.6,d);
        vec3 p=eyeToWorld[3].xyz+s*rd;
        vec2 onMouth=p.xy+sunlight.xy*((-2.18-p.z)/sunlight.z)-vec2(.0,13.4);
        float r=length(onMouth/vec2(.349,.407));
        lit+=(1.-smoothstep(.61,1.15,r))*smoothstep(-2.31,-2.14,p.z);
      }
      light+=warm*.0058*lit*cabin*min(1.6,d);
    }
    gl_FragColor=vec4(light,ao);
  }
`;

// An eye-height lens, depth of field, modest lateral motion blur and a
// film response. The interface stays at the native screen resolution.
const compose =
  shared +
  `
  uniform sampler2D indirect;
  void main(){
    vec2 c=coord*2.-1.;
    float r2=dot(c,c);
    vec2 uv=.5+.5*c*(.898+.051*r2);
    vec3 rd=direction(uv);
    float d=distAt(uv);
    float paws=1.-smoothstep(.032,.077,d);
    float edge=smoothstep(.09,1.73,r2);
    float nearLimit=mix(1.1,.22,focusNear);
    float nearDefocus=(1.-smoothstep(.16,nearLimit,d))*(1.-paws);
    float focus=grip*(1.-paws)*smoothstep(.11,.83,d);
    float soft=max(focus*9.6,nearDefocus*2.7)+paws*(.23+edge*.94)*(1.-grip*.83);
    float movement=rushing*.019*edge;
    soft*=clamp(1./(830.*texel.y),.6,1.8);
    vec3 base=texture2D(hdr,uv).rgb;
    if(soft>.33||movement>.0003){
      float a=6.28*random2(gl_FragCoord.xy);
      vec2 dir=vec2(cos(a),sin(a));
      mat2 spiral=mat2(-.73737,-.67549,.67549,-.73737);
      vec3 sum=base;
      float w=1.;
      int taps = grip>.3 ? 23 : 13;
      for(int i=0;i<taps;i++){
        float t=(float(i)+.71)/float(taps);
        vec2 pt=uv+dir*sqrt(t)*soft*texel+c*(t-.5)*movement;
        float z=distAt(pt);
        // Keep the outline of the hands crisp against the soft background.
        float k=mix(smoothstep(.032,.077,z),1.-smoothstep(.032,.077,z),paws);
        vec3 light=texture2D(hdr,pt).rgb;
        k*=.88+.39*min(energy(light),3.);
        sum+=light*k;
        w+=k;
        dir=spiral*dir;
      }
      base=sum/w;
    }
    vec4 scattering=texture2D(indirect,uv);
    vec3 col=base*mix(scattering.a,1.,paws);
    float field=smoothstep(.85,3.8,d)*(1.-smoothstep(81.,190.,d));
    col*=mix(vec3(1.),vec3(.92,.948,.98),field);
    float facing=max(0.,dot(rd,sunlight));
    float haze=(1.-exp(-.00365*max(0.,min(d,57.)-1.6)))*(1.-smoothstep(105.,145.,d));
    col=mix(col,vec3(.18,.241,.32)+warm*(.35*pow(facing,4.)+.76*pow(facing,40.)),haze);
    col+=scattering.rgb*(1.-.86*paws);
    col*=mix(1.045,.72,edge);
    col*=vec3(1.03,1.,.976);
    gl_FragColor=vec4(max(col,vec3(.0)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 outColor=gl_FragColor.rgb;
    outColor=mix(vec3(energy(outColor)),outColor,1.17);
    outColor=.49+(outColor-.49)*mix(1.142,1.21,field);
    outColor+=vec3(.015,.021,.033)*max(.0,1.-energy(outColor)*2.);
    outColor+=.016*(random2(gl_FragCoord.xy+fract(uTime)*5.)-.5);
    gl_FragColor=vec4(outColor,1.);
  }
`;

function pass(shader, uniforms, toneMapped) {
  const scene = new T.Scene();
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: shader,
    depthWrite: false,
    depthTest: false,
    toneMapped,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return scene;
}

export class Optics {
  constructor(gl, sun, small) {
    this.gl = gl;
    this.sun = sun;
    this.small = small;
    this.hdr =
      gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
    const type = this.hdr ? T.HalfFloatType : T.UnsignedByteType;
    this.scene = new T.WebGLRenderTarget(1, 1, {
      type,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      samples: small ? 0 : Math.min(4, gl.capabilities.maxSamples),
    });
    this.half = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.uniforms = {
      hdr: { value: this.scene.texture },
      depth: { value: this.scene.depthTexture },
      indirect: { value: this.half.texture },
      sunlight: { value: sun },
      uTime: { value: 0 },
      cabin: { value: 0 },
      grip: { value: 0 },
      sunFacing: { value: 1 },
      focusNear: { value: 0 },
      rushing: { value: 0 },
      eyeToWorld: { value: new T.Matrix4() },
      sunPoint: { value: new T.Vector2() },
      scale: { value: new T.Vector2() },
      texel: { value: new T.Vector2() },
      clipping: { value: new T.Vector2() },
    };
    this.proj = new T.Vector3();
    this.dir = new T.Vector3();
    this.screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.light = pass(scatter, this.uniforms, false);
    this.compose = pass(compose, this.uniforms, true);
  }
  resize() {
    const w = this.gl.domElement.width,
      h = this.gl.domElement.height;
    const k = this.small ? 0.325 : 0.49;
    this.scene.setSize(w, h);
    this.half.setSize(Math.ceil(w * k), Math.ceil(h * k));
    this.uniforms.texel.value.set(1 / w, 1 / h);
  }
  draw(scene, camera, player, inside, grip, time, reduced) {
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
    this.gl.setRenderTarget(this.scene);
    this.gl.render(scene, camera);
    this.gl.setRenderTarget(this.half);
    this.gl.render(this.light, this.screen);
    this.gl.setRenderTarget(null);
    this.gl.render(this.compose, this.screen);
  }
}
