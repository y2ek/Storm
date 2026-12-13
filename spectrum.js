import * as T from 'three'
import {pass,target,uniform,rng} from './lib'

// A short-wave Phillips spectrum, packed into two complex fields.
// Compute displacement and convergence on the GPU with a separable Stockham FFT.
export function makeSpectrum(u) {
  const size=256, steps=Math.log2(size)
  const r=rng(5304), sources=new Float32Array(size*size*4)
  for(let i=0;i<size*size;i++) {
    const x=i%size,y=Math.floor(i/size)
    const kx=(x>size/2?x-size:x)*Math.PI*2/12, kz=(y>size/2?y-size:y)*Math.PI*2/12
    const k=Math.hypot(kx,kz) || 1e-8
    const dir=(.78*kx+.626*kz)/k
    const amp=.032 * Math.exp(-4.6/(k*k)-.000096*k*k) / (k*k) * (.26+.74*Math.abs(dir))*(dir<0?.48:1)
    const a=Math.PI*2*r(), m=amp*Math.sqrt(-2*Math.log(1-r()))
    sources.set([m*Math.cos(a),m*Math.sin(a),kx,kz],i*4)
  }
  const seed=new T.DataTexture(sources,size,size,T.RGBAFormat,T.FloatType)
  seed.needsUpdate=true
  const ping=[target(size,size),target(size,size)]
  const dest=target(size,size,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter})
  u.oceanMap.value=dest.texture
  const initial=pass({seed:uniform(seed),t:u.t},`
    uniform sampler2D seed;
    uniform float t;
    void main(){
      ivec2 id=ivec2(gl_FragCoord.xy);
      vec4 a=texelFetch(seed,id,0);
      vec2 b=texelFetch(seed,(256-id)%256,0).xy;
      vec2 dir=a.zw/max(length(a.zw),.00001);
      float speed=sqrt(9.81*length(a.zw))*t;
      vec2 rot=vec2(cos(speed),-sin(speed));
      vec2 h=(a.x+b.x)*rot+(a.y+b.y)*vec2(-rot.y,rot.x);
      h.y=(a.y-b.y)*rot.x+(a.x-b.x)*rot.y;
      vec2 dx=dir.x*vec2(-h.y,h.x), dz=dir.y*vec2(-h.y,h.x);
      gl_FragColor=vec4(h+vec2(-dx.y,dx.x),dz+length(a.zw)*vec2(-h.y,h.x));
    }`)
  const vars={img:uniform(null),n:uniform(0),horizontal:uniform(true)}
  const fft=pass(vars,`
    uniform sampler2D img;
    uniform int n;
    uniform bool horizontal;
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);
      int k=horizontal?p.x:p.y;
      int i=(k/n)*(n/2)+k%(n/2);
      ivec2 even=horizontal?ivec2(i,p.y):ivec2(p.x,i);
      ivec2 odd=even+(horizontal?ivec2(128,0):ivec2(0,128));
      vec4 a=texelFetch(img,even,0), b=texelFetch(img,odd,0);
      float ang=6.283185307*float(k%n)/float(n);
      gl_FragColor=a+cos(ang)*b+sin(ang)*vec4(-b.y,b.x,-b.w,b.z);
    }`)
  const bake=pass({waves:uniform(ping[0].texture)},`
    uniform sampler2D waves;
    vec4 field(ivec2 q){return texelFetch(waves,(q+256)%256,0);}
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);
      vec4 a=field(p),dx=10.6667*(field(p+ivec2(1,0))-field(p-ivec2(1,0))),
           dz=10.6667*(field(p+ivec2(0,1))-field(p-ivec2(0,1)));
      vec2 grad=vec2(dx.r,dz.r)/max(vec2(.44),1.+1.3*vec2(dx.g,dz.b));
      gl_FragColor=vec4(a.x,grad,a.w);
    }`)
  return renderer => {
    initial(renderer,ping[0])
    for(let i=0;i<steps*2;i++){
      vars.img.value=ping[i%2].texture
      vars.n.value=1<<((i%steps)+1)
      vars.horizontal.value=i<steps
      fft(renderer,ping[1-i%2])
    }
    bake(renderer,dest)
  }
}
