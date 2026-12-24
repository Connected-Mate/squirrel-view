// All shaders operate on linear light. The last pass applies the same
// AgX Medium High Contrast lattice that Blender generated for src/post.py.
import * as T from 'three';

export async function filmTransform() {
  const size = 65;
  const response = await fetch('models/agx.bin');
  if (!response.ok) throw new Error('Film transform unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== 3 * size ** 3) throw new Error('Incomplete color transform');
  const rgba = new Uint8Array(4 * size ** 3);
  for (let i = 0, j = 0; i < bytes.length; i += 3, j += 4) {
    rgba[j] = bytes[i];
    rgba[j + 1] = bytes[i + 1];
    rgba[j + 2] = bytes[i + 2];
    rgba[j + 3] = 255;
  }
  const lookup = new T.Data3DTexture(rgba, size, size, size);
  lookup.minFilter = lookup.magFilter = T.LinearFilter;
  lookup.unpackAlignment = 1;
  lookup.needsUpdate = true;
  return lookup;
}

// Sky radiance extends beyond display white. A 0.53 degree solar disk,
// bright aureole and Rayleigh sky feed both exposure and glare.
export const skyFragment = `
  uniform vec3 uSun;
  uniform sampler2D upperSky;
  varying vec3 ray;
  void main(){
    vec3 v=normalize(ray);
    float h=max(.0,v.y);
    float mu=clamp(dot(v,uSun),-1.,1.);
    float d2=max(0.,2.-2.*mu);
    // The azimuth and altitude index a half equirectangular sky
    // computed by the same world shaders as src/stage.py.
    vec2 st=vec2(.5+atan(v.x,-v.z)*.159154943,asin(min(h,1.))*.636619772);
    vec3 sky=texture2D(upperSky,st).rgb;
    // Keep detail in the bright inner halo. The pin-point light source
    // and its optical response are added separately.
    vec3 skyLight=sky*sky*6.86;
    float brightness=dot(skyLight, vec3(.2126,.7152,.0722));
    vec3 c=skyLight*(.945+.055*mu*mu)/(1.+.584*brightness);
    vec3 solar=vec3(1.,.876,.66);
    float disc=1.-smoothstep(.0000153,.000032,d2);
    float haze=.034/(.23+d2*4.2)+.0017/(.0012+d2);
    c+=solar*(disc*870.+haze*(1.-smoothstep(.21,1.77,d2)));
    float farHills=sin(dot(v.xz,vec2(34.,-25.)))+.7*sin(v.z*43.+v.x*76.);
    float ridge=(14.-cameraPosition.y)/107.+.018*farHills;
    c=mix(vec3(.084,.112,.155),c,smoothstep(ridge-.061,ridge+.046,v.y));
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const shared = `
  varying vec2 coord;
  uniform sampler2D hdr, depth, meter;
  uniform mat4 eyeToWorld;
  uniform vec3 sunlight;
  uniform vec2 sunPoint, texel, scale, clipping;
  uniform float sunFacing, uTime, cabin, grip, focusNear, rushing, delta, adaptation;
  const vec3 meterScale=vec3(8.,4.,1.);
  const vec3 warm=vec3(1.,.816,.567);
  const vec3 lightColor=vec3(1.,.903,.731);
  float unit(float x){return clamp(x,0.,1.);}
  float random2(vec2 xy){return fract(52.982*fract(dot(xy,vec2(.06711056,.00583715))));}
  float distAt(vec2 uv){
    float d=texture2D(depth,uv).r;
    return clipping.x*clipping.y/(clipping.y-d*(clipping.y-clipping.x));
  }
  vec3 unproject(vec2 uv){return vec3((2.*uv-1.)*scale,-1.);}
  vec3 direction(vec2 uv){return mat3(eyeToWorld)*normalize(unproject(uv));}
  float energy(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  float frameEdge(vec2 uv){return min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));}
  mat2 spiral=mat2(-.73737,-.67549,.67549,-.73737);
