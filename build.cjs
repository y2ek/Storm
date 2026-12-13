const fs=require('node:fs'),esbuild=require('esbuild'),path=require('node:path')
const root=__dirname
const js=esbuild.buildSync({entryPoints:[path.join(root,'main.js')],minify:true,bundle:true,write:false,legalComments:'inline'}).outputFiles[0].text
const license=fs.readFileSync(path.join(path.dirname(require.resolve('three')),'../LICENSE'),'utf8')
const html=fs.readFileSync(path.join(root,'shell.html'),'utf8').replace('/*bundle*/',()=>'/*!\n'+license+'*/\n'+js.replace(/<\/script>/gi,'<\\/script>'))
fs.writeFileSync(path.join(root,'index.html'),html)
