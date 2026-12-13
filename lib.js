import * as T from 'three'

export const v3 = (x,y,z) => new T.Vector3(x,y,z)
export const clamp = (n,a=0,b=1) => Math.min(b,Math.max(a,n))
export const mix = (x,y,t) => x+(y-x)*t
export function smooth(a,b,x) { const s = clamp((x-a)/(b-a)); return s*s*(3-2*s) }
export function rng(seed) { return () => ((seed = Math.imul(1664525,seed)+1013904223>>>0)/4294967296) }
export const uniform = value => ({value})
export const target = (w,h,extra) => new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false,...extra})

const fullVert = `
varying vec2 uv0;
void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
const flatCamera = new T.Camera()
export function pass(uniforms,fragmentShader) {
  const screen = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,vertexShader:fullVert,fragmentShader,depthWrite:false,depthTest:false
  }))
  screen.frustumCulled=false
  return (renderer,texture) => {
    renderer.setRenderTarget(texture)
    renderer.render(screen,flatCamera)
  }
}
export const common = `
uniform float t,storm,flash,dusk,below,impact,breaker,drive;
uniform vec3 bolt,lamps,eye;
uniform mat4 worldCam,invProj,boatInv;
uniform sampler2D oceanMap,foamMap;
uniform sampler3D cloudMap;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float hash12(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec3 viewRay(vec2 uv){
  return normalize(mat3(worldCam)*(invProj*vec4(uv*2.-1.,1.,1.)).xyz);
}
const vec3 cold=vec3(.54,.71,1.);
const vec3 amber=vec3(1.,.36,.066);
const vec3 haze=vec3(.12,.188,.28);
const vec3 deep=vec3(.009,.043,.064);
const vec3 sunDir=vec3(-.34,.125,-.932);
vec3 mist(vec3 d) {
  float facing=max(dot(normalize(d.xz),sunDir.xz),0.);
  float flare=pow(max(dot(normalize(d.xz),normalize(bolt.xz)),0.),10.);
  return haze*(.36+.55*pow(facing,6.))*dusk+cold*flash*(.063+.54*flare);
}
`
