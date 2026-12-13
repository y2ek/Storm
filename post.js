import * as T from 'three'
import {uniform,pass,common,target} from './lib'
const fragmentShader=common+`
varying vec2 uv0;
uniform sampler2D frame;
uniform vec2 size;
uniform float rainTime;
// Water on the cover glass. The normal of each bead bends a blurred view of the scene.
vec4 dropLayer(vec2 p, float cycle) {
  vec2 id=floor(p);
  float salt=hash12(id);
  float time=rainTime*cycle+salt*327.;
  float life=fract(time);
  float seed=hash12(id+17.+floor(time));
  float alive=smoothstep(.0,.034,life)*(1.-smoothstep(.39,.98,life));
  vec2 o=vec2(hash12(id+18.5),salt)-.5;
  vec2 xy=fract(p)-.5-.44*o;
  xy.y+=life*life*.175;
  xy.x+=.023*sin(xy.y*13.+salt*23.);
  float radius=mix(.043,.158,seed*seed);
  vec2 q=xy/vec2(radius,radius*(1.+.52*life));
  float d=length(q);
  float mask=(1.-smoothstep(.62,1.21,d))*alive*step(.77,salt);
  float shine=exp(-22.*dot(q-vec2(-.13,-.62),q-vec2(-.13,-.62)));
  return vec4(q,shine,1.)*mask;
}
vec3 scatter(vec3 dir){
  float lum=sat(dot(dir,normalize(vec3(-.74,1.,-.64))));
  float rays=0.;
  for(int i=0;i<9;i++){
    vec3 p=eye+dir*(float(i)*.71+.61);
    vec2 uv=(p.xz+vec2(.44,.24)*p.y)*.058;
    vec4 n=texture2D(foamMap,uv+vec2(t*.012,-t*.022));
    rays+=max(n.g+.45*n.x-.52,0.)*.132;
  }
  float nd=pow(lum,4.);
  return (vec3(.036,.12,.156)+cold*flash*.48)*nd*rays;
}
vec3 film(vec3 x) {
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),.0,1.);
}
void main(){
  vec2 uv=uv0;
  vec2 centered=uv-.5;
  float r=dot(centered,centered);
  vec2 filmPos=uv*size/size.y;
  vec4 drops=dropLayer(filmPos*8.7,.27)+dropLayer(filmPos*17.2+.3,.36);
  drops*=mix(.27,1.,smoothstep(.03,.23,r))*(1.-below);
  float crash=exp(-sq((impact-.49)*3.12));
  vec2 smudge=texture2D(foamMap,filmPos*.38+vec2(.14*t,.54*t)).rg-.5;
  vec2 swell=texture2D(foamMap,filmPos*.26+vec2(.025*t,.042*t)).gr-.5;
  uv+=.029*drops.xy+crash*smudge*.119+below*swell*.012;
  float blur=drops.w*3.9+crash*(2.7+smudge.y)+below*.57;
  vec3 img=textureLod(frame,uv,blur).rgb;
  img+=vec3(.13,.185,.22)*drops.z*(.37+.82*flash);
  img+=crash*vec3(.21,.295,.31)*max(.0,.39+smudge.x+smudge.y);
  if(below>.0)img+=below*scatter(viewRay(uv));
  vec3 bloom=vec3(0.);
  for(int j=2;j<=6;j++){
    float radius=exp2(float(j));
    vec2 o=vec2(.45,-.5)*radius/size;
    vec3 blurred=(textureLod(frame,uv+o,float(j)).rgb+textureLod(frame,uv-o,float(j)).rgb)*.5;
    bloom+=max(blurred-.39,0.)*.085;
  }
  img+=bloom*(1.+.61*below);
  img*=vec3(1.,1.,1.)-below*vec3(.19,.026,0.);
  img=mix(img,vec3(dot(img,vec3(.22,.67,.11))),.055);
  img*=.714-.74*r;
  vec3 linear=film(max(vec3(0.),img));
  vec3 finalColor=pow(linear,vec3(.4545));
  float grain=hash12(gl_FragCoord.xy+fract(t)*113.);
  finalColor+=vec3((grain-.5)*.023);
  gl_FragColor=vec4(finalColor,1.);
}`
export function makePost(u){
  const sceneBuffer=target(4,4,{depthBuffer:true,samples:2,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
  const vars={...u,frame:uniform(sceneBuffer.texture),size:uniform(new T.Vector2())}
  const composite=pass(vars,fragmentShader)
  return {sceneBuffer,finish(renderer){
    vars.size.value.set(sceneBuffer.width,sceneBuffer.height)
    composite(renderer,null)
  }}
}
