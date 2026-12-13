import * as T from 'three'
import {common, pass, target, uniform, rng} from './lib'

function cloudNoise() {
  // A periodic four-octave volume, reused across differently scaled cloud layers.
  const n=128,random=rng(6037),out=new Uint8Array(n**3),scratch=new Float32Array(n**3)
  for(let size=8;size<=64;size*=2) {
    const cells=Float32Array.from({length:size**3},()=>random()-.5)
    const weight=220*(8/size)**.85
    const axis=Array.from({length:n},(_,i)=>{
      const x=i*size/n,lo=Math.floor(x),frac=x-lo
      return [lo,(lo+1)%size,frac*frac*(3-2*frac)]
    })
    let j=0
    for(const [z,Z,w] of axis) for(const [y,Y,v] of axis) {
      const a=(z*size+y)*size, b=(z*size+Y)*size,c=(Z*size+y)*size,d=(Z*size+Y)*size
      for(let i=0;i<n;i++) {
        const [x,X,u]=axis[i]
        const xa=cells[a+x]+u*(cells[a+X]-cells[a+x]),xb=cells[b+x]+u*(cells[b+X]-cells[b+x])
        const xc=cells[c+x]+u*(cells[c+X]-cells[c+x]),xd=cells[d+x]+u*(cells[d+X]-cells[d+x])
        scratch[j++]+=weight*((xa+v*(xb-xa))*(1-w)+(xc+v*(xd-xc))*w)
      }
    }
  }
  for(let i=0;i<out.length;i++) out[i]=Math.max(0,Math.min(255,128+scratch[i]))
  const tex=new T.Data3DTexture(out,n,n,n)
  tex.format=T.RedFormat
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}
const skyShader=common+`
varying vec2 uv0;
float noise3(vec3 p){ return texture(cloudMap,p).r; }
float density(vec3 p) {
  vec3 q=(p-vec3(5.,.3,3.)*t)*vec3(.0023,.0038,.0023);
  float base=noise3(q);
  float ridges=abs(.55-noise3(q*2.67+vec3(.23,.4,t*.003)));
  float detail=noise3(q*7.7+vec3(.38,t*.007,.45));
  float cov=.38+.19*smoothstep(33.,117.,p.y)+.22*noise3(q*.51);
  return max(0.,base-.65+ridges*.38+.25*(detail-.5)+cov-.4)
    *smoothstep(11.,52.,p.y)*(1.-smoothstep(158.,255.,p.y));
}
vec3 clouds(vec3 d,vec3 fog){
  float jitter=mix(.5,hash12(gl_FragCoord.xy),.82);
  float altitude=max(d.y+.012,.012);
  float start=11./altitude;
  float span=min(760.,169./altitude)-start;
  if(span<=0.)return fog;
  vec3 sun=normalize(vec3(-.35,.29,-.925));
  float spot=pow(sat(dot(sun,d)),14.);
  vec3 background=mix(vec3(.043,.098,.16),vec3(.22,.36,.51),spot)*dusk;
  vec3 source=bolt+vec3(0.,99.,0.);
  float back=pow(sat(dot(normalize(source),d)),19.);
  background+=cold*flash*(.31+back*1.69);
  vec4 acc=vec4(0.);
  float stepSize=span/52.;
  for(int i=0;i<52;i++){
    float dist=start+(float(i)+jitter)*stepSize;
    vec3 p=d*dist;
    float f=density(p);
    if(f>.002) {
      float trans=exp(-stepSize*f*.31);
      float sh=density(p+sun*14.)*3.45 + density(p+sun*36.)*3.6 + f*3.1;
      float light=exp(-sh);
      vec3 c=(vec3(.004,.008,.017)+vec3(.058,.118,.161)*light*(.46+spot*1.24)+
             vec3(.008,.012,.017)*sat((p.y-45.)*.025))*dusk;
      vec3 L=source-p;
      float fire=5600./(790.+dot(L,L));
      float lsh=density(p+normalize(L)*17.)*4.+f*3.5;
      c+=flash*cold*(.009+.074*light+fire*(.013+1.93*exp(-lsh))+.026*back);
      c=mix(c,fog,smoothstep(145.,740.,dist)*.75);
      acc+=vec4(c,1.)*(1.-acc.a)*(1.-trans);
      if(acc.a>.986)break;
    }
  }
  vec3 res=acc.rgb+background*(1.-acc.a);
  float veils=noise3(d*vec3(.75,.23,.75)+.27-t*.0019);
  float rain=noise3(d*vec3(3.9,.32,3.9)+veils*.051-vec3(.003,0.,.002)*t);
  vec3 curtains=fog*mix(.49,1.12,sat(veils+rain*.49));
  float clear=smoothstep(.001,.153,d.y+(.45-veils)*.072);
  res=mix(curtains,res,clear);
  float flare=pow(sat(dot(d,normalize(bolt+vec3(0.,40.,0.)))),100.);
  return res+cold*flash*(.079*flare+.007);
}
float shore(vec3 d,float idx) {
  float az=atan(d.x,-d.z);
  float x=az+idx*.34;
  float ridge=0.;
  for(int i=0;i<6;i++){
    float k=exp2(float(i));
    ridge+=abs(noise3(vec3(x*.52*k,idx*.62,.2))-.5)/pow(k,.74);
  }
  float h=.012+.12*ridge;
  h*=smoothstep(.21,.81,abs(az+.355)+.072*idx);
  h+=.037*exp(-sq((az+1.102)*15.));
  return h;
}
void main(){
  vec3 d=viewRay(uv0);
  vec3 fog=mist(d);
  vec3 col=clouds(d,fog);
  if(d.y<.24){
    float a=shore(d,1.),b=shore(d,0.)*.76;
    col=mix(col,fog*.69,smoothstep(-.001,.001,a-d.y)*smoothstep(.0,.01,a));
    col=mix(col,fog*(.29+.2*smoothstep(.0,.08,b-d.y)),smoothstep(-.0008,.0008,b-d.y)*smoothstep(.0,.01,b));
  }
  float ang=atan(d.x,-d.z);
  vec3 guide=normalize(vec3(-.892,.084,-.452));
  float spread=length(d-guide);
  float lighthouse=.12+.88*pow(.5+.5*cos(.93*t-.4),14.);
  float span=abs(ang+1.102);
  float tower=1.-smoothstep(.0026,.0039,span-.19*max(0.,.08-d.y));
  tower=max(tower,(1.-smoothstep(.0039,.006,span))*step(.080,d.y));
  col=mix(col,fog*.24,tower*step(shore(d,0.)*.76,d.y)*step(d.y,.086));
  float sweep=exp(-sq((d.y-.084)*136.))*exp(-span*8.)*step(.0,ang+1.102);
  col+=vec3(.105,.064,.03)*sweep*lighthouse;
  col+=vec3(1.,.56,.21)*lighthouse*.000009/(.000002+sq(spread));
  vec3 under=deep*(.73-.49*smoothstep(.0,.68,-d.y));
  col=mix(col,under,below);
  gl_FragColor=vec4(col,1.);
}`
export function makeSky(scene,u){
  u.cloudMap.value=cloudNoise()
  const buffer=target(4,4)
  const draw=pass(u,skyShader)
  const background=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{sky:uniform(buffer.texture)},depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:'uniform sampler2D sky;varying vec2 v;void main(){vec2 o=.84/vec2(textureSize(sky,0)); gl_FragColor=.28*texture2D(sky,v)+.18*(texture2D(sky,v+o)+texture2D(sky,v-o)+texture2D(sky,v+vec2(-o.x,o.y))+texture2D(sky,v+vec2(o.x,-o.y)));}'
  }))
  background.frustumCulled=false
  background.renderOrder=-100
  scene.add(background)
  return (renderer,w,h)=>{
    buffer.setSize(Math.ceil(w*.69),Math.ceil(h*.69))
    draw(renderer,buffer)
  }
}
