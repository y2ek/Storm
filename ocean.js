import * as T from 'three'
import {common,target,pass,uniform,rng} from './lib'
import {makeSpectrum} from './spectrum'

const random=rng(3821)
// Wavelength, amplitude, bearing and phase. The hull and GPU use the same field.
const swells = [[21,.53,.3,.4],[15,.38,1.22,2.2],[9.5,.215,.76,4.9],[8,.156,-.58,2.9],[6.3,.12,1.7,5.55],[4.3,.088,.18,1.2]]
for(let i=0;i<13;i++) {
  const length=3.7*Math.pow(.846,i)
  swells.push([length,length*.0125,random()*3.7-1.25,random()*6.28])
}
const modes=swells.map(([l,a,d,p])=>{
  const k=2*Math.PI/l
  return {x:k*Math.sin(d),z:k*Math.cos(d),w:Math.sqrt(k*9.81),a,p}
})

export function level(x,z,t,storm,breaker){
  let h=0
  for(const m of modes) {
    const s=Math.sin(m.x*x+m.z*z+m.p-m.w*t)
    h+=m.a*(s+.16*(s*s-.5))
  }
  const q=.93*x+.24*z-4.3*breaker
  return h*(.49+.57*storm)+.83*Math.exp(-q*q*.57-breaker**2*.42)
}

export const swellShader = `
vec4 sea(vec2 p) {
  vec4 res=vec4(0.);
  float v,s,h;
  ${modes.map(({x,z,w,a,p})=>`
    v=dot(p,vec2(${x},${z}))+${p}-${w}*t;
    s=sin(v);
    h=${a}*(s+.16*(s*s-.5));
    res+=vec4(h,vec2(${x},${z})*(${a}*cos(v)*(1.+.32*s)),${a}*s*${Math.hypot(x,z)});
  `).join('\n')}
  res*=(.49+.57*storm);
  float q=dot(vec2(.93,.24),p)-4.3*breaker;
  float wall=.83*exp(-q*q*.57-breaker*breaker*.42);
  res+=vec4(wall,vec2(.93,.24)*(-1.14*q*wall),wall*.92);
  return res;
}
`
const waterVert=common+swellShader+`
varying vec3 world;
varying vec4 waves;
varying vec2 local;
varying float lip;
void main(){
  vec2 p=position.xz;
  waves=sea(p);
  float dist=distance(p,eye.xz);
  float chop=textureLod(oceanMap,p/12.,max(0.,log2(.09*dist))).x;
  world=vec3(p.x,waves.x+chop*(.82+.28*storm),p.y);
  vec3 bp=(boatInv*vec4(world,1.)).xyz;
  local=bp.xz;
  float section=max(.0,1.-pow(abs(bp.z)/2.22,1.67));
  lip=max(abs(bp.x)-.465*section,abs(bp.z)-2.16);
  world.y-=smoothstep(.0,.13,-lip)*max(0.,bp.y+.14);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

const waterFrag=common+`
varying vec3 world;
varying vec4 waves;
varying vec2 local;
varying float lip;
uniform sampler2D reflected;
uniform mat4 mirror;
uniform vec3 hit;

