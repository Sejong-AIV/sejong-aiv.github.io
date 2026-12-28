// Package the dashboard upload as one ES module, without local emulators or secrets.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
const root=import.meta.dirname
const source=readFileSync(resolve(root,'index.mjs'),'utf8')
const util=readFileSync(resolve(root,'../admin-src/src/lib/util.js'),'utf8')
const parser=util.match(/export function parseEntry\(text\) \{[\s\S]*?\n\}/)?.[0]
if(!parser) throw Error('Check parseEntry before deploying')
const script=source.replace(/^import \{ parseEntry \} from .*$/m,()=>parser)
  .replace(/^export (?!default )/gm,'').replaceAll('\r\n','\n').trimEnd()
if(/^import /m.test(script)) throw Error('Unexpected dependency')
const dir=resolve(process.argv[2]||resolve(root,'../.cache/worker'))
mkdirSync(dir,{recursive:true})
writeFileSync(resolve(dir,'worker.mjs'),script)
console.log('worker.mjs',script.length,'characters',script.split('\n').length,'lines')