`;

// One pixel measures the current exposure and circle of confusion in
// diopters. This stays on the GPU. No readback or camera rails.
export const pupilFragment =
  shared +
  `
  uniform sampler2D previous;
  void main(){
    float logLum=0., total=0., inv=0., weights=0.;
    vec2 dir=vec2(1.,0.);
    for(int i=0;i<73;i++){
      float r=sqrt((float(i)+.5)/73.);
      vec2 uv=vec2(.5,.52)+dir*r*.468;
      float z=distAt(uv);
      float w=(1.1-.7*r)*smoothstep(.05,.4,z);
      float lum=energy(texture2D(hdr,uv).rgb);
      logLum+=w*log2(clamp(lum,.011,1.23));
      total+=w;
      if(i<21){
        float dist=distAt(.5+dir*r*vec2(.19,.168));
        float a=smoothstep(.145,.35,dist);
        inv+=a/clamp(dist,.32,16.);
        weights+=a;
      }
      dir=spiral*dir;
    }
    float ev=clamp((log2(.116)-logLum/max(1.,total))*.28,-.43,.59);
    float aperture=exp2(.04+ev+cabin*1.70);
    float focal=clamp(inv/max(weights,1.),.092,2.1);
    focal=mix(focal,.80,cabin*.84);
    float disk=0.;
    if(sunFacing>.1 && frameEdge(sunPoint)>-.01){
      for(int i=0;i<21;i++){
        float f=sqrt(float(i)/21.);
        vec2 st=sunPoint+dir*f*.0035/scale;
        float z=distAt(st);
        disk+=smoothstep(100.,180.,z)*smoothstep(0.,.004,frameEdge(st));
        dir=spiral*dir;
      }
    }
    vec3 last=texture2D(previous,vec2(.5)).rgb*meterScale;
    float speed=aperture<last.r ? 4.65 : 2.45;
    vec3 response=exp(-vec3(speed,8.5,31.)*clamp(delta,0.,.38));
    vec3 current=vec3(aperture,focal,disk/21.);
    if(last.r<.01 || adaptation<.5)response=vec3(0.);
    gl_FragColor=vec4(mix(current,last,response)/meterScale,1.);
  }