// Local rain impacts spread in small rings across the short waves.
vec2 ring(vec2 p){
  vec2 id=floor(p),q=fract(p)-.5;
  float salt=hash12(id);
  float age=fract(t*(3.+salt*1.34)+salt*153.);
  q-=vec2(salt-.5,hash12(id+165.)-.5)*.44;
  float radius=length(q);
  float u=radius-.32*age;
  return q/max(.001,radius)*sin(u*61.)*exp(-u*u*297.)*(1.-age);
}
float phong(vec3 r,vec3 l,float power){return pow(max(dot(r,l),0.),power);}
vec3 under(vec3 V, vec3 N, float dist, float foam) {
  float c=abs(dot(N,V));

  float snell=smoothstep(.59,.78,c);
  float ray=phong(-V,normalize(bolt-eye+vec3(0.,380.,0.)),12.);
  float stripes=texture2D(foamMap,world.xz*.054+t*.004).g;
  vec3 glow=vec3(.145,.355,.428)*(.4+.65*stripes)+cold*flash*(.72+ray*1.9);
  vec3 water=mix(deep,glow,snell*.78+.06+foam*.22);
  water+=vec3(.02,.072,.081)*phong(-V,normalize(vec3(-.42,1.,-.2)),2.);
  return mix(water,deep*.73,1.-exp(-dist*.115));
}
void main() {
  if(lip<-.034 && below<.05 && impact<-.64)discard;
  vec3 V=eye-world;
  float dist=length(V);
  V/=dist;
  vec2 p=world.xz;
  vec2 q=p/12.;
  vec4 m=texture2D(oceanMap,q);
  vec4 s=texture2D(oceanMap,mat2(.86,-.51,.51,.86)*q*3.75+.021*t);
  vec4 r=texture2D(oceanMap,q*13.1-.095*t);
  vec2 turbulence=m.yz+mat2(.86,.51,-.51,.86)*s.yz*.54+r.yz*.39;
  vec2 slope=waves.yz+(.74+.26*storm)*turbulence;
  vec2 frothUV=p*.125+waves.yz*.07+m.yz*.013-vec2(.033,.047)*t;
  vec4 f1=texture2D(foamMap,frothUV);
  vec4 f2=texture2D(foamMap,p*.65+f1.g*.05+m.x*.19-vec2(.15,.25)*t);
  vec4 f3=texture2D(foamMap,p*2.18+t*.29);
  float side=abs(local.x);
  float wash=(1.-smoothstep(.0,.46,abs(lip-.015)))*(.56+.55*f2.r);
  float trail=smoothstep(.9,2.3,local.y)*exp(-.46*max(local.y-2.3,0.))*exp(-1.6*side*side);
  float ripples=distance(p,hit.xz);
  float crown=exp(-sq((ripples-.19-1.75*impact)*4.)) * step(0.,impact)*exp(-1.73*max(0.,impact));
  float splash=exp(-ripples*ripples*1.45+min(0.,-1.33*impact))*step(0.,impact);
  slope+=.57*wash*(f2.rg-.5)+crown*(p-hit.xz)*.56;
  slope+=.098*ring(p*4.37)*(1.-smoothstep(2.1,7.8,dist));
  vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
  float peak=waves.w+.39*m.a+.21*s.a+f1.g*.24;
  float whitewater=smoothstep(.4,.96,peak+(f1.r-.5)*.66);
  float bow=wash*(.49+.18*drive)+trail*(.32+.26*drive)+splash+crown;
  float foamSeed=whitewater+bow+(f1.g-.54)*.64;
  float foam=smoothstep(.29,.76,foamSeed+.76*(f2.g-.53)+.57*(f3.g-.5));
  foam*=.13+.65*f2.b+.34*f3.b;
  if(!gl_FrontFacing || below>.82) {
    gl_FragColor=vec4(under(V,N,dist,foam),1.);
    return;
  }
  vec3 R=reflect(-V,N);
  float nv=sat(dot(N,V));
  float fresnel=.026+.974*pow(1.-nv,4.9);
  float illum=pow(sat(dot(normalize(-V.xz),normalize(bolt.xz))),12.);
  float line=pow(sat(dot(normalize(-V.xz),normalize(bolt.xz))),450.);
  float self=1.-.69*exp(-max(0.,lip)*2.45);
  vec3 fog=mist(-V);
  vec3 sky=mix(fog*(.8+.36*f1.g),vec3(.017,.028,.041)*dusk+cold*.16*flash,smoothstep(.02,.53,abs(R.y)));
  sky+=vec3(.14,.23,.35)*(phong(R,sunDir,11.)*.91+phong(R,sunDir,132.)*.7)*dusk;
  vec3 source=normalize(vec3(bolt.x,length(bolt.xz)*.21,bolt.z));
  sky+=cold*flash*(phong(R,source,23.)*.86+phong(R,source,132.)*3.75);
  float reflPath=pow(sat(dot(normalize(R.xz),normalize(bolt.xz))),550.);
  sky+=cold*flash*(reflPath*exp(-sq((R.y-.25)*2.))*6.3+line*(.21+.65*f1.g));
  vec3 subsurface=vec3(.003,.016,.023)*(.51+storm*.26+sat(.55+waves.x*.76)+.92*waves.w);
  float back=sat(dot(N,sunDir)*.85+.3);
  subsurface+=vec3(.002,.022,.028)*pow(sat(.56+waves.w),2.)*(1.-back)*(.69+.58*illum);
  subsurface*=dusk+flash*(.33+1.23*illum);
  sky*=.5+.5*smoothstep(-.19,.15,R.y);
  vec3 col=mix(subsurface,sky,.025+.9*fresnel);
  col+=vec3(.003,.006,.008)*back*(.61+flash);
  col*=self*(.67+.55*sat(.44+waves.w+.46*m.w));
  // Project the canoe and paddler from the mirrored camera through the short waves.
  vec4 proj=mirror*vec4(world,1.);
  vec2 coord=.5+.5*proj.xy/proj.w;
  vec4 refl=texture2D(reflected,coord+vec2(slope.x,-slope.y)*.096);
  float valid=step(0.,coord.x)*step(0.,coord.y)*step(coord.x,1.)*step(coord.y,1.)*step(0.,proj.w);
  col=mix(col,refl.rgb*.38+subsurface*.25,refl.a*valid*.75);
  vec3 l=lamps-world;
  float l2=dot(l,l);
  vec3 L=normalize(l);
  float warmth=(phong(R,L,34.)*1.6+phong(R,L,185.)*5.+.036*sat(dot(N,L)))/(.115+l2);
  col+=amber*warmth;
  vec3 spume=vec3(.25,.36,.47)*(.54+back*.55)*dusk+cold*flash*(.28+.5*illum);
  spume+=amber*.22/(.23+l2);
  col=mix(col,spume*(.72+f2.r*.48),sat(foam));
  col+=vec3(.008,.023,.031)*sat(foamSeed)*(.7+flash);
  col=mix(col,fog,1.-exp(-.014*max(0.,dist-4.)));
  gl_FragColor=vec4(col,1.);
}`

function foamTexture(renderer) {
  const dst=target(768,768,{type:T.UnsignedByteType,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter})
  const generate=pass({},common+`
    varying vec2 uv0;
    float cell(vec2 p,float n){
      vec2 f=fract(p*n),g=floor(p*n);
      vec2 d=vec2(2.);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 o=vec2(x,y),id=mod(g+o,n);
        vec2 u=o+vec2(hash12(id),hash12(id+54.37))-f;
        float z=dot(u,u);
        d=vec2(min(d.x,z),min(d.y,max(d.x,z)));
      }
      return 1.-smoothstep(.02,.21,sqrt(d.y)-sqrt(d.x));
    }
    float tiled(vec2 p,float n) {
      vec2 f=fract(p*n),a=floor(p*n);
      f=f*f*(3.-2.*f);
      return mix(mix(hash12(mod(a,n)),hash12(mod(a+vec2(1,0),n)),f.x),
                 mix(hash12(mod(a+vec2(0,1),n)),hash12(mod(a+1.,n)),f.x),f.y);
    }
    float fbm(vec2 p) {
      float value=0.;
      for(int i=0;i<6;i++)value+=(tiled(p,7.*exp2(float(i)))-.5)*pow(.69,float(i));
      return .5+value*.63;
    }
    void main(){
      vec2 p=uv0+vec2(fbm(uv0),fbm(uv0+.4))*.061;
      float v=fbm(p+.25);
      float n=fbm(uv0);
      float bubbles=cell(p,59.)*.47+cell(p,136.)*.36+cell(p,285.)*.17;
      gl_FragColor=vec4(v,n,bubbles,.5);
    }`)
  generate(renderer,dst)
  return dst.texture
}
export function makeSea(renderer,scene,u) {
  u.foamMap.value=foamTexture(renderer)
  const simulate=makeSpectrum(u)
  const n=384
  const geo=new T.PlaneGeometry(2,2,n,n).rotateX(-Math.PI/2)
  const attr=geo.attributes.position
  const spread=x=>x*(6.+19.*x*x+285.*Math.pow(x,10))
  for(let i=0;i<attr.count;i++)attr.setXYZ(i,spread(attr.getX(i)),0,spread(attr.getZ(i)))
  const water=new T.Mesh(geo,new T.ShaderMaterial({uniforms:u,vertexShader:waterVert,fragmentShader:waterFrag,side:T.DoubleSide}))
  water.frustumCulled=false
  scene.add(water)
  return simulate
}
