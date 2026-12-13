import * as T from 'three'
import {common,rng} from './lib'
import {swellShader} from './ocean'

const vshared=common+`
attribute vec4 seed;
varying vec2 st;
varying vec4 color;
uniform float rainTime;
uniform vec3 tip,hit;
uniform mat4 boatWorld;
uniform float viewHeight;
`
const rainVert=vshared+`
void main(){
  st=position.xy;
  vec3 speed=vec3(-6.2+seed.w*1.8,-13.-seed.w*5.,2.52);
  vec3 size=vec3(21.,13.,21.)*(seed.w>.38?1.:2.1);
  vec3 pos=mod((seed.xyz-.5)*size+speed*rainTime-eye,size)-size*.5+eye;
  vec4 view=modelViewMatrix*vec4(pos,1.);
  float z=max(-view.z,.02);
  vec3 motion=mat3(viewMatrix)*speed;
  vec2 axis=normalize(motion.xy+view.xy*motion.z/z);
  float width=max(.0021,.91*z/viewHeight);
  float alpha=(.017+.061*seed.z)*(.51+.56*storm);
  alpha*=smoothstep(.6,2.6,z)*(1.-smoothstep(10.,22.,z))*(1.-below);
  alpha*=smoothstep(-.3,.27,pos.y);
  view.xyz+=motion*position.y*mix(.006,.02,seed.y);
  view.xy+=vec2(axis.y,-axis.x)*width*position.x;
  gl_Position=projectionMatrix*view;
  color=vec4(vec3(.42,.58,.72)+cold*flash*1.75,alpha);
}`
const rainFrag=`
varying vec2 st;
varying vec4 color;
void main(){
  float mask=(1.-abs(st.x))*(1.-st.y*st.y);
  gl_FragColor=vec4(color.rgb,color.a*mask);
}`

