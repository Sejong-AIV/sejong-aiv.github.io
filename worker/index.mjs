// Only an authenticated Cloudflare Access identity can reach the editor or its API.
import {parseEntry} from '../admin-src/src/lib/util.js'
import {settings, identify} from './access.mjs'
import {appConfig, publisher, repo, branch, PublishError} from './github.mjs'
const enc = new TextEncoder()
function b64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'X-Robots-Tag':'noindex'}
const json = (v,status=200) => Response.json(v,{status,headers})
const redirect = url => new Response(null,{status:303,headers:{...headers, Location:url}})
class Rejected extends Error {
  constructor(status,message,paths) { super(message); this.status=status;this.paths=paths }
}
function check(ok,status=400,message='입력한 변경 내용을 확인해 주세요.') {
  if(!ok) throw new Rejected(status,message)
}
const expired='다시 로그인해 주세요.'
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
    check(c && typeof c==='object')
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
const pages='https://sejong-aiv.github.io'
const adminPath=/^\/admin\/(?:config\.yml|app\/[\w.-]+\.(?:js|css|woff2?|svg|png|wasm))$/
const staticPath=/^\/(?:build\.json|(?:en\/)?(?:assets|media)\/[\w./%-]+\.(?:svg|webp|avif|gif|jpg|jpeg|png|ico|mp4|woff2?|css)|(?:en\/)?assets\/site\.js)$/i
const previewPath=/^\/(?:en\/)?[a-zA-Z0-9_-]+\.html$/
async function page(req,env,u) {
  if(req.method!=='GET' && req.method!=='HEAD') return json({},405)
  if(['/', '/admin','/admin/index.html'].includes(u.pathname)) return redirect('/admin/')
  const path=u.pathname
  const index=path==='/admin/'
  const preview=previewPath.test(path)
  const local=index || adminPath.test(path)
  if((!local && !preview && !staticPath.test(path)) || /%(?:2f|5c|2e|25)/i.test(path)) return json({},404)
  // Use a new request so no Access headers or cookies reach the visitor site.
  const response=local
    ? await env.ASSETS.fetch(new Request(u.origin+(index?'/admin/index.html':path)))
    : await fetch(pages+path.replace(/\/index\.html$/,'/'),{redirect:'manual',cache:'no-store'})
  if(!response.ok) return json({},response.status===404?404:502)
  const h={...headers,'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
    'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'}
  let body=response.body
  if(index) {
    h['Referrer-Policy']='same-origin'
    body=(await response.text()).replace('<head>','<head><meta name="aiv-session" content="access">')
    h['Content-Security-Policy']="frame-ancestors 'none'; base-uri 'none'; object-src 'none'; script-src 'self' 'wasm-unsafe-eval'; form-action 'none'"
  } else if(preview) {
    h['X-Frame-Options']='SAMEORIGIN'
    h['Content-Security-Policy']="frame-ancestors 'self'; default-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' data: https://cdn.jsdelivr.net; base-uri 'none'; form-action 'none'; script-src "+u.origin+"/assets/site.js"
    body=(await response.text()).replace(/<script [^>]*src="[^"]*assets\/language\.js[^"]*"[^>]*><\/script>/g,'')
  } else if(path.startsWith('/admin/app/')) h['Cache-Control']='private, max-age=31536000, immutable'
  return new Response(req.method==='HEAD'?null:body,{headers:h})
}

export async function handle(req,{origin,access,connect,serve}) {
  const u=new URL(req.url)
  if(u.origin!==origin) return json({},403)
  const identity=await identify(req,access).catch(()=>null)
  if(!identity) return json({error:expired},401)
  try {
    const path=u.pathname
    if(!path.startsWith('/api/')) return await serve(req,u)
    check(req.method==='POST' && req.headers.get('Origin')===origin &&
      req.headers.get('X-AIV-Editor')==='2' && req.headers.get('Content-Type')==='application/json',403)
    if(path==='/api/session') return json(identity)
    check(req.headers.get('X-AIV-User')===identity.user.id,401,expired)
    if(path!=='/api/tree' && path!=='/api/commit') return json({},404)
    const data=await payload(req)
    check(data && typeof data==='object' && !Array.isArray(data))
    check(!data.commit || (typeof data.commit==='string' && sha.test(data.commit)))
    const write=path==='/api/commit'
    const backend=await connect(write)
    const {head,files}=await backend.snapshot(write?undefined:data.commit)
    if(!write) return json({head,files:view(files,data.edition??'ko')})
    const input=plan(data,files,head)
    check(identity.expiresAt>Date.now(),401,expired)
    const result=await backend.commit(input)
    if(result.errors?.length) throw new Rejected(409,'원본 또는 게시 권한을 다시 확인하세요.',data.changes.map(x=>x.path))
    const commit=result.data?.createCommitOnBranch?.commit?.oid
    check(sha.test(commit),502,'게시 결과를 확인하세요.')
    return json({commit})
  } catch(e) {
    if(e instanceof Rejected) return json({error:e.message,paths:e.paths},e.status)
    return json({error:e instanceof PublishError ? e.message : '연결을 확인하고 다시 시도해 주세요.'},502)
  }
}

export default {
  async fetch(req,env) {
    const origin=env.EDITOR_ORIGIN
    if(!/^https:\/\/[a-z0-9.-]+$/.test(origin) || !env.ASSETS) return json({},503)
    if(new URL(req.url).origin!==origin) return json({},403)
    try {
      const access=settings(env)
      const config=appConfig(env)
      return await handle(req,{origin,access,connect:write=>publisher(config,write),serve:(r,u)=>page(r,env,u)})
    } catch {return json({error:'편집실 연결 설정을 확인해 주세요.'},503)}
  }
}
