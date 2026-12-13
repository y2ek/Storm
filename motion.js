import {Euler,Quaternion} from 'three'
import {clamp,mix,smooth,v3} from './lib'
import {level} from './ocean'

export const duration=23.6, plunge=17.45
// onset, procedural path, bearing in radians from north, range, power, cloud height ratio
export const strikes=[
  [0,55,-.184,218,1,.5],[3.27,1,-.995,321,.75,.41],
  [6.82,19,.024,540,.71,.54],[9.14,4,-.587,198,.87,.58],
  [12.55,16,-.237,374,.8,.44],[14.11,77,-1.149,151,.68,.52],
  [16.55,19,-.27,108,1.26,.61],[20.64,61,-.72,257,.89,.6]
]
const {sin,cos,exp,atan,abs,PI}=Math
export function frame(t,lean=0,push=0) {
  const a=t-plunge,fold=smooth(-.78,.20,a)
  const storm=.65+.35*smooth(0,plunge,t)
  const fade=smooth(-3,-.95,a)
  const stroke=(.46+.54*push)*(1-smooth(-1.2,-.4,a))
  const br=a+.5
  const yaw=.08*sin(t*.52)+.105*sin(t*.88+.12)+.17*lean
  const sample=(x,z)=>level(cos(yaw)*x+sin(yaw)*z,cos(yaw)*z-sin(yaw)*x,t,storm,br)
  const h=sample(0,0), fore=sample(0,-1.45),aft=sample(0,1.45)
  const hullY=-.041+h*.48+(fore+aft)*.17+(sample(-.47,0)+sample(.47,0))*.09
  const pitch=clamp(atan((fore-aft)/2.9)*.85,-.31,.31)
  const twist=atan((sample(.71,0)-sample(-.71,0))/1.42)
  const wind=.079*sin(t*2.54)+.061*sin(1.52*t+.2)+.06*sin(3.7*t)*storm
  const raw=twist*.61+wind*(1-.49*push)
  const roll=clamp(raw-.235*lean-.68*exp(-(((a+.19)/.42)**2))+.19*exp(-(((a-.51)/.41)**2)),-1.06,.47)
  const strain=clamp(1.75*abs(roll)+1.14*abs(pitch))
  let strike=strikes[0]
  for(const info of strikes) if(t>=info[0])strike=info
  const age=t-strike[0],strength=strike[4]
  const pulse=(at,decay)=>age<at?0:exp((at-age)/decay)
  const power=strength*(pulse(0,.127)+.55*pulse(.106,.087)+.33*pulse(.29,.11))
  const next=strikes[strikes.indexOf(strike)+1]
  const buildup=next ? next[4]*.071*exp(-(((next[0]-t-.14)/.084)**2)) : 0
  const flash=power*.52+strength*.106*pulse(0,.53)+buildup
  const down=smooth(.19,3.6,a)
  return {t,a,br,fold,storm,fade,stroke,yaw,hullY,pitch,roll,strain,lean,raw,
    strike,age,power,flash,down}
}

const travelling=t=>smooth(1,7,t)-smooth(10,16,t)
export const heading=t=>.65+.103*sin(t*.61)-.38*travelling(t)+.27*smooth(-3,-.95,t-plunge)

export function rig(craft,cam,f,orbit=0) {
  const {boat,man,pose}=craft
  const {t,a,br,fold,storm,stroke,yaw,hullY,pitch,roll,lean,fade,down}=f

  boat.position.set(-1.65*down,hullY,-3.1*down)
  boat.rotation.set(pitch,yaw-.27*down,roll,'YXZ')
  const hit=v3(1.31,0,.49)
  const surface=(x,z)=>level(x,z,t,storm,br)
  hit.y=surface(hit.x,hit.z)
  const moving=smooth(-.62,.21,a)
  const depth=smooth(.03,3.1,a)
  const hips=v3(0,.285,.38)
  hips.x=.17*fold
  hips.y+=.19*fold
  boat.updateMatrixWorld(true)
  hips.applyMatrix4(boat.matrixWorld)
  const floating=v3(hit.x+depth*.54,hit.y-.29-1.56*depth,hit.z-.35*depth)
  floating.y=mix(floating.y,-1.96+.14*sin(t*2.2)-.38*down,depth)
  hips.lerp(floating,moving)
  hips.y+=sin(PI*moving)*.23
  man.position.copy(boat.worldToLocal(hips))
  man.rotation.set(-.25*fold+.47*depth,.19*fold+.47*depth,
    -fold*(1.52+roll)+depth*.89-.15*depth*sin(3*t),'ZXY')
  if(depth>0){
    const free=new Quaternion().setFromEuler(new Euler(.19+.14*sin(1.83*t),.39+.25*cos(1.5*t),-.63-.18*sin(2*t),'ZXY'))
    const local=boat.quaternion.clone().invert().multiply(free)
    man.quaternion.slerp(local,smooth(.48,2.7,a))
  }
  pose(t,lean,fold,stroke,depth)
  // The camera starts on the starboard quarter and follows the paddler through the surface.
  const approach=travelling(t)
  const angle=heading(t)+orbit*(1-fold)
  const close=exp(-(((t-7.93)/2.24)**2))
  let range=5.39-.29*sin(t*.82)-.64*approach-.64*fade-1.35*close
  const width=cam.aspect
  const portrait=clamp((1.45-width)*1.06)
  range*=1+portrait*.48
  const x=range*sin(angle), z=range*cos(angle)
  const camH=Math.max(hullY+1.48+.22*cos(t*.81)-.28*approach,surface(x,z)+.38)
  const camX=mix(x,4.07-.12*down,smooth(-.45,1.53,a))
  const camZ=mix(z,2.25-.97*down,smooth(-.45,2.5,a))
  const lower=smooth(.035,1.16,a)
  let camY=mix(camH,surface(camX,camZ)-1.69-.95*down,lower)
  camY+=.72*exp(-((a-.06)**2)/.35)
  camY=mix(camY,-2.91-.48*down+.08*sin(3.4*t),smooth(.51,2.3,a))
  const look=v3(.28-.48*portrait,hullY+1.05+.053*sin(t*.62)-.11*close,-.53+.68*portrait)
  look.lerp(v3(1.06,hit.y+.23,.4),smooth(-.61,.17,a))
  look.lerp(v3(1.49,-1.32-.4*down,-.1),smooth(.18,2.1,a))
  const boom=f.age-f.strike[3]/343
  const shake=boom>0?exp(-boom*6)*.012*clamp(175/f.strike[3],.24,1):0
  cam.position.set(camX,camY+shake*sin(t*79.),camZ)
  cam.up.set(0,1,0)
  cam.lookAt(look)
  cam.rotateZ(.026*sin(1.4*t)+.026*sin(.74*t)+.062*roll+shake*cos(t*89)-.47*smooth(-.4,1.,a)+.63*smooth(.9,4.,a))
  cam.fov=49+portrait*16+3.3*fade+8*lower
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  f.hit=hit
  f.dip=smooth(-.16,.27,surface(camX,camZ)-camY)
  return f
}

export function soundStep(sound,f,prev){
  sound.update(f.t,f.storm,f.dip,f.strain,f.stroke)
  for(const [time,seed,bearing,range,power] of strikes)
    if(prev<time && f.t>=time) sound.thunder(range,clamp((bearing+.53)*1.38,-1,1),power,time)
  if(prev<plunge && f.t>=plunge)sound.splash(plunge)
}
