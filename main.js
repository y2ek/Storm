import * as T from 'three'
import {uniform,target,v3,clamp} from './lib'
import {makeSea} from './ocean'
import {makeSky} from './sky'
import {makeCanoe} from './canoe'
import {makeLightning} from './lightning'
import {makeWeather} from './weather'
import {makePost} from './post'
import {frame,rig,heading} from './motion'
import {play,capture} from './controls'

const canvas=document.querySelector('#sea')
const capturing=new URLSearchParams(location.search).has('render')
const wait=document.querySelector('#wait')
const gl=canvas.getContext('webgl2',{powerPreference:'high-performance',alpha:false,preserveDrawingBuffer:capturing})
if(!gl||!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))){
  wait.textContent='此场景需要 WebGL 2 和浮点渲染支持。请开启浏览器硬件加速。'
  throw new Error('WebGL 2 with floating-point buffers required')
}
const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false,preserveDrawingBuffer:capturing})
const scene=new T.Scene(), cam=new T.PerspectiveCamera(49,16/9,.055,870)
const mirrorCam=cam.clone(), reflection=target(672,378,{depthBuffer:true})
const u={}
for(const k of ['t','storm','flash','dusk','impact','below','drive','breaker'])u[k]=uniform(0)
for(const k of ['bolt','lamps','hit'])u[k]=uniform(v3())
for(const k of ['oceanMap','foamMap','cloudMap'])u[k]=uniform(null)
for(const k of ['boatInv','mirror'])u[k]=uniform(new T.Matrix4())
Object.assign(u,{eye:uniform(cam.position),invProj:uniform(cam.projectionMatrixInverse),worldCam:uniform(cam.matrixWorld),reflected:uniform(reflection.texture)})
const craft=makeCanoe()
const {boat,lantern}=craft
scene.add(boat)
const sky=makeSky(scene,u), sea=makeSea(renderer,scene,u), lightning=makeLightning(scene)
const fill=new T.HemisphereLight(0xc2dcff,0x34475c,1)
const key=new T.DirectionalLight(0xabcaff,1)
const rim=new T.DirectionalLight(0xc8d9ff,1)
key.position.set(4,6,0)
scene.add(key,rim,fill)
for(const l of [key,rim,fill])l.layers.enable(1)
boat.traverse(o=>o.layers.enable(1))
mirrorCam.layers.set(1)
Object.assign(u,{viewHeight:uniform(0),rainTime:uniform(0),tip:uniform(v3()),boatWorld:uniform(boat.matrixWorld)})
const weather=makeWeather(scene,u)
scene.fog=new T.FogExp2(0x124353,.027)
const post=makePost(u)
let w=0,h=0,lastStrike
function resize(width,height){
  w=width;h=height;u.viewHeight.value=h;lastStrike=undefined
  renderer.setSize(w,h,false)
  cam.aspect=w/h
  post.sceneBuffer.setSize(w,h)
  reflection.setSize(Math.round(w*.42),Math.round(h*.42))
}
function reflect(){
  const y=boat.position.y
  mirrorCam.position.copy(cam.position)
  mirrorCam.position.y=y*2-cam.position.y
  const dir=cam.getWorldDirection(v3())
  dir.y*=-1
  mirrorCam.up.set(0,1,0).applyQuaternion(cam.quaternion)
  mirrorCam.up.y*=-1
  mirrorCam.lookAt(mirrorCam.position.clone().add(dir))
  mirrorCam.projectionMatrix.copy(cam.projectionMatrix)
  mirrorCam.updateMatrixWorld()
  u.mirror.value.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse)
  renderer.setRenderTarget(reflection)
  renderer.setClearColor(0x000000,0)
  renderer.render(scene,mirrorCam)
}
function render(t,lean=0,stroke=0,orbit=0,idle=0,soft=false,drift=0,audioOnly=false){
  const f=rig(craft,cam,frame(t,lean,stroke),orbit+.017*Math.sin(drift*18.))
  if(audioOnly)return f
  let {a,br,storm,flash,dip,hit,strike,age,power}=f
  if(soft) {
    flash*=.09
    power*=.13
  }
  if(t===0 && !soft) {
    flash*=.78+.1*Math.sin(21*drift)
    power*=1.04
  }
  if(lastStrike!==strike) {
    const [,seed,az,dist,,ratio]=strike
    const narrow=clamp((1.28-cam.aspect)*1.22)
    const bearing=-heading(strike[0])
    const offset=seed===55?.159:((az>-.42)?.154:-.176)
    const angle=az+(bearing+offset-az)*narrow
    const x=Math.sin(angle)*dist,z=-Math.cos(angle)*dist
    lightning.strike(seed,x,z,dist*ratio)
    u.bolt.value.set(x,0,z)
    lastStrike=strike
  }
  lightning.update(age,power>.012 && dip<.5?power:0)
  for(const [k,v] of Object.entries({t:t+drift,storm,flash,below:dip,impact:a,drive:f.stroke,breaker:br,dusk:1-.24*(storm-.65)})) u[k].value=v
  lantern.getWorldPosition(u.lamps.value)
  u.boatInv.value.copy(boat.matrixWorld).invert()
  u.hit.value.copy(hit)
  craft.paddle.localToWorld(u.tip.value.set(0,-1.36,0))
  u.rainTime.value=t+idle
  weather(dip)
  scene.fog.density=.027+.19*dip
  fill.intensity=.74+flash*.74
  key.intensity=.49+flash*.42
  rim.position.copy(u.bolt.value).normalize()
  rim.position.y=.51
  rim.intensity=1.81+flash*6.1
  fill.intensity*=1-.05*dip
  key.intensity*=1-.81*dip
  rim.intensity*=1-.31*dip
  fill.color.setRGB(.55-.16*dip,.72-.18*dip,1)
  key.color.setRGB(.46-.38*dip,.65-.22*dip,1)
  sea(renderer)
  sky(renderer,w,h)
  if(dip<1) reflect()
  renderer.setRenderTarget(post.sceneBuffer)
  renderer.render(scene,cam)
  post.finish(renderer)
  return f
}
if(capturing)capture(canvas,resize,render)
else play(canvas,resize,render)
