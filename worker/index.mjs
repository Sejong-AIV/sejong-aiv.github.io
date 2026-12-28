// The browser never supplies a repository, ref, GitHub API URL or mutation.
import { parseEntry } from '../admin-src/src/lib/util.js'
export const repo = 'Sejong-AIV/sejong-aiv.github.io'
export const branch = 'main'
const api = '/repos/' + repo
const sessionName = '__Host-aiv-editor-v2', loginName = '__Host-aiv-login-v2'
const enc = new TextEncoder()
function b64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const url64 = a => b64(new Uint8Array(a)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const rand = () => url64(crypto.getRandomValues(new Uint8Array(32)))
const hash = async s => url64(await crypto.subtle.digest('SHA-256',enc.encode(s)))
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'X-Robots-Tag':'noindex'}
const json = (v,status=200) => Response.json(v,{status,headers})
const redirect = url => new Response(null,{status:303,headers:{...headers, Location:url}})
function cookie(res, name, val, age) {
  res.headers.append('Set-Cookie', name+'='+val+'; Secure; HttpOnly; Path=/; SameSite=Lax'+(age==null?'':'; Max-Age='+age))
  return res
}
function get(req,name) {
  return (req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||''
}
class Rejected extends Error {
  constructor(status,message,paths) { super(message); this.status=status;this.paths=paths }
}
function check(ok,status=400,message='입력한 변경 내용을 확인해 주세요.') {
  if(!ok) throw new Rejected(status,message)
}
const expired = '로그인이 만료되었습니다. 다시 로그인해 주세요.'
const denied = '편집 권한이 없습니다. 계정과 앱의 저장소 권한을 확인하세요.'
const hour = 3600_000
const lifetimes = {normal:8*hour,remember:30*24*hour,shared:hour}
const schema = 'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL, mode TEXT NOT NULL, proof TEXT, busy INTEGER DEFAULT 0)'
async function protect(sid,data) {
  const key = await crypto.subtle.importKey('raw',enc.encode(sid.slice(0,32)),'AES-GCM',false,['encrypt','decrypt'])
  if(typeof data === 'string') {
    const [nonce,cipher] = data.split('.')
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(nonce)},key,bytes(cipher))))
  }
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(data)))))
}
const post = /^content\/(?:activity|blog|projects|seminars|news|recruit)\/[A-Za-z0-9_-]{1,100}\/(index\.md|[A-Za-z0-9_-]{1,120}\.(?:webp|jpg|jpeg|png|mp4))$/
const setting = /^content\/settings\/(?:pages|recruitment|faq|hero|press|history|generations|equipment|members|events|seminar-files|rules)\.json$/
const photo = /^content\/(?:hero|images(?:\/(?:pages|press|generations|equipment|members))?)\/[A-Za-z0-9_-]{1,120}\.(?:webp|jpg|jpeg|png)$/
const sha = /^[a-f0-9]{40}$/
const sensitive = /(?:forms\.gle|docs\.google\.com\/(?:a\/[^/]+\/)?forms|forms\.google\.com|form\.naver\.com)(?:[/?#"\s)]|$)|(?:^|[^\w=])01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)|github_pat_|gh[pours]_[A-Za-z0-9]{20}/i
function attachment(path,s) {
  check(typeof s==='string' && s.length>15 && s.length%4===0 && !/[^A-Za-z0-9+/=]/.test(s) && s.length<=27962028)
  const h = atob(s.slice(0,16))
  check(path.endsWith('.webp') ? h.startsWith('RIFF') && h.slice(8)==='WEBP' :
    path.endsWith('.png') ? h.startsWith('\x89PNG\r\n\x1a\n') :
    path.endsWith('.mp4') ? h.slice(4,8)==='ftyp' : h.startsWith('\xff\xd8\xff'),400,'첨부 파일의 형식을 확인해 주세요.')
  return s
}
function view(files, edition) {
  check(edition==='ko' || edition==='en')
  return files.filter(f=>f.path.startsWith('content/en/')===(edition==='en'))
    .map(f=>({...f,path:f.path.replace(/^content\/en\//,'content/')}))
}
function plan(payload,tree,head) {
  const {message,changes,edition='ko'} = payload
  const target=p=>edition==='en' ? 'content/en/'+p.slice('content/'.length) : p
  tree=view(tree,edition)
  check(typeof message==='string' && message.trim() && !/[\x00-\x1f]/.test(message) && !sensitive.test(message) && message.length<=240)
  check(Array.isArray(changes) && changes.length && changes.length<=100)
  const current = new Map(tree.map(x=>[x.path,x.sha])), seen = new Set(), conflicts=[], additions=[], deletions=[]
  for(const c of changes) {
    const p=c.path
    check(typeof p==='string' && (post.test(p)||setting.test(p)||photo.test(p)) && !seen.has(p),400,'허용되지 않거나 중복된 파일 경로입니다.')
    seen.add(p)
    if(c.base!==(current.get(p)??null)) conflicts.push(p)
    if(c.remove===true) {
      check(!setting.test(p) && c.base && !('text' in c) && !('base64' in c))
      deletions.push({path:target(p)})
    } else if(setting.test(p)||p.endsWith('/index.md')) {
      check(typeof c.text==='string' && !('base64' in c) && c.text.length<=1000000 && !sensitive.test(c.text))
      if(setting.test(p)) {
        let item
        try {item=JSON.parse(c.text)} catch {}
        check(item && typeof item==='object')
      } else {
        let entry
        try {entry=parseEntry(c.text)} catch {}
        check(typeof entry?.meta?.title==='string' && entry.meta.title.trim(),400,'글 제목을 확인해 주세요.')
      }
      additions.push({path:target(p),contents:b64(enc.encode(c.text))})
    } else {
      check(!('text' in c))
      additions.push({path:target(p),contents:attachment(p,c.base64)})
    }
  }
  if(conflicts.length) throw new Rejected(409,'원본이 변경되었습니다.',conflicts)
  return {branch:{repositoryNameWithOwner:repo,branchName:branch},message:{headline:message},expectedHeadOid:head,fileChanges:{additions,deletions}}
}
async function payload(req) {
  const limit = 32*1024*1024
  check(req.body && Number(req.headers.get('Content-Length')||0)<=limit,413,'한 번에 전송할 수 있는 용량을 초과했습니다.')
  let n=0,text=''
  const d=new TextDecoder()
  for await(const chunk of req.body) {
    n+=chunk.length
    check(n<=limit,413,'변경을 여러 번으로 나누어 게시하세요.')
    text+=d.decode(chunk,{stream:true})
  }
  try {return JSON.parse(text+d.decode())} catch {throw new Rejected(400,'요청 형식을 확인하세요.')}
}
const query='mutation ($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input:$input) { commit { oid } } }'
export function service({origin, client, transport, authorize, owner, installation, repository}) {
  return async function handle(req,env) {
    const u = new URL(req.url), path = u.pathname
    const callback = origin + '/auth/callback'
    const db = env.DB
    const sql = (q,...params) => db.prepare(q).bind(...params)
    const sid = get(req,sessionName)
    const id = await hash(sid)
    const signout = async res => {
      if(sid) await sql('DELETE FROM sessions WHERE id=?',id).run()
      return cookie(res,sessionName,'',0)
    }
    async function exchange(input) {
      const r=await transport('https://github.com/login/oauth/access_token',{
        method:'POST',redirect:'manual',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded','User-Agent':'AIV-editor'},
        body:new URLSearchParams({...input,client_id:client,client_secret:env.GITHUB_CLIENT_SECRET.trim()}).toString()})
      check(r.ok,502,'GitHub 인증을 잠시 후 다시 시도하세요.')
      const t=await r.json()
      check(t.access_token && t.expires_in>0,401,expired)
      return {access:t.access_token,refresh:t.refresh_token,until:Date.now()+1000*t.expires_in}
    }
    async function github(token,route,mutation) {
      const options={redirect:'manual',headers:{Accept:'application/vnd.github+json','User-Agent':'AIV-editor',Authorization:'Bearer '+token}}
      if(mutation) options.headers['Content-Type']='application/json'
      if(mutation) Object.assign(options,{method:'POST',body:JSON.stringify({query,variables:{input:mutation}})})
      const r=await transport('https://api.github.com'+route,options)
      check(r.status!==401,401,expired)
      check(r.status!==403 && r.status!==404,403,denied)
      check(r.ok,502,'GitHub 응답을 확인할 수 없습니다. 게시 기록을 확인하세요.')
      return r.json()
    }
    async function identity(token) {
      const me=await github(token,'/user')
      check(Number.isSafeInteger(me.id) && me.id>0 && me.login,403,denied)
      const apps=await github(token,'/user/installations')
      const app=apps.installations.find(x=>x.id===installation)
      check(app?.account?.id===owner && app.permissions?.contents==='write' && app.repository_selection==='selected' && !app.suspended_at,403,denied)
      const list=await github(token,'/user/installations/'+installation+'/repositories')
      const only=list.repositories[0]
      check(list.total_count===1 && only?.id===repository && only.full_name===repo,403,denied)
      const info=await github(token,api)
      check(info.id===repository && info.permissions?.push===true && !info.archived && !info.disabled,403,denied)
      return {name:me.login,id:me.id}
    }
    async function snapshot(token,head) {
      const ref = head || (await github(token,api+'/git/ref/heads/'+branch)).object.sha
      check(sha.test(ref))
      const data=await github(token,api+'/git/trees/'+ref+'?recursive=1')
      check(!data.truncated,502,'전체 파일 목록을 읽을 수 없습니다.')
      const files=data.tree.filter(f=>f.type==='blob' && f.path.startsWith('content/')).map(({path,sha,size})=>({path,sha,size}))
      return {head:ref,files}
    }
    try {
      check(u.origin===origin && db && env.GITHUB_CLIENT_SECRET,403,denied)
      if(path==='/auth/login' && req.method==='GET') {
        const mode=u.searchParams.get('mode')||'normal'
        check(Object.hasOwn(lifetimes,mode))
        const state=rand(),verifier=rand()
        const params=new URLSearchParams({client_id:client,redirect_uri:callback,state,code_challenge:await hash(verifier),code_challenge_method:'S256',allow_signup:'false'})
        return cookie(redirect(authorize+'?'+params),loginName,[state,verifier,mode,Date.now()].join('.'),600)
      }
      if(path==='/auth/callback' && req.method==='GET') {
        const [state,code_verifier,mode,when]=get(req,loginName).split('.')
        const code=u.searchParams.get('code')
        check(code && state && state===u.searchParams.get('state') && Object.hasOwn(lifetimes,mode) && Date.now()>=+when && Date.now()-when<600000,400)
        const tokens=await exchange({code,code_verifier,redirect_uri:callback})
        tokens.uid=(await identity(tokens.access)).id
        if(mode!=='remember') delete tokens.refresh
        const key=rand(),expiry=Date.now()+lifetimes[mode]
        await db.prepare(schema).run()
        await sql('DELETE FROM sessions WHERE expires<=? OR id=?',Date.now(),id).run()
        await sql('INSERT INTO sessions(id,data,expires,mode) VALUES(?,?,?,?)',await hash(key),await protect(key,tokens),expiry,mode).run()
        const out=cookie(redirect('/admin/'),loginName,'',0)
        return cookie(out,sessionName,key,mode==='remember'?lifetimes.remember/1000:null)
      }
      check(path.startsWith('/api/'),404)
      check(req.method==='POST' && req.headers.get('Origin')===origin && req.headers.get('X-AIV-Editor')==='2' &&
        req.headers.get('Content-Type')==='application/json',403,denied)
      if(path==='/api/logout') return signout(json({ok:true}))
      check(/^[\w-]{43}$/.test(sid),401,expired)
      const row=await sql('SELECT * FROM sessions WHERE id=?',id).first()
      check(row && row.expires>Date.now(),401,expired)
      let proof
      if(row.mode==='shared') {
        if(path==='/api/session' && !row.proof) {
          proof=rand()
          const result=await sql('UPDATE sessions SET proof=? WHERE id=? AND proof IS NULL',await hash(proof),id).run()
          check(result.meta.changes===1,401,expired)
        } else if(!row.proof || row.proof!==await hash(req.headers.get('X-AIV-Tab')||'')) return json({error:expired},401)
      }
      let token=await protect(sid,row.data)
      if(token.until<=Date.now()+30000) {
        check(token.refresh && row.mode==='remember',401,expired)
        const lock=await sql('UPDATE sessions SET busy=? WHERE id=? AND busy<? AND data=?',Date.now()+30000,id,Date.now(),row.data).run()
        check(lock.meta.changes===1,503,'로그인 갱신 중입니다. 잠시 후 다시 시도하세요.')
        token={...await exchange({grant_type:'refresh_token',refresh_token:token.refresh}),uid:token.uid}
        const save=await sql('UPDATE sessions SET data=?,busy=0 WHERE id=? AND data=?',await protect(sid,token),id,row.data).run()
        check(save.meta.changes===1,401,expired)
      }
      const access=token.access
      const user=await identity(access)
      check(user.id===token.uid,403,denied)
      if(path==='/api/session') return json({user,mode:row.mode,expiresAt:row.expires,proof})
      // A tab opened before an account switch must never post under a new identity.
      if(req.headers.get('X-AIV-User')!==String(user.id)) return json({error:expired},401)
      const data=await payload(req)
      if(path==='/api/tree') {
        check(!data.commit || sha.test(data.commit))
        const snapshotData=await snapshot(access,data.commit)
        return json({head:snapshotData.head,files:view(snapshotData.files,data.edition??'ko')})
      }
      if(path==='/api/commit') {
        const {head,files}=await snapshot(access)
        const input=plan(data,files,head)
        const result=await github(access,'/graphql',input)
        if(result.errors?.length) throw new Rejected(409,'원본 또는 게시 권한을 다시 확인하세요.',data.changes.map(x=>x.path))
        const commit=result.data?.createCommitOnBranch?.commit?.oid
        check(sha.test(commit),502,'게시 결과를 확인하세요.')
        return json({commit})
      }
      return json({},404)
    } catch(e) {
      const err=e instanceof Rejected ? e : new Rejected(502,'연결하지 못했습니다. 다시 시도해 주세요.')
      if(path==='/auth/callback') return cookie(redirect('/admin/?auth='+(err.status===403?'denied':'failed')),loginName,'',0)
      const res=json({error:err.message,paths:err.paths},err.status)
      if((err.status===401||err.status===403) && req.headers.get('Origin')===origin && sid) return signout(res)
      return res
    }
  }
}
// The editor runs on its own origin. Never forward request headers, cookies or user-selected URLs.
const pages = 'https://sejong-aiv.github.io'
const staticPath=/^\/(?:admin\/(?:config\.yml|app\/[\w.-]+\.(?:js|css|woff2?|svg|png|wasm))|build\.json|(?:en\/)?(?:assets|media)\/[\w./%-]+\.(?:svg|webp|avif|gif|jpg|jpeg|png|ico|mp4|woff2?|css)|(?:en\/)?assets\/site\.js)$/i
const previewPath=/^\/(?:en\/)?[a-zA-Z0-9_-]+\.html$/
async function page(req,env,u,live,handler) {
  if(req.method!=='GET' && req.method!=='HEAD') return json({},405)
  if(['/', '/admin','/admin/index.html'].includes(u.pathname)) return redirect('/admin/')
  const path=u.pathname
  const index=path==='/admin/'
  const preview=previewPath.test(path)
  if(!index && !preview && !staticPath.test(path)) return json({},404)
  if(/%(?:2f|5c|2e|25)/i.test(path)) return json({},404)
  const upstream=pages+path.replace(/\/index\.html$/,'/')
  const response=await fetch(upstream,{redirect:'manual',cache:'no-store'})
  if(!response.ok) return json({},response.status===404?404:502)
  const h={...headers,'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
    'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'}
  let body=response.body
  if(index) {
    const html=await response.text()
    if(!html.includes('name="aiv-version" content="session-v2"')) {
      // Do not serve the legacy PAT interface while Pages is deploying.
      const result=await handler(new Request(live+'/api/session',{method:'POST',headers:{
        Origin:live,'Content-Type':'application/json','X-AIV-Editor':'2',Cookie:req.headers.get('Cookie')||''}}),env)
      const status=result.ok?'GitHub 쓰기 권한과 세션 연결을 확인했습니다.':
        u.searchParams.has('auth')?'GitHub 로그인 또는 쓰기 권한을 확인해 주세요.':''
      body='<!doctype html><meta charset="utf-8"><title>AIV 편집실</title><h1>AIV 편집실 업데이트 중</h1><p>'+status+'</p><a href="'+(result.ok?'/admin/':'/auth/login')+'">'+(result.ok?'편집실 새로고침':'GitHub로 로그인')+'</a>'
    } else body=html
    h['Content-Security-Policy']="frame-ancestors 'none'; base-uri 'none'; object-src 'none'; script-src 'self' 'wasm-unsafe-eval'; form-action 'none'"
  } else if(preview) {
    h['X-Frame-Options']='SAMEORIGIN'
    h['Content-Security-Policy']="frame-ancestors 'self'; default-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' data: https://cdn.jsdelivr.net; base-uri 'none'; form-action 'none'; script-src "+live+"/assets/site.js"
    // Keep the editor on the chosen language even in an English browser.
    body=(await response.text()).replace(/<script [^>]*src="[^"]*assets\/language\.js[^"]*"[^>]*><\/script>/g,'')
  } else if(path.startsWith('/admin/app/')) h['Cache-Control']='public, max-age=31536000, immutable'
  return new Response(req.method==='HEAD'?null:body,{headers:h})
}
export default {
  async fetch(req,env) {
    const live=env.EDITOR_ORIGIN
    const owner=Number(env.OWNER_ID), installation=Number(env.INSTALLATION_ID), repository=Number(env.REPOSITORY_ID)
    if(!env.DB || !env.GITHUB_CLIENT_SECRET || !env.GITHUB_CLIENT_ID || !live ||
       ![owner,installation,repository].every(id=>Number.isSafeInteger(id) && id>0)) return json({},503)
    const handler=service({origin:live,client:env.GITHUB_CLIENT_ID,owner,installation,repository,
      authorize:'https://github.com/login/oauth/authorize',transport:fetch})
    const u=new URL(req.url)
    if(u.origin!==live) return json({},403)
    try {
      if(/^\/(?:auth|api)\//.test(u.pathname)) return await handler(req,env)
      return await page(req,env,u,live,handler)
    } catch {return json({error:'편집실에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'},502)}
  }
}