`;

// Ray integration in the light's actual depth field. Occluders outside
// the eye frustum still cast shafts. The near-field integral has a
// separate step length to resolve the small aperture of the hollow.
export const volumeFragment =
  shared +
  `
  uniform highp sampler2DShadow shade;
  uniform mat4 sunMatrix, wideSun;
  uniform int raySteps;
  uniform sampler2D glowFine, glowWide;
  float phase(float c,float g){
    float q=1.+g*g-2.*g*c;
    return (1.-g*g)/(q*sqrt(q));
  }
  float lit(vec3 s){
    return texture(shade, vec3(s.xy,s.z-.000021));
  }
  float grain3(vec3 p){
    vec3 warp=sin(p.zxy*13.4+p.yzx*6.);
    p=p+warp*.028;
    return 1.+.32*sin(p.x*11.+p.y*7.+sin(p.z*18.+uTime*.22))*
                    cos(p.y*8.-p.z*9.+uTime*.28)
          +.22*sin(p.x*44.+p.y*28.+p.z*37.)*cos(p.y*37.-p.z*31.);
  }
  // Recover thin shafts between overlapping shoots beyond the local
  // shadow map. The source is the filtered sky visibility, before glare.
  float canopy(vec2 uv,float theta){
    vec2 ray=sunPoint-uv;
    vec2 limit=(step(vec2(0.),ray)-uv)/(ray+vec2(.000001));
    float reach=min(1.,min(limit.x,limit.y));
    float scaleFactor=unit(reach*1.78);
    float v=0.;
    int count=raySteps+4;
    for(int i=0;i<count;i++){
      float t=(float(i)+theta)/float(count);
      vec2 q=uv+ray*reach*t;
      float light=texture2D(glowFine,q).a-.94*texture2D(glowWide,q).a;
      v+=light*(.4+1.24*t)*smoothstep(0.,.019,frameEdge(q));
    }
    return scaleFactor*v/float(count);
  }
  void main(){
    vec2 uv=coord;
    vec3 rd=direction(uv);
    float z=distAt(uv);
    float d=z*length(unproject(uv));
    float theta=random2(gl_FragCoord.xy);
    vec2 unitStep=vec2(texel.x/texel.y,1.);
    vec2 dir=vec2(cos(theta*6.283),sin(theta*6.283));
    float radius=clamp(.068/(z+.38),.0035,.052);
    float contact=0.;
    for(int i=0;i<12;i++){
      float r=(float(i)+.35)/12.;
      float dz=z-distAt(uv+unitStep*dir*(r*radius));
      float k=.017+min(z,5.)*.064;
      contact+=smoothstep(.02*k,.29*k,dz)*(1.-smoothstep(.51*k,2.2*k,dz));
      dir=spiral*dir;
    }
    float ao=1.-min(.66,contact*.105)*smoothstep(.059,.20,z)*(1.-smoothstep(8.,22.,z));
    vec3 eye=eyeToWorld[3].xyz;
    vec3 origin=(sunMatrix*vec4(eye,1.)).xyz;
    vec3 path=(sunMatrix*vec4(rd,0.)).xyz;
    vec3 wideOrigin=(wideSun*vec4(eye,1.)).xyz;
    vec3 widePath=(wideSun*vec4(rd,0.)).xyz;
    float cosine=clamp(dot(rd,sunlight),-1.,1.);
    float travel=min(d,33.);
    float weight=0.;
    int n=raySteps;
    if(z>.11&&cabin<.997){
      for(int i=0;i<n;i++){
        float f=(float(i)+theta)/float(n);
        float s=travel*f;
        vec3 at=(s<6.9)? origin+s*path:wideOrigin+s*widePath;
        weight+=lit(at)*(1.-.41*f);
      }
    }
    float haze=(1.-exp(-.024*travel));
    float illumination=weight/(.795*float(n));
    float lobe=.73*phase(cosine,.648)+.27*phase(cosine,-.17);
    float visible=pow(max(illumination,0.),2.06);
    vec3 light=mix(lightColor,warm,.53)*(.101*lobe+.019)*visible*haze;
    if(sunFacing>.10 && cosine>.17 && cabin<.995 && z>.24) {
      float shafts=canopy(uv,theta);
      float fore=smoothstep(.42,6.8,d)*smoothstep(.13,.5,sunFacing);
      float back=1.-.96*smoothstep(64.,154.,d);
      float sunView=smoothstep(.22,.96,cosine);
      float radiance=pow(max(0.,shafts),1.31)*(.117+.562*sunView);
      light+=vec3(1.,.845,.611)*radiance*fore*back;
    }
    light+=vec3(.046,.065,.09)*(1.-exp(-.0068*min(d,69.)));
    if(cabin>.001 && d>.07){
      float endDist=min(d,2.47);
      if(rd.z<-.001)endDist=min(endDist,max(0.,(-2.39-eye.z)/rd.z));
      float through=0.;
      for(int i=0;i<32;i++){
        float s=(float(i)+theta)/32.*endDist;
        vec3 p=eye+rd*s;
        vec2 aperture=p.xy+sunlight.xy*((-2.18-p.z)/sunlight.z)-vec2(.0,13.4);
        vec2 lip=aperture+vec2(.7,-.622)*.133;
        float edge=max(length(aperture/vec2(.314,.387)),length(lip/vec2(.367,.449)));
        float grain=sin(dot(aperture,vec2(67.,-91.)))+sin(dot(aperture,vec2(123.,88.)));
        float open=1.-smoothstep(.91,1.02,edge+.016*grain);
        float trans=lit(origin+path*s);
        through+=open*(.07+trans*.93)*grain3(p+vec3(uTime*.036,uTime*.017,0.));
      }
      vec3 beam=vec3(1.,.737,.513)*(.055+.108*lobe)*through*endDist/32.;
      light=mix(light,beam*vec3(.86,.894,.96),cabin);
    }
    gl_FragColor=vec4(light,ao);
  }
`;

// Blurred cones at several angular scales replace the offline FFT used
// in the original eye model. A soft shoulder preserves individual glints.
export const glowFragment = `
  varying vec2 coord;
  uniform sampler2D source, depth;
  uniform vec2 strideUV;
  uniform float first;
  vec4 tap(vec2 p){
    vec2 uv=coord+p*strideUV;
    vec4 c=texture2D(source,uv);
    if(first>.5) {
      float sky=smoothstep(.99965,.999973,texture2D(depth,uv).r);
      float gap=smoothstep(.31,.79,dot(c.rgb,vec3(.2126,.7152,.0722)));
      c.a=max(sky,.24*gap);
      c.rgb=c.rgb/(1.+max(c.r,max(c.g,c.b))*.015);
    }
    return c;
  }
  void main(){
    vec4 c=.125*(tap(vec2(1.,1.))+tap(vec2(-1.,1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,-1.)));
    c+=.0625*(tap(vec2(-2.,0.))+tap(vec2(2.,0.))+tap(vec2(0.,-2.))+tap(vec2(0.,2.)));
    c+=.25*tap(vec2(0.));
    gl_FragColor=c;
  }
