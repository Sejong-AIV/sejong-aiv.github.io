import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mock,demoAccounts} from './mock.mjs'
import worker,{handle} from './index.mjs'
import {generateKeyPair,jwtVerify,exportPKCS8,exportJWK,SignJWT} from 'jose'
import {publisher,appConfig,repo} from './github.mjs'
import {settings} from './access.mjs'

const origin='http://127.0.0.1:8793'
const path='content/news/practice/index.md'
const change=(base=null,title='연습 글')=>({path,base,text:JSON.stringify({title,date:'2026-12-28'})+'\n본문'})
const payload={message:'게시',changes:[change()]}
async function fixture() {
  const store={head:'a'.repeat(40),tree:[],calls:0,commit(input){
    this.last=input
    this.head=String(++this.calls).repeat(40)
    this.tree=input.fileChanges.additions.map(({path,contents})=>({path,type:'blob',sha:this.head,size:contents.length}))
    return this.head
  }}
  const lab=await mock(origin,store)
  const sid=await lab.enter('one')
  const req=(action,data,headers={})=>new Request(origin+'/api/'+action,{method:'POST',
    headers:{Origin:origin,'X-AIV-Editor':'2','Content-Type':'application/json',...headers},body:JSON.stringify(data)})
  const user=(await (await lab.handle(req('session',{}),sid)).json()).user
  const request=(action,data={},headers={},session=sid)=>lab.handle(req(action,data,{'X-AIV-User':user.id,...headers}),session)
  return {lab,sid,req,user,request,store}
}
test('Access login only, no GitHub token or account role in the session',async()=>{
  const {request,lab,user}=await fixture()
  const session=await (await request('session')).json()
  assert.deepEqual(Object.keys(session).sort(),['expiresAt','user'])
  assert.deepEqual(Object.keys(user).sort(),['id','name'])
  assert.match(user.id,/^[a-f0-9]{64}$/)
  assert.equal(await lab.enter('visitor'),null)
  assert.equal((await request('tree',{}, {},'unknown')).status,401)
})
test('Access must attest the current application, user and time',async()=>{
  const {lab,req}=await fixture()
  for (const claims of [{iss:'https://invalid.test'},{aud:'other'},{exp:1},{sub:''},{email:''},{type:'org'},{iat:Math.floor(Date.now()/1000)+300}]) {
    const r=req('session',{}, {'Cf-Access-Jwt-Assertion':await lab.sign(claims)})
    assert.equal((await handle(r,{origin,access:lab.access})).status,401)
  }
  const r=req('session',{}, {'Cf-Access-Authenticated-User-Email':demoAccounts.get('one')})
  assert.equal((await handle(r,{origin,access:lab.access})).status,401)
})
test('logged-out and removed users cannot write',async()=>{
  const {lab,sid,request,store}=await fixture()
  lab.allowed.delete(demoAccounts.get('one'))
  assert.equal((await request('commit',payload)).status,401)
  lab.allowed.add(demoAccounts.get('one'))
  lab.leave(sid)
  assert.equal((await request('commit',payload)).status,401)
  assert.equal(store.calls,0)
})
test('two registered users have identical rights but cannot write through a stale tab',async()=>{
  const {lab,user,request,store}=await fixture()
  const other=await lab.enter('two')
  const session=await (await request('session',{},{},other)).json()
  assert.notEqual(user.id,session.user.id)
  assert.equal((await request('commit',payload,{},other)).status,401)
  assert.equal((await request('commit',payload,{'X-AIV-User':session.user.id},other)).status,200)
  assert.equal(store.calls,1)
})
test('creates, updates and deletes on fixed main, with conflicts and no login email',async()=>{
  const {request,store}=await fixture()
  const write=c=>request('commit',{message:'연습',branch:'ignored',changes:[c]})
  assert.equal((await write(change())).status,200)
  assert.equal(store.last.expectedHeadOid,'a'.repeat(40))
  assert.deepEqual(store.last.branch,{repositoryNameWithOwner:repo,branchName:'main'})
  assert.ok(!JSON.stringify(store.last).includes('@'))
  assert.equal((await write(change())).status,409)
  assert.equal((await write(change(store.head,'수정'))).status,200)
  assert.equal((await write({path,base:store.head,remove:true})).status,200)
  assert.equal(store.tree.length,0)
  assert.equal(store.calls,3)
})
test('Korean and English articles have independent paths',async()=>{
  const {request,store}=await fixture()
  assert.equal((await request('commit',{...payload,edition:'en'})).status,200)
  assert.equal(store.tree[0].path,'content/en/news/practice/index.md')
  assert.deepEqual((await (await request('tree')).json()).files,[])
  assert.equal((await (await request('tree',{edition:'en'})).json()).files[0].path,path)
})
test('only same-origin JSON requests, content files and supported attachments',async()=>{
  const {request,store}=await fixture()
  for(const headers of [{Origin:'https://example.org'},{'X-AIV-Editor':''},{'Content-Type':'text/plain'}])
    assert.equal((await request('commit',payload,headers)).status,403)
  for(const changes of [[{...change(),path:'build.py'}],[{...change(),path:'content/settings/pages.json',text:'bad'}],[change(),change()],[{base:null,path:'content/news/practice/a.webp',base64:'invalid'}]]) {
    assert.equal((await request('commit',{...payload,changes})).status,400)
  }
  assert.equal(store.calls,0)
})
test('live handler fails closed without Access, credentials and a matching origin',async()=>{
  assert.throws(()=>appConfig({}))
  assert.throws(()=>settings({ACCESS_ISSUER:'https://example.org',ACCESS_AUD:'b'.repeat(64)}))
  assert.equal((await worker.fetch(new Request(origin+'/admin/'),{})).status,503)
  const r=await worker.fetch(new Request('https://wrong.test/admin/'),{EDITOR_ORIGIN:'https://editor.test',ASSETS:{}})
  assert.equal(r.status,403)
})
const keypair=await generateKeyPair('RS256',{extractable:true})
const cfg=appConfig({GITHUB_PRIVATE_KEY:await exportPKCS8(keypair.privateKey),GITHUB_CLIENT_ID:'test',INSTALLATION_ID:'42',OWNER_ID:'99',REPOSITORY_ID:'123'})
const installation={id:42,account:{id:99,login:'Sejong-AIV'},repository_selection:'selected',permissions:{contents:'write'}}
const single={total_count:1,repositories:[{id:123,full_name:repo,owner:{id:99}}]}
function github(write,app=installation,listing=single) {
  return async (url,opts)=>{
    const route=new URL(url)
    assert.equal(route.origin,'https://api.github.com')
    assert.equal(opts.redirect,'error')
    const token=opts.headers.Authorization.split(' ')[1]
    if(route.pathname.startsWith('/app/')) await jwtVerify(token,keypair.publicKey,{issuer:'test',algorithms:['RS256']})
    else assert.equal(token,'fixture')
    switch(route.pathname) {
      case '/app/installations/42': return Response.json(app)
      case '/app/installations/42/access_tokens': {
        const permissions={contents:write?'write':'read'}
        assert.deepEqual(JSON.parse(opts.body),{repository_ids:[123],permissions})
        return Response.json({token:'fixture',permissions,expires_at:new Date(Date.now()+3600_000)})
      }
      case '/installation/repositories': return Response.json(listing)
      case '/repos/'+repo+'/git/ref/heads/main': return Response.json({object:{sha:'a'.repeat(40)}})
      case '/repos/'+repo+'/git/trees/'+'a'.repeat(40): return Response.json({tree:[]})
      case '/graphql': assert.equal(write,true);return Response.json({data:{createCommitOnBranch:{commit:{oid:'b'.repeat(40)}}}})
      default:assert.fail('unexpected route')
    }
  }
}
test('GitHub App gets scoped read or write access, not the Google identity',async()=>{
  const reader=await publisher(cfg,false,github(false))
  assert.equal((await reader.snapshot()).head,'a'.repeat(40))
  const input={branch:{repositoryNameWithOwner:repo,branchName:'main'}}
  await assert.rejects(reader.commit(input))
  const writer=await publisher(cfg,true,github(true))
  assert.equal((await writer.commit(input)).data.createCommitOnBranch.commit.oid,'b'.repeat(40))
})
for(const [name,alter] of Object.entries({owner:{account:{id:1}},installation:{id:1},suspended:{suspended_at:'now'},permission:{permissions:{contents:'read'}},selection:{repository_selection:'all'}}))
  test('rejects GitHub installation mismatch: '+name,async()=>{
    await assert.rejects(publisher(cfg,true,github(true,{...installation,...alter})),/저장소/)
  })
