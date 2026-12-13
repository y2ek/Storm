const {chromium}=require('playwright-core')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {pathToFileURL}=require('node:url')
const path=require('node:path'),fs=require('node:fs')
const fps=60
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
  try{
    const page=await browser.newPage({viewport:{width:1920,height:1080}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href+'?render')
    const {duration,track}=await page.evaluate(rate=>mixdown(rate),fps)
    const audio=Buffer.from(track,'base64')
    if(audio.length!==48000*duration*2*4)throw Error('Unexpected audio duration')
    const pcm=new Float32Array(audio.buffer,audio.byteOffset,audio.length/4)
    let peak=0,energy=0
    for(const v of pcm){peak=Math.max(peak,Math.abs(v));energy+=v*v}
    console.log({duration,peak,rms:Math.sqrt(energy/pcm.length)})
    const ff=spawn('ffmpeg',[
      '-hide_banner','-y','-loglevel','error','-thread_queue_size','128','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','pipe:0',
      '-f','f32le','-ar','48000','-ac','2','-i','pipe:3',
      '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,fade=t=out:st='+(duration-.89)+':d=0.87',
      '-af','afade=t=out:st='+(duration-1.23)+':d=1.21',
      '-c:v','libx264','-threads','10','-preset','fast','-crf','17','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
      '-c:a','aac','-b:a','224k','-movflags','+faststart','-metadata','title=孤舟 · ADRIFT',path.join(__dirname,'Adrift.mp4')
    ],{stdio:['pipe','ignore','inherit','pipe']})
    const ended=once(ff,'exit')
    ff.stdio[3].end(audio)
    for(let i=0;i<Math.round(fps*duration);i++){
      const jpg=Buffer.from(await page.evaluate(time=>take(time),i/fps),'base64')
      if(errors.length)throw Error(errors.join('\n'))
      if(!i)fs.writeFileSync(path.join(__dirname,'cover.jpg'),jpg)
      if(!ff.stdin.write(jpg))await once(ff.stdin,'drain')
      if(i%240===0)console.log('frame',i)
    }
    ff.stdin.end()
    const [exit]=await ended
    if(exit)throw Error('FFmpeg exit '+exit)
  }finally{await browser.close()}
})()