const sprayVert=vshared+swellShader+`
void main(){
  st=position.xy;
  vec3 pos;
  float rad,alpha;
  float theta=seed.z*6.2831853;
  vec2 dir=vec2(cos(theta),sin(theta));
  float life=fract(t*mix(1.7,3.6,seed.x)+seed.w);
  float arc=4.*life*(1.-life);
  float flare=0.;
  if(seed.y<.52){
    // Salt spray stripped from breaking crests.
    vec2 base=(seed.zx-.5)*vec2(28.,25.)-vec2(3.,4.);
    vec4 swell=sea(base);
    float crest=smoothstep(.115,.5,swell.w);
    float wind=life*.57+seed.w*.54;
    pos=vec3(base.x-wind,swell.x+.024+.29*arc*crest,base.y+.24*wind);
    rad=.003+seed.w*.009;
    alpha=.23*arc*crest;
    if(seed.y<.055){
      rad=.57+seed.x*.39;
      alpha=.089*arc*crest;
      flare=1.;
    }
  }else if(seed.y<.77){
    // Bow wave, paddle eddies and rain hitting the hull.
    float side=seed.w>.5?1.:-1.;
    float along=seed.x*4.2-2.1+.16*sin(2.*t+theta);
    vec2 edge=vec2(side*.45*(1.-pow(abs(along)/2.3,1.83)),along);
    vec3 p=(boatWorld*vec4(edge.x,.0,edge.y,1.)).xyz;
    pos=p+vec3(side*life*(seed.z+.23)*.29,0.,.46*life);
    if(seed.y>.718){
      pos=tip+vec3(dir.x,0.,dir.y)*(.047+life*.42);
    }
    vec4 sw=sea(pos.xz);
    float chop=textureLod(oceanMap,pos.xz/12.,0.).x;
    float h=sw.x+chop;
    float push=smoothstep(-.24,.21,h-p.y);
    if(seed.y>.718)push=drive*(1.-smoothstep(.0,.28,tip.y-h));
    pos.y=h+.14*arc*(seed.z+.46)*(.18+push);
    rad=mix(.001,.007,seed.w);
    alpha=arc*(.026+.48*push);
    if(seed.y>.718)alpha*=push;
    if(seed.y<.535){
      rad=.13;
      alpha*=.09;
      flare=1.;
    }
  }else {
    // Ballistic splash curtain as the paddler goes overboard.
    float age=impact+.086-seed.x*.25;
    float power=1.25+seed.w*4.3;
    float speed=.9+seed.y*1.6;
    float radius=.23+seed.x*.24+age*speed;
    pos=hit+vec3(dir.x*radius,age*(power-age*8.),dir.y*radius*.65);
    rad=.003+.019*seed.z*seed.z*seed.x;
    alpha=smoothstep(0.,.082,age)*(1.-smoothstep(.22,.92,age))*.83;
    if(seed.y>.976){
      rad=.065+seed.w*.085;
      alpha*=.16;
      flare=1.;
    }
  }
  vec3 warm=amber*.19/(.19+dot(pos-lamps,pos-lamps));
  color=vec4(vec3(.34,.49,.62)+cold*flash+warm,alpha*(1.-below));
  vec4 view=modelViewMatrix*vec4(pos,1.);
  rad=max(rad,-view.z*.71/viewHeight);
  view.xy+=rad*position.xy*vec2(1.,mix(1.45,.51,flare));
  gl_Position=projectionMatrix*view;
}`
const sprayFrag=`
varying vec2 st;
varying vec4 color;
void main(){
  float a=max(0.,1.-dot(st,st));
  gl_FragColor=vec4(color.rgb,color.a*a*a);
}`
const bubbleVert=vshared+`
varying float kind;
void main(){
  st=position.xy;
  float age=max(0.,impact);
  vec3 p;
  kind=seed.w;
  float rad,alpha;
  if(seed.w<.56){
    // Pinpoint silt drifting under the storm.
    p=(seed.xyz-.5)*vec3(12.,8.,14.);
    p.x+=.057*t;
    p.y+=.086*sin(t*.48+17.*seed.y)-2.;
    p.z+=.032*t;
    rad=.001+.003*seed.z;
    alpha=.18+.2*seed.x;
  }else{
    float theta=seed.x*6.283185;
    float r=.054+seed.z*(.24+.38*seed.w)+.11*age;
    float y=-.32-3.4*seed.y+age*(.57+.34*seed.z);
    p=hit+vec3(r*cos(theta),0.,r*sin(theta));
    p.y=y-.38;
    p.x+=.44+.17*sin(5.*t+19.*seed.x)+.25*age;
    p.z+=.3+.097*cos(9.*t+7.*seed.w);
    if(seed.w>.87) {
      p=vec3(3.6+seed.y*1.18,-4.1+seed.x*2.84+age*.94,2.+2.*(seed.z-.5));
    }
    rad=.004+.031*pow(fract(seed.z*43.),5.);
    alpha=.42+.54*seed.z;
  }
  vec4 view=modelViewMatrix*vec4(p,1.);
  rad=max(rad,-view.z*.8/viewHeight);
  view.xy+=position.xy*rad*vec2(1.13,.97+.14*sin(7.*t+seed.y*23.));
  alpha*=below*smoothstep(.08,.44,-view.z)*(1.-smoothstep(3.,9.,-view.z))*(1.-smoothstep(-.74,.0,p.y));
  color=vec4((vec3(.19,.49,.57)+flash*cold)*(1.+p.y*.07),alpha);
  gl_Position=projectionMatrix*view;
}`
const bubbleFrag=`
varying float kind;
varying vec2 st;
varying vec4 color;
void main(){
  float d=length(st);
  if(d>1.) discard;
  float ring=smoothstep(.55,.9,d)*(1.-smoothstep(.93,1.,d));
  float shine=pow(max(dot(st,vec2(-.5,.86)),0.),4.);
  float arc=exp(-dot(st-vec2(-.29,.51),st-vec2(-.29,.51))*26.);
  float a=kind<.56?1.-d:.19+.61*ring+.53*arc;
  vec3 c=color.rgb*(kind<.56?1.:.04+.74*ring+4.*shine+1.71*arc);
  gl_FragColor=vec4(c,a*color.a);
}
`

export function makeWeather(scene,u) {
  const r=rng(1836)
  function batch(n,vert,frag,order){
    const geo=new T.InstancedBufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
    geo.setIndex([0,1,2,1,3,2])
    geo.setAttribute('seed',new T.InstancedBufferAttribute(Float32Array.from({length:n*4},()=>r()),4))
    geo.instanceCount=n
    const mesh=new T.Mesh(geo,new T.ShaderMaterial({uniforms:u,vertexShader:vert,fragmentShader:frag,
      depthWrite:false,transparent:true}))
    mesh.frustumCulled=false
    mesh.renderOrder=order
    scene.add(mesh)
    return mesh
  }
  const drops=batch(21500,rainVert,rainFrag,6)
  const spray=batch(10400,sprayVert,sprayFrag,5)
  const bubbles=batch(3100,bubbleVert,bubbleFrag,7)
  return dip=>{
    drops.visible=spray.visible=dip<1
    bubbles.visible=dip>0
  }
}
