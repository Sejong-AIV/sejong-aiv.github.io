import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mock} from './local.mjs'
import worker from './index.mjs'
const origin='http://127.0.0.1:8790'
const first=r=>r.headers.getSetCookie().at(-1).split(';')[0]
const path='content/news/practice/index.md'
const change=(base=null,title='연습 글')=>({path,base,text:JSON.stringify({title,date:'2026-12-28'})+'\n본문'})
const fixture=()=> {
  const store={head:'a'.repeat(40),tree:[],calls:0,commit(input){
    this.last=input
    this.head=String(++this.calls).repeat(40)
    this.tree=input.fileChanges.additions.map(({path,contents})=>({path,type:'blob',sha:this.head,size:contents.length}))
    return this.head
  }}
  const lab=mock(origin,store)
  async function login(mode='normal',role='owner',mismatch=false) {
    const start=await lab.handle(new Request(origin+'/auth/login?mode='+mode))
    const q=new URL(start.headers.get('location')).searchParams
    assert.equal(q.get('code_challenge_method'),'S256')
    const consent=lab.authorize(q,role)
    const url=new URL(consent.headers.get('location'))
    if(mismatch) url.searchParams.delete('state')
    const cb=await lab.handle(new Request(url,{headers:{cookie:first(start)}}))
    return cb
  }
  const request=(cookie,op,payload={},extra={})=>lab.handle(new Request(origin+'/api/'+op,{method:'POST',headers:{
    Origin:origin,'X-AIV-User':String(lab.userId),'X-AIV-Editor':'2','Content-Type':'application/json',cookie,...extra
  },body:JSON.stringify(payload)}))
  return {store,lab,login,request}
}
test('unauthorized identity and invalid callback fail before opening the editor',async()=>{
  const {login,request}=fixture()
  assert.equal((await login('normal','visitor')).headers.get('location'),'/admin/?auth=denied')
  assert.equal((await login('normal','owner',true)).headers.get('location'),'/admin/?auth=failed')
  assert.equal((await request('','tree')).status,401)
})
test('cookie, encrypted DB, logout and replay',async()=>{
  const {lab,login,request}=fixture()
  const res=await login()
  assert.equal(res.headers.get('location'),'/admin/')
  assert.match(res.headers.getSetCookie().at(-1),/Secure; HttpOnly; Path=\/; SameSite=Lax$/)
  const sid=first(res)
  const session=await request(sid,'session')
  assert.equal(session.status,200)
  assert.doesNotMatch(await session.text(),/mock-|refresh|access_token/)
  const data=lab.DB.db.prepare('SELECT * FROM sessions').get()
  assert.ok(!JSON.stringify(data).includes(sid.split('=')[1]))
  assert.doesNotMatch(data.data,/mock-/)
  assert.equal((await request(sid,'logout')).status,200)
  assert.equal((await request(sid,'session')).status,401)
})
test('remember keeps absolute 30 day lifetime through refresh',async t=>{
  const {lab,login,request}=fixture()
  const res=await login('remember')
  assert.match(res.headers.getSetCookie().at(-1),/Max-Age=2592000/)
  const sid=first(res)
  const until=(await (await request(sid,'session')).json()).expiresAt
  const clock=t.mock.method(Date,'now',()=>until-20*86400000)
  assert.equal((await (await request(sid,'session')).json()).expiresAt,until)
  assert.equal(lab.refreshes,1)
  clock.mock.mockImplementation(()=>until+1)
  assert.equal((await request(sid,'session')).status,401)
})
test('shared login has a single tab proof and no session restoration',async()=>{
  const {login,request}=fixture()
  const sid=first(await login('shared'))
  const {proof}=await (await request(sid,'session')).json()
  assert.ok(proof)
  assert.equal((await request(sid,'session')).status,401)
  assert.equal((await request(sid,'tree')).status,401)
  assert.equal((await request(sid,'tree',{}, {'X-AIV-Tab':proof})).status,200)
})
test('creates, updates and deletes on the fixed ref with expected head and stale edit rejection',async()=>{
  const {login,request,store}=fixture()
  const sid=first(await login())
  const write=c=>request(sid,'commit',{message:'연습',branch:'ignored',changes:[c]})
  assert.equal((await write(change())).status,200)
  assert.equal(store.last.expectedHeadOid,'a'.repeat(40))
  assert.deepEqual(store.last.branch,{repositoryNameWithOwner:'Sejong-AIV/sejong-aiv.github.io',branchName:'main'})
  assert.equal((await write(change())).status,409)
  assert.equal((await write(change(store.head,'수정'))).status,200)
  assert.equal((await write({path,base:store.head,remove:true})).status,200)
  assert.equal(store.tree.length,0)
  assert.equal(store.calls,3)
})
test('blocks cross-site requests, non-content writes, malformed media and repeated paths',async()=>{
  const {login,request,store}=fixture()
  const sid=first(await login())
  const body={message:'연습',changes:[change()]}
  assert.equal((await request(sid,'commit',body,{Origin:'https://example.org'})).status,403)
  for(const changes of [[{...change(),path:'build.py'}],[{...change(),path:'content/settings/pages.json',text:'bad'}],[change(),change()],[{base:null,path:'content/news/practice/a.webp',base64:'invalid'}]]) {
    assert.equal((await request(sid,'commit',{...body,changes})).status,400)
  }
  assert.equal(store.calls,0)
})
for (const [k,v] of [['repoCount',2],['canWrite',false],['appWrite',false],['userId',1]]) test('permission checked again at publish: '+k,async()=>{
  const {lab,login,request,store}=fixture()
  const sid=first(await login())
  lab[k]=v
  assert.equal((await request(sid,'commit',{message:'연습',changes:[change()]})).status,403)
  assert.equal(store.calls,0)
  assert.equal((await request(sid,'session')).status,401)
})
test('live handler is disabled by default',async()=>{
  assert.equal((await worker.fetch(new Request(origin+'/auth/login'),{})).status,503)
})

test('another writer is accepted, a read-only user and a stale tab are not',async()=>{
  const {lab,login,request,store}=fixture()
  lab.userId=5342
  lab.canWrite=false
  assert.equal((await login()).headers.get('location'),'/admin/?auth=denied')
  lab.canWrite=true
  const sid=first(await login())
  assert.equal((await (await request(sid,'session')).json()).user.name,'collaborator')
  const payload={message:'update',changes:[change()]}
  assert.equal((await request(sid,'commit',payload,{'X-AIV-User':'10001'})).status,401)
  assert.equal(store.calls,0)
  assert.equal((await request(sid,'commit',payload)).status,200)
  lab.canWrite=false
  assert.equal((await request(sid,'tree')).status,403)
  assert.equal(store.calls,1)
})