test('rejects unrelated repository and expanded token scope',async()=>{
  for(const list of [{...single,total_count:2},{...single,repositories:[{id:1,full_name:repo}]}])
    await assert.rejects(publisher(cfg,true,github(true,installation,list)),/저장소/)
})

test('production entry requires Access on every route and isolates preview requests',async t=>{
  const host='https://editor.example.org'
  const issuer='https://fixture.cloudflareaccess.com'
  const aud='b'.repeat(64)
  const jwk={...await exportJWK(keypair.publicKey),kid:'test',alg:'RS256'}
  const token=await new SignJWT({type:'app',email:demoAccounts.get('one')})
    .setProtectedHeader({alg:'RS256',kid:'test'}).setSubject('member').setAudience(aud)
    .setIssuer(issuer).setIssuedAt().setExpirationTime('5m').sign(keypair.privateKey)
  const assets=[],pages=[]
  const env={EDITOR_ORIGIN:host,ACCESS_ISSUER:issuer,ACCESS_AUD:aud,
    OWNER_ID:'99',REPOSITORY_ID:'123',INSTALLATION_ID:'42',GITHUB_PRIVATE_KEY:cfg.pem,GITHUB_CLIENT_ID:cfg.client,
    ASSETS:{async fetch(req){
      assets.push(req)
      return new Response('<head></head>',{headers:{'content-type':'text/html'}})
    }}}
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(String(url)===issuer+'/cdn-cgi/access/certs') return Response.json({keys:[jwk]})
    if(String(url).startsWith('https://api.github.com/')) return github(false)(url,options)
    pages.push([String(url),options])
    return new Response('<script src="../assets/language.js"></script><h1>Preview</h1>',{headers:{'content-type':'text/html'}})
  })
  const call=(route,authenticated=true,uid)=>worker.fetch(new Request(host+route,{
    headers:{...(authenticated?{'Cf-Access-Jwt-Assertion':token,Cookie:'placeholder=1'}:{}),
      Origin:host,'X-AIV-Editor':'2','Content-Type':'application/json',...(uid?{'X-AIV-User':uid}:{})},
    ...(route.startsWith('/api/')?{method:'POST',body:'{}'}:{})}),env)
  for(const path of ['/admin/','/admin/config.yml','/admin/app/test.js','/api/session','/en/index.html','/api/commit'])
    assert.equal((await call(path,false)).status,401)
  assert.equal(assets.length+pages.length,0)
  const editor=await call('/admin/')
  assert.equal(editor.status,200)
  assert.match(await editor.text(),/aiv-session.*access/)
  assert.equal(editor.headers.get('cache-control'),'no-store')
  assert.equal(assets[0].url,host+'/admin/index.html')
  assert.equal([...assets[0].headers].length,0)
  const preview=await call('/en/index.html')
  assert.equal(await preview.text(),'<h1>Preview</h1>')
  assert.deepEqual(pages,[['https://sejong-aiv.github.io/en/',{redirect:'manual',cache:'no-store'}]])
  assert.equal((await call('/practice')).status,404)
  assert.equal((await call('/worker/index.mjs')).status,404)
  const {user}=await (await call('/api/session')).json()
  assert.equal(user.name,demoAccounts.get('one'))
  assert.equal((await call('/api/tree',true,user.id)).status,200)
})
