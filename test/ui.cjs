const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
 try{
  const errors=[]
  for(const [width,height] of [[1440,810],[390,844],[844,390]]){
    const touch=width<900
    const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
    p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text());console.log(m.text().slice(0,1000))})
    await p.addInitScript(()=>{const C=AudioContext;window.AudioContext=class extends C {constructor(){super();window.ac=this}}})
    await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
    await p.waitForSelector('#wait',{state:'hidden',timeout:5000})
    const mode=()=>p.evaluate(()=>document.body.dataset.mode)
    const shot=id=>p.screenshot({path:path.join(__dirname,id+width+'.jpg'),quality:94})
    await shot('cover')
    assert.equal(await mode(),'ready')
    await p.locator('#light').click();assert.equal(await p.locator('#light').getAttribute('aria-pressed'),'true')
    await p.locator('#light').click()
    if(touch)await p.locator('#go').tap()
    else await p.locator('#go').click()
    assert.equal(await mode(),'play')
    if(touch){await p.locator('#paddle').tap();await p.locator('#left').tap()}
    else{await p.keyboard.down('Space');await p.keyboard.down('KeyA');await p.mouse.move(600,300);await p.mouse.down();await p.mouse.move(496,321)}
    await p.waitForTimeout(950);await shot('play')
    if(!touch){await p.mouse.up();await p.keyboard.up('Space');await p.keyboard.up('KeyA')}
    await p.locator('#pause').click()
    await p.waitForTimeout(135)
    assert.equal(await mode(),'paused')
    assert.equal(await p.evaluate(()=>ac.state),'suspended')
    await p.locator('#go').click();assert.equal(await mode(),'play')
    await p.keyboard.press('m');assert.equal(await p.locator('#mute').getAttribute('aria-pressed'),'true')
    await p.keyboard.press('r');assert.equal(await mode(),'play')
    console.log('pass',width)
    await p.close()
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})()
