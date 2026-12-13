const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
  try{
    const p=await browser.newPage({viewport:{width:1440,height:810},offline:true})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await p.addInitScript(()=>{
      const C=AudioContext
      window.AudioContext=class extends C {constructor(){super();window.audio=this}}
      window.samples=[]
      requestAnimationFrame(function tick(t){
        if(document.body?.dataset.mode==='play')samples.push(t)
        requestAnimationFrame(tick)
      })
    })
    await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
    await p.waitForSelector('#wait',{state:'hidden',timeout:15000})
    await p.keyboard.press('Enter')
    await p.waitForSelector('body[data-mode=play]')
    await p.keyboard.press('h')
    assert(await p.evaluate(()=>document.body.classList.contains('quiet')))
    await p.keyboard.press('h')
    await p.waitForTimeout(19000)
    await p.screenshot({path:path.join(__dirname,'dive.jpg'),quality:92})
    await p.waitForSelector('body[data-mode=end]',{timeout:14000})
    await p.waitForTimeout(840)
    await p.screenshot({path:path.join(__dirname,'end.jpg'),quality:93})
    const status=await p.evaluate(()=>({seconds:(samples.at(-1)-samples[0])/1000,frames:samples.length,audio:audio.state,dim:[sea.width,sea.height]}))
    assert.equal(status.audio,'suspended')
    console.log(status)
    await p.locator('#go').click()
    await p.waitForTimeout(400)
    assert.equal(await p.evaluate(()=>audio.state),'running')
    assert.equal(await p.evaluate(()=>document.body.dataset.mode),'play')
    await p.keyboard.press('p')
    assert.equal(await p.evaluate(()=>document.body.dataset.mode),'paused')
    assert.deepEqual(errors,[])
    console.log('PASS offline start, immersion, finish, replay, pause')
  }finally{await browser.close()}
})()