`;
// Joint upsampling keeps the low-resolution ray integral on the right
// side of twigs and whiskers. Resolve this BEFORE focus and motion: a
// defocused shadow or shaft must have the same edges as its source.
export const resolveFragment =
  shared +
  `
  uniform sampler2D atmosphere;
  vec4 resolve(vec2 uv,float z){
    vec2 grid=vec2(textureSize(atmosphere,0));
    vec2 pixel=uv*grid-.5;
    vec2 f=fract(pixel);
    vec2 at=floor(pixel)+.5;
    vec4 sum=vec4(0.);
    float weights=0.;
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){
      vec2 ij=vec2(float(x),float(y));
      vec2 q=(at+ij)/grid;
      vec2 v=1.-abs(ij-f);
      float depthAt=distAt(q);
      float gap=abs(depthAt-z)/max(.07,min(z,depthAt));
      float a=v.x*v.y/(1.+gap*gap*18.);
      sum+=texture2D(atmosphere,q)*a;
      weights+=a;
    }
    return weights>.00001 ? sum/weights : vec4(0.,0.,0.,1.);
  }
  void main(){
    vec2 uv=coord;
    vec3 base=texture2D(hdr,uv).rgb;
    float z=distAt(uv);
    float d=z*length(unproject(uv));
    vec3 rd=direction(uv);
    float paws=1.-smoothstep(.032,.077,z);
    vec4 scattering=resolve(uv,z);
    vec3 col=base*mix(scattering.a,1.,paws);
    float forest=smoothstep(4.5,23.,d)*(1.-smoothstep(66.,144.,d));
    float exposure=unit(energy(base)*1.8);
    col*=1.-forest*vec3(.39,.38,.35);
    vec3 inScatter=scattering.rgb;
    float angled=smoothstep(.22,.88,dot(sunlight,rd));
    float clearings=(1.-smoothstep(.10,.74,energy(inScatter)))*
      (1.-.86*exposure)*(1.-cabin)*(.83+.29*angled);
    col+=inScatter*(1.+1.75*forest*clearings)*(1.-.96*paws);
    gl_FragColor=vec4(min(col,vec3(76.)),paws);
  }
