// Package only the compiled editor. Keep source, secrets and the local simulator out of static assets.
import {copyFileSync,mkdirSync,readFileSync,rmSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
const from=resolve(import.meta.dirname,'../admin')
const out=resolve(import.meta.dirname,'dist/assets/admin')
const html=readFileSync(resolve(from,'index.html'),'utf8')
if (!html.includes('name="aiv-version" content="session-v2"') || !html.includes('./app/'))
  throw Error('Run npm run build in admin-src first')
const names=readdirSync(resolve(from,'app'),{withFileTypes:true})
if (!names.every(f=>f.isFile() && /^[\w.-]+\.(?:js|css|woff2?|svg|png|wasm)$/.test(f.name)))
  throw Error('Unexpected file in admin/app')
rmSync(out,{recursive:true,force:true})
mkdirSync(out,{recursive:true})
mkdirSync(resolve(out,'app'),{recursive:true})
for (const file of ['index.html','config.yml',...names.map(f=>'app/'+f.name)]) copyFileSync(resolve(from,file),resolve(out,file))
console.log('Editor assets ready:',names.length)
