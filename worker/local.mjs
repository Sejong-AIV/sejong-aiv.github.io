// Local-only GitHub and D1 stand-ins. No outbound HTTP, Git credentials or repository writes.
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {readFileSync,writeFileSync,existsSync,readdirSync,mkdirSync,statSync,unlinkSync,renameSync} from 'node:fs'
import {resolve,relative,dirname,extname,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {service,repo} from './index.mjs'
const random=()=>randomBytes(32).toString('base64url')
const digest=(data,algo='sha1')=>createHash(algo).update(data).digest(algo==='sha1'?'hex':'base64url')
const read = p => readFileSync(p,'utf8')
const root=resolve(import.meta.dirname,'..')
const folder=resolve(root,'../aiv-auth-lab')
const address='http://127.0.0.1:8790'
export function database(file=':memory:') {
  const db=new DatabaseSync(file)
  return {prepare(q) {
    const statement=db.prepare(q)
    const bind=(...values)=>({
      first:async()=>statement.get(...values),
      run:async()=>({meta:statement.run(...values)})
    })
    return {...bind(),bind}
  },db}
}
export function mock(origin,store,DB=database()) {
  const secret=random(),codes=new Map()
  const model={appWrite:true, canWrite:true, userId:10001, repoCount:1, refreshes:0, DB}
  function authorize(q,role) {
    if(!['owner','visitor'].includes(role) || !q.get('state') || !q.get('code_challenge')) return new Response('Invalid',{status:400})
    const code=random()
    codes.set(code,{challenge:q.get('code_challenge'),role,expires:Date.now()+60_000})
    for(const [key,v] of codes) if(v.expires<Date.now()) codes.delete(key)
    const url=new URL('/auth/callback',origin)
    url.searchParams.set('state',q.get('state'));url.searchParams.set('code',code)
    return Response.redirect(url,303)
  }
  async function transport(url,opts) {
    const json=Response.json
    if(url==='https://github.com/login/oauth/access_token') {
      const values=new URLSearchParams(opts.body)
      if(values.get('client_secret')!==secret) throw Error()
      let role
      if (values.get('grant_type')==='refresh_token' && values.get('refresh_token')?.startsWith('mock-renew-')) {
        role='owner'; model.refreshes++
      } else {
        const c=codes.get(values.get('code'))
        codes.delete(values.get('code'))
        if(!c || c.expires<Date.now() || c.challenge!==digest(values.get('code_verifier'),'sha256')) return json({}, {status:400})
        role=c.role
      }
      return json({access_token:'mock-'+role+'-'+random(),refresh_token:'mock-renew-'+random(),expires_in:28800})
    }
    if(!url.startsWith('https://api.github.com/')) throw Error()
    const user=opts.headers.Authorization.startsWith('Bearer mock-owner-')
    const path=url.slice('https://api.github.com'.length)
    if(path==='/user') return json({id:user?model.userId:1,login:user?(model.userId===10001?'owner':'collaborator'):'visitor'})
    if(!user) return json({}, {status:403})
    if(path==='/user/installations') return json({installations:[{id:10002,account:{id:10001},repository_selection:'selected',permissions:{contents:model.appWrite?'write':'read'}}]})
    const info={id:10003,full_name:repo,permissions:{push:model.canWrite}}
    if(path==='/user/installations/10002/repositories') return json({total_count:model.repoCount,repositories:[info]})
    if(path==='/repos/'+repo) return json(info)
    if(path==='/repos/'+repo+'/git/ref/heads/main') return json({object:{sha:store.head}})
    if(path==='/repos/'+repo+'/git/trees/'+store.head+'?recursive=1') return json({tree:store.tree})
    if(path==='/graphql' && model.canWrite && opts.method==='POST') {
      const input=JSON.parse(opts.body).variables.input
      if(input.expectedHeadOid!==store.head || input.branch.branchName!=='main' || input.branch.repositoryNameWithOwner!==repo) return json({errors:[{}]})
      const oid=await store.commit(input)
      return json({data:{createCommitOnBranch:{commit:{oid}}}})
    }
    return json({},{status:404})
  }
  const handler=service({origin,owner:10001,installation:10002,repository:10003,client:'local-simulation',transport,authorize:origin+'/practice'})
  return Object.assign(model,{authorize,handle:req=>handler(req,{DB,GITHUB_CLIENT_SECRET:secret})})
}
function safe(base,path) {
  const p=resolve(base,path)
  if(!p.startsWith(base+sep) || path.includes(':') || path.includes('\\') || path.includes('..')) throw Error()
  return p
}
function sandbox() {
  const marker=resolve(folder,'.practice-v1')
  if(existsSync(folder)&&!existsSync(marker)) throw Error('Practice folder already exists')
  mkdirSync(folder,{recursive:true})
  writeFileSync(marker,'Local AIV editor only\n')
  execFileSync('python',['-X','utf8','-c',`
from pathlib import Path
import shutil, sys
out = Path(sys.argv[1])
for name in ('admin','sitegen','assets','.cache','content'):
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
function practice(u) {
  const params=u.searchParams
  if(!['state','code_challenge'].every(k=>/^[\w-]{43}$/.test(params.get(k)))) return new Response('Invalid',{status:400})
  return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIV · 연습 계정 선택</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#f3f6fa;color:#102e57;font:15px/1.65 system-ui}main{background:white;width:min(82%,360px);padding:32px;box-sizing:border-box;border:1px solid #dde5ef;border-radius:18px}p{color:#54627a;word-break:keep-all}h1{font-size:23px}button,a{display:block;text-align:center;width:100%;font:inherit;margin-top:12px;border:0;border-radius:9px;color:#102e57;padding:10px 0;cursor:pointer}button:first-of-type{background:#102e57;color:white}</style><main><b>AIV · PC 연습용</b><h1>연습 계정 선택</h1><p>로그인과 권한 확인을 이 PC에서 재현합니다. 실제 계정 정보는 필요하지 않습니다.</p><form method="post"><button name="role" value="owner">관리자로 입장</button><button name="role" value="visitor">권한 없는 계정으로 확인</button></form><a href="/admin/">취소</a></main></html>',
    {headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"}})
}
if(pathToFileURL(process.argv[1]).href===import.meta.url) {
  const store=sandbox()
  const lab=mock(address,store,database(resolve(folder,'sessions.sqlite')))
  const server=createServer(async(req,res)=>{
    try {
      if(req.headers.host!=='127.0.0.1:8790'||!req.url.startsWith('/')||req.url.startsWith('//')) {res.writeHead(403);return res.end()}
      const u=new URL(req.url,address)
      if(u.origin!==address) {res.writeHead(403);return res.end()}
      const init={headers:req.headers,method:req.method}
      if(req.method==='POST') Object.assign(init,{body:req,duplex:'half'})
      const request=new Request(u,init)
      let r
      if(u.pathname==='/practice') {
        if(req.method==='GET') r=practice(u)
        else if(req.method==='POST' && req.headers.origin===address && Number(req.headers['content-length'])<200)
          r=lab.authorize(u.searchParams,new URLSearchParams(await request.text()).get('role'))
        else r=new Response('Forbidden',{status:403})
      } else if(/^\/(auth|api)\//.test(u.pathname)) r=await lab.handle(request)
      else r=serveFile(u,store)
      const h=Object.fromEntries(r.headers)
      if(r.headers.has('set-cookie')) h['set-cookie']=r.headers.getSetCookie()
      res.writeHead(r.status,h)
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch {if(!res.headersSent)res.writeHead(500);res.end('Local preview failed')}
  })
  server.listen(8790,'127.0.0.1',()=>console.log('AIV practice '+address+'/admin/'))
}
