const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
  try{
    const [width,height]=String(process.env.RES||'1440x810').split('x').map(Number)
    const page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',console.error)
    page.on('console',m=>console.log(m.text().slice(0,4000)))
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?render')
    let now=Date.now()
    for(const t of process.argv.slice(2)) {
      if(!/^\d+(\.\d+)?$/.test(t))throw Error('Expected time in seconds')
      let data=await page.evaluate(t=>take(+t),t)
      fs.writeFileSync(path.join(__dirname,t+'.jpg'),Buffer.from(data,'base64'))
      console.log(t,Date.now()-now)
    }
  }finally{await browser.close()}
})()
