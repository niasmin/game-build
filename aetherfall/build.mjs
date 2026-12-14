import {build} from 'esbuild'
import fs from 'node:fs'
import {join} from 'node:path'
const read=name=>fs.readFileSync(join('public',name),'utf8')
const uri=(name,type)=>'data:'+type+';base64,'+fs.readFileSync(join('public',name)).toString('base64')
const out=process.argv[2]||'dist'
fs.mkdirSync(out,{recursive:true})
const assets=Object.fromEntries(fs.readdirSync('public/art').filter(f=>f.endsWith('.webp')).map(f=>[f.slice(0,-5),uri('art/'+f,'image/webp')]))
await build({entryPoints:['realm/realm.js'],outfile:'public/realm.js',format:'esm',bundle:true,minify:true,target:'es2021'})
const compiled=await build({entryPoints:['public/app.js'],format:'iife',bundle:true,minify:true,write:false,target:'es2021'})
const js=compiled.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const css=(read('style.css')+read('game.css')+read('adventure.css')+read('socialUI.css')+read('progressUI.css')).replace(/url\('([^']+)'\)/g,(_,f)=>'url('+uri(f,'font/woff2')+')')
const notices=['fonts/noto-serif-thai.txt','fonts/noto-sans-thai.txt','fonts/cinzel.txt','lucide-license.txt','three-license.txt','textures.txt'].map(read).join('\n')
const html=read('index.html').replaceAll('crest.svg',uri('crest.svg','image/svg+xml'))
 .replace(/<link rel="preload".*>/,'')
 .replace(/<link href="style.css".*>/,()=>'<style>'+css+'</style>')
 .replace(/<link href="(?:game|adventure|progressUI|socialUI).css".*>/g,'')
 .replace(/src="art\/(hero\d|vista).webp"/g,'data-art="$1"')
 .replace(/<script type="module".*<\/script>/,()=>`<!--${notices}-->
<script>window.assets=${JSON.stringify(assets)};
document.querySelectorAll('[data-art]').forEach(el=>el.src=window.assets[el.dataset.art]);
${js}</script>`)
fs.writeFileSync(join(out,'Aetherfall.html'),html)

// Static package for a dedicated directory, including the standalone game.
fs.writeFileSync(join(out,'index.html'),html)
for(const file of ['manifest.webmanifest','sw.js','star192.png','star512.png','news.html'])
  fs.copyFileSync(join('public',file),join(out,file))
