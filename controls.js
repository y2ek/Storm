import {Soundscape} from './sound'
import {clamp,smooth} from './lib'
import {duration,soundStep} from './motion'

export function play(canvas,resize,render) {
  const $=sel=>document.querySelector(sel)
  const sound=new Soundscape()
  const keys=new Set()
  let mode='ready',elapsed=0,previous=-1,drag=null,lean=0,stroke=0,orbit=0,targetOrbit=0
  let muted=false,soft=matchMedia('(prefers-reduced-motion: reduce)').matches
  let now=performance.now(),intro=0,quality=1,frameTime=0,frames=0
  let lastMouse=now
  function fit(){
    const scale=Math.min(devicePixelRatio||1,2,Math.sqrt(2390000/(innerWidth*innerHeight)))*quality
    resize(Math.max(4,Math.round(innerWidth*scale)),Math.max(4,Math.round(innerHeight*scale)))
    paint()
  }
  function paint(){
    const drift=.102*Math.sin(intro*.52)*(1-smooth(0,1.4,elapsed))
    const f=render(elapsed,lean,stroke,orbit,intro*.34,soft,drift)
    if(mode==='play') {
      soundStep(sound,f,previous)
      previous=elapsed
      $('#pointer').style.transform='rotate('+(-clamp(f.roll,-.55,.55)*58)+'deg)'
      $('.hint').style.opacity=elapsed<5.4 || performance.now()-lastMouse<1600?'1':'0'
      const show=1-smooth(14.9,16.3,elapsed)
      $('.help').style.opacity=show
      $('.help').style.visibility=show===0?'hidden':'visible'
      $('header').style.opacity=performance.now()-lastMouse>2100?'.33':'1'
      if(elapsed>=duration) change('end')
    }
    return f
  }
  function clearInput(){
    keys.clear()
    drag=null
    targetOrbit=0
    document.querySelectorAll('.touch button').forEach(el=>el.classList.remove('pressed'))
  }
  function change(next){
    mode=next
    document.body.dataset.mode=mode
    clearInput()
    if(mode!=='play')document.body.classList.remove('quiet')
    $('header').style.opacity='1'
    $('#label').textContent=mode==='end'?'再次起航':mode==='paused'?'继续航行':'进入风暴'
    $('#startIcon').setAttribute('d',mode==='end'?'M4 12a8 8 0 1 0 3-6L4 9m0-6v6h6':'M5 3 21 12 5 21Z')
    mark('pause',mode==='paused','暂停 (P)','继续 (P)')
    if(mode==='end') {
      sound.mute(true)
      setTimeout(()=>{if(mode==='end')sound.pause(true)},175)
    } else if(mode!=='ready')sound.pause(mode==='paused')
    lastMouse=now=performance.now()
  }
  function start(){
    if(mode!=='ready')intro=0
    elapsed=lean=stroke=orbit=0
    previous=-1
    sound.mute(muted)
    sound.start()
    change('play')
    paint()
  }
  function pause(){
    if(mode==='play'||mode==='paused') change(mode==='play'?'paused':'play')
  }
  function go(){
    if(mode==='paused')pause()
    else if(mode!=='play')start()
  }
  function mark(id,active,normal,alternate){
    const button=$('#'+id)
    button.setAttribute('aria-pressed',String(active))
    button.setAttribute('aria-label',active?alternate:normal)
  }
  function mute(){
    muted=!muted
    if(mode!=='end')sound.mute(muted)
    mark('mute',muted,'静音 (M)','打开声音 (M)')
  }
  function updateFlash(){
    mark('light',soft,'减弱闪光','恢复闪光')
    $('#warning').textContent=soft?'已减弱闪光':'含闪电强光'
  }
  async function full(){
    if(!document.fullscreenEnabled)return
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{ /* Fullscreen may be unavailable in embedded browsers. */ }
  }
  if(!document.fullscreenEnabled)$('#fullscreen').style.display='none'
  document.addEventListener('fullscreenchange',()=>mark('fullscreen',!!document.fullscreenElement,'全屏 (F)','退出全屏 (F)'))
  $('#go').onclick=go
  $('#pause').onclick=pause
  $('#mute').onclick=mute
  $('#light').onclick=()=>{soft=!soft;updateFlash();paint()}
  $('#fullscreen').onclick=full
  document.addEventListener('pointerdown',()=>{lastMouse=performance.now()})
  document.addEventListener('pointermove',()=>{lastMouse=performance.now()})
  for(const [selector,code] of [['#left','KeyA'],['#right','KeyD'],['#paddle','Space']]){
    const el=$(selector)
    el.onpointerdown=e=>{
      el.setPointerCapture(e.pointerId)
      el.classList.add('pressed')
      keys.add(code)
    }
    el.onlostpointercapture=()=>{keys.delete(code);el.classList.remove('pressed')}
  }
  canvas.onpointerdown=e=>{
    if(mode!=='play'||drag)return
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,angle:orbit,id:e.pointerId}
  }
  canvas.onpointermove=e=>{
    if(drag && e.pointerId===drag.id)targetOrbit=clamp(drag.angle-(e.clientX-drag.x)*1.82/innerWidth,-.99,.86)
  }
  canvas.onlostpointercapture=()=>{drag=null;targetOrbit=0}
  addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(e.code==='Enter' && e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return
    if(['Space','ArrowLeft','ArrowRight','Enter'].includes(e.code))e.preventDefault()
    if(e.repeat)return
    switch(e.code){
      case 'Space':case 'Enter':
        if(mode!=='play')go()
        else if(e.code==='Enter')pause()
        break
      case 'KeyR':start();break
      case 'KeyP':case 'Escape':pause();break
      case 'KeyM':mute();break
      case 'KeyF':full();break
      case 'KeyH':if(mode==='play')document.body.classList.toggle('quiet');break
    }
    keys.add(e.code)
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('blur',clearInput)
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')pause()})
  addEventListener('resize',fit)
  function tick(ts){
    requestAnimationFrame(tick)
    if(document.hidden||mode==='paused'||mode==='end')return
    const raw=(ts-now)/1000
    if(mode==='ready' && raw<1/31)return
    now=ts
    const dt=clamp(raw,0,.125)
    if(mode==='ready')intro+=dt
    else{
      elapsed=Math.min(duration,elapsed+dt)
      const key=(...names)=>+names.some(n=>keys.has(n))
      const shift=key('ArrowRight','KeyD')-key('ArrowLeft','KeyA')
      lean+=(shift*(1-smooth(15.9,16.7,elapsed))-lean)*(1-Math.exp(-6.4*dt))
      stroke+=(key('Space')-stroke)*(1-Math.exp(-5.2*dt))
      orbit+=(targetOrbit-orbit)*(1-Math.exp(-(drag?9:2.3)*dt))
      if(raw>0 && frames++>5)frameTime+=dt
      if(frames>=37){
        if(frameTime/31>.038 && quality>.53) {
          quality=Math.max(.5,quality*.79)
          fit()
        }
        frames=frameTime=0
      }
    }
    paint()
  }
  updateFlash()
  fit()
  $('#wait').hidden=true
  now=performance.now()
  requestAnimationFrame(tick)
}

