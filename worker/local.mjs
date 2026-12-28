// Loopback only. No real Google accounts, Cloudflare settings or Git credentials.
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {readFileSync,writeFileSync,existsSync,readdirSync,mkdirSync,statSync,unlinkSync,renameSync} from 'node:fs'
import {resolve,relative,dirname,extname,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {mock} from './mock.mjs'
const digest=data=>createHash('sha1').update(data).digest('hex')
const read = p => readFileSync(p,'utf8')
const root=resolve(import.meta.dirname,'..')
const port=Number(process.argv[2] || 8792)
if(![8792,8793].includes(port)) throw Error('Only practice or test ports allowed')
const folder=resolve(root,'../aiv-google-lab-'+port)
const address='http://127.0.0.1:'+port
function safe(base,path) {
  const p=resolve(base,path)
  if(!p.startsWith(base+sep) || path.includes(':') || path.includes('\\') || path.includes('..')) throw Error()
  return p
}
function sandbox() {
  const marker=resolve(folder,'.google-practice-v1')
  if(existsSync(folder)&&!existsSync(marker)) throw Error('Practice folder already exists')
  mkdirSync(folder,{recursive:true})
  writeFileSync(marker,'Local AIV editor only\n')
  execFileSync('python',['-X','utf8','-c',`
from pathlib import Path
import shutil, sys
out = Path(sys.argv[1])
for name in ('admin','sitegen','assets','.cache/media','content'):
    if name == 'content' and (out/name).exists():
        # Seed the English edition once. Never overwrite either edition on restart.
        if not (out/name/'en').exists(): shutil.copytree(Path(name)/'en',out/name/'en')
        continue
    if Path(name).is_dir(): shutil.copytree(name,out/name,dirs_exist_ok=True)
shutil.copyfile('build.py',out/'build.py')
`,folder],{cwd:root,windowsHide:true})
  const content=resolve(folder,'content')
  function scan(){
    const tree=[]
    for(const name of readdirSync(content,{recursive:true}).sort()) {
      const p=safe(content,name.split(sep).join('/'))
      if(!statSync(p).isFile()) continue
      const data=readFileSync(p)
      tree.push({path:relative(folder,p).split(sep).join('/'),sha:digest(data),size:data.length,type:'blob'})
    }
    return {tree,head:digest(JSON.stringify(tree))}
  }
  function build(head) {
    execFileSync('python',['-X','utf8','build.py'],{cwd:folder,env:{...process.env,GITHUB_SHA:head,SITE_URL:''},stdio:'pipe',windowsHide:true})
  }
  const store={...scan(), commit(input) {
    const backups=[]
    try {
      const {additions,deletions}=input.fileChanges
      for(const change of [...additions,...deletions]) {
        const p=safe(content,change.path.slice('content/'.length))
        backups.push([p,existsSync(p)?readFileSync(p):null])
        if(change.contents===undefined) unlinkSync(p)
        else {
          mkdirSync(dirname(p),{recursive:true})
          writeFileSync(p+'.tmp',Buffer.from(change.contents,'base64'));renameSync(p+'.tmp',p)
        }
      }
      const updated=scan()
      build(updated.head)
      Object.assign(store,updated)
      return updated.head
    } catch(e) {
      for(const [p,data] of backups.reverse()) {
        if(data) writeFileSync(p,data)
        else if(existsSync(p)) unlinkSync(p)
      }
      build(store.head)
      throw e
    }
  }}
  build(store.head)
  return store
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.yml':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4','.woff2':'font/woff2','.ico':'image/x-icon'}
function serveFile(u,store) {
  let path=decodeURIComponent(u.pathname.slice(1))
  if(path==='admin') return Response.redirect(address+'/admin/')
  if(!path || path.endsWith('/')) path+='index.html'
  const snapshot=path.startsWith('snapshot/')
  if(snapshot) {
    const prefix='snapshot/'+store.head+'/'
    if(!path.startsWith(prefix) || !store.tree.some(x=>x.path===path.slice(prefix.length))) return new Response('Unknown revision',{status:404})
    path=path.slice(prefix.length)
  }
  const p=safe(snapshot?folder:resolve(folder,'public'),path)
  if(!existsSync(p) || !statSync(p).isFile()) return new Response('Not found',{status:404})
  const h={'Content-Type':types[extname(p)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
  if(path==='admin/index.html') {
    h['X-Frame-Options']='DENY'
    h['Content-Security-Policy']="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    return new Response(read(p).replace('<head>','<head><meta name="aiv-session" content="sandbox">').replace(/<link[^>]+https:\/\/cdn\.jsdelivr\.net[^>]+>/g,''),{headers:h})
  }
  if(path.endsWith('.html')) h['Content-Security-Policy']="default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
  return new Response(readFileSync(p),{headers:h})
}
const cookieName='aiv-lab-'+port
const login=read(resolve(root,'sitegen/admin-login.html')).replace('{{LOGIN_URL}}','/practice')
  .replace('src="google-g.png"', 'src="/admin/google-g.png"')
const loginHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'"}
function startPage(denied=false) {
  return new Response(login.replace('<!-- local notice -->',denied
    ? '<p role="alert">등록되지 않은 계정입니다. 다른 계정을 선택하세요.</p>'
    : '<p>PC 연습용 · 실제 Google 계정을 사용하지 않습니다.</p>'),{headers:loginHeaders,status:denied?403:200})
}
function choose() {
  // A same-origin POST requires the real Origin header, even in the practice chooser.
  return new Response(login.replace('content="no-referrer"','content="same-origin"').replace("form-action 'none'","form-action 'self'").replace('<h1>홈페이지 편집실</h1>','<h1>연습 계정 선택</h1>')
    .replace(/<a href=.*?<\/a>/,'<form method="post"><button name="account" value="one">등록된 계정으로 입장</button><button name="account" value="visitor">등록되지 않은 계정 확인</button></form><p>연습용 계정으로만 진행합니다.</p>')
    .replace('    a {','    button { width:100%; cursor:pointer; margin-top:12px; font:inherit; }\n    button, a {')
    .replace('    a:hover','    button:hover, a:hover'),{headers:loginHeaders})
}
function leaveOrEnter(sid='') {
  return new Response(null,{status:303,headers:{Location:'/admin/','Set-Cookie':cookieName+'='+sid+'; Path=/; HttpOnly; SameSite=Strict'+(sid?'':'; Max-Age=0'),'Cache-Control':'no-store'}})
}

if(pathToFileURL(process.argv[1]).href===import.meta.url) {
  const store=sandbox()
  const lab=await mock(address,store)
  const server=createServer(async(req,res)=>{
    try {
      if(req.headers.host!=='127.0.0.1:'+port||!req.url.startsWith('/')||req.url.startsWith('//')) {res.writeHead(403);return res.end()}
      const u=new URL(req.url,address)
      if(u.origin!==address) {res.writeHead(403);return res.end()}
      const init={headers:req.headers,method:req.method}
      if(req.method==='POST') Object.assign(init,{body:req,duplex:'half'})
      const request=new Request(u,init)
      const sid=(req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.split('=')[1]
      let r
      if(u.pathname==='/practice') {
        if(req.method==='GET') r=choose()
        else if(req.method==='POST' && req.headers.origin===address && Number(req.headers['content-length'])<200) {
          lab.leave(sid)
          const next=await lab.enter(new URLSearchParams(await request.text()).get('account'))
          r=next?leaveOrEnter(next):startPage(true)
        } else r=new Response('Forbidden',{status:403})
      } else if(u.pathname==='/practice/logout') {
        lab.leave(sid)
        r=leaveOrEnter()
      } else if(u.pathname==='/admin/google-g.png') {
        r=new Response(readFileSync(resolve(root,'sitegen/google-g.png')),{headers:{'Content-Type':'image/png'}})
      } else if(u.pathname.startsWith('/api/')) r=await lab.handle(request,sid)
      else if(u.pathname==='/admin') r=Response.redirect(address+'/admin/')
      else if(u.pathname.startsWith('/admin/') && !lab.lookup(sid)) r=startPage()
      else r=serveFile(u,store)
      res.writeHead(r.status,Object.fromEntries(r.headers))
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch {if(!res.headersSent)res.writeHead(500);res.end('Local preview failed')}
  })
  server.listen(port,'127.0.0.1',()=>console.log('AIV practice '+address+'/admin/'))
}