`;
export const printFragment =
  shared +
  `
  uniform sampler2D developed, atmosphere, glowFine, glowMid, glowWide, glowVeil;
  uniform highp sampler3D film;
  uniform mat4 toPrevious;
  uniform float shutter;
  uniform int lensTaps;

  vec3 tone(vec3 light){
    vec3 address=(log2(max(vec3(.00006103516),light))+14.)*(1./22.);
    return texture(film,clamp(address,0.,1.)*(64./65.)+.5/65.).rgb;
  }
  float penumbra(vec2 q){
    float angle=atan(q.y,q.x+.0000001);
    float r=length(q);
    float spokes=cos(7.*angle-.2)+.78*cos(11.*angle-1.6)+.71*cos(17.*angle+.7)
      +.64*cos(26.*angle+1.12)+.52*cos(41.*angle+1.97)+.43*cos(63.*angle-2.09)+.26*cos(90.*angle+2.42);
    float fine=pow(max(0.,cos(8.*angle+.42)),76.)+.62*pow(max(0.,cos(12.*angle+.19)),98.);
    float bright=exp(.473*spokes*smoothstep(.002,.022,r));
    return (bright+fine*2.7)*.006*exp(-r*2.33)/(.00017+r*r);
  }

  void main(){
    vec2 c=coord*2.-1.;
    float r2=dot(c,c);
    vec2 uv=.5+.5*c*(.884+.058*r2);
    vec3 eye=texture2D(meter,vec2(.5)).rgb*meterScale;
    float z=distAt(uv);
    float paws=1.-smoothstep(.032,.077,z);
    float edge=smoothstep(.18,1.81,r2);
    #ifdef ECONOMY
      // Portable path for RGBA8 devices. Preserve rays, bloom and automatic
      // exposure while avoiding the full-resolution focus pyramid.
      vec4 scatter=texture2D(atmosphere,uv);
      vec3 col=texture2D(hdr,uv).rgb;
      #ifdef LDR
        col*=1.+1.2*smoothstep(.72,1.,energy(col))+.72*smoothstep(92.,161.,z);
      #endif
      float farther=smoothstep(4.,24.,z)*(1.-smoothstep(66.,144.,z));
      col*=mix(scatter.a,1.,paws)*(1.-.33*farther);
      col+=scatter.rgb*(1.+farther*.76)*(1.-paws);
    #else
    vec3 ray=unproject(uv);
    vec3 rd=direction(uv);
    float d=z*length(ray);
    float inv=1./max(.16,d);
    float deltaFocus=abs(inv-eye.g);
    float physical=deltaFocus*mix(7.21,15.11,cabin)*mix(1.,.72,focusNear);
    float soft=min(15.7,max(0.,physical-.52));
    soft=mix(soft,16.9*smoothstep(.11,.64,d),grip);
    soft=mix(soft,(2.95+2.36*edge+4.8*rushing)*(1.-grip*.92),paws);
    soft*=clamp(min(1./(1020.*texel.y),1./(832.*texel.x)),.49,1.62);
    vec4 oldClip=toPrevious*vec4(ray*min(z,180.),1.);
    vec2 movement=(uv-(oldClip.xy/max(.001,oldClip.w)*.5+.5))*shutter;
    movement*=min(1.,(.017+.018*rushing)/(length(movement)+.0001))*(1.-paws);
    vec3 base=textureLod(developed,uv,0.).rgb;
    if(soft>.52||length(movement)>.00071){
      float a=6.283*random2(gl_FragCoord.xy);
      vec2 dir=vec2(cos(a),sin(a));
      vec3 sum=base*.025;
      float w=.025;
      int count=grip>.36?lensTaps*2:lensTaps;
      float mip=clamp(log2(max(.99,soft*1.94/sqrt(float(count)))),0.,3.15);
      for(int i=0;i<count;i++){
        float t=(float(i)+.51)/float(count);
        vec2 point=uv+dir*sqrt(t)*soft*texel-(t-.48)*movement;
        float other=distAt(point);
        float mask=smoothstep(.032,.077,other);
        float k=mix(mask,1.-mask,paws);
        vec4 sampleColor=textureLod(developed,point,mip);
        vec3 light=sampleColor.rgb;
        k*=1.-smoothstep(.026,.48,abs(sampleColor.a-paws));
        float l=energy(light);
        // Keep focused foreground silhouettes from leaking into the distance.
        float inFront=1.-smoothstep(.33*z,.78*z,other);
        k*=1.-inFront*(1.-paws)*.94;
        k*=1.+.28*min(l,2.4);
        sum+=min(light,vec3(76.))*k;
        w+=k;
        dir=spiral*dir;
      }
      base=sum/w;
    }

    vec3 col=base;
    #endif
    vec3 small=texture2D(glowFine,uv).rgb,mid=texture2D(glowMid,uv).rgb;
    vec3 wide=texture2D(glowWide,uv).rgb,veil=texture2D(glowVeil,uv).rgb;
    vec3 glow=.021*small+.019*mid+.017*wide+.014*veil;
    col+=glow*mix(vec3(1.,.942,.816),vec3(.69,.58,.41),paws);
    if(eye.b>.0002 && sunFacing>0.){
      // The glare closes as the solar disc slips behind a branch.
      vec2 fromSun=(uv-sunPoint)*2.*scale;
      float psf=penumbra(fromSun);
      col+=eye.b*warm*(1.135*psf+.017*exp(-dot(fromSun,fromSun)*2.1));
    }
    col*=mix(1.,.71,pow(edge,1.21));
    vec3 rgb=tone(col*max(eye.r,.1));
    float luma=dot(rgb,vec3(.2627,.678,.0593));
    rgb=mix(vec3(luma),rgb,1.07);
    rgb+=vec3(.010,.002,-.012)*smoothstep(.35,.95,luma)
          +vec3(-.003,0.,.006)*(1.-smoothstep(0.,.4,luma));
    float grain=random2(gl_FragCoord.xy+fract(uTime*.71)*vec2(13.,31.))-.5;
    rgb+=grain*(.008+.017*sqrt(unit(luma))*(1.-.75*luma));
    gl_FragColor=vec4(rgb,1.);
  }
`;