// Render a deterministic, interface-free shot and its sample-aligned stereo mix.
export function capture(canvas,resize,render){
  resize(innerWidth,innerHeight)
  render(0)
  document.querySelector('#wait').hidden=true
  document.body.classList.add('quiet')
  window.take=(t,lean=0,stroke=0,orbit=0)=>{
    render(t,lean,stroke,orbit)
    return canvas.toDataURL('image/jpeg',.97).split(',')[1]
  }
  window.mixdown=async(fps=60)=>{
    const ctx=new OfflineAudioContext(2,Math.round(48000*duration),48000)
    const sound=new Soundscape(ctx)
    await sound.start()
    let prev=-1
    for(let i=0;i<fps*duration;i++){
      const t=i/fps
      const f=render(t,0,0,0,0,false,0,true)
      soundStep(sound,f,prev)
      prev=t
    }
    const b=await ctx.startRendering()
    const l=b.getChannelData(0),r=b.getChannelData(1),stereo=new Float32Array(b.length*2)
    for(let i=0;i<b.length;i++){stereo[2*i]=l[i];stereo[2*i+1]=r[i]}
    const bytes=new Uint8Array(stereo.buffer)
    let chunks=[]
    for(let i=0;i<bytes.length;i+=0x6000)chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+0x6000))))
    return {duration,track:chunks.join('')}
  }
}
