/** Pack the Vite build into one offline HTML file. No network requests at runtime. */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { extname,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const dir=fileURLToPath(new URL('../dist/',import.meta.url))
const read=path=>readFileSync(resolve(dir,path))
const mime={'.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2'}
function data(file){
 const type=mime[extname(file)]
 if(!type)throw Error('Unknown asset '+file)
 return 'data:'+type+';base64,'+read(file).toString('base64')
}
const assets={}
for(const file of readdirSync(dir,{recursive:true})){
 if(file.startsWith('assets/')||!mime[extname(file)])continue
 assets['./'+file.replaceAll('\\','/')]=data(file)
}
let html=read('index.html').toString()
const js=read(html.match(/<script [^>]+src="([^"]+)"/)[1]).toString()
const cssPath=html.match(/<link rel="stylesheet" [^>]*href="([^"]+)"/)[1]
const css=read(cssPath).toString().replace(/url\(\s*["']?([^)"']+\.woff2?)["']?\s*\)/g,(_,name)=>'url('+data('assets/'+name.split('/').pop())+')')
html=html.replace(/<link rel="stylesheet".*?>/,()=>'<style>'+css+'</style>')
 .replace(/<script [^>]+src="[^"]+"><\/script>/,'')
 .replaceAll('./seal.svg',assets['./seal.svg'])
let entry=js.replaceAll('./seal.svg',assets['./seal.svg']).replace(/<\/script/gi,'<\\/script')
if(assets['./map.webp'])entry=entry.replaceAll('./map.webp',assets['./map.webp'])
delete assets['./seal.svg'];delete assets['./map.webp']
html=html.replace('</body>',()=>'<script>window.__pack='+JSON.stringify(assets)+'</script><script type="module">'+entry+'</script></body>')
writeFileSync(resolve(dir,'Barovia.html'),html)
console.log('Portable build',Buffer.byteLength(html),'bytes')
