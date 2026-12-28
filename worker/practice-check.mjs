// Run against the disposable test lab only, never against the user preview.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const origin='http://127.0.0.1:8793'
const run=(path,options={})=>fetch(new URL(path,origin),{...options,redirect:'manual'})
const entry=await (await run('/admin/')).text()
assert.ok(entry.includes('Google로 로그인') && !entry.includes('GitHub') && !entry.includes('checkbox'))
assert.match(await (await run('/practice')).text(), /name="referrer" content="same-origin"/)
assert.equal((await run('/practice',{method:'POST',headers:{origin:'null'},body:'account=one'})).status,403)
const choose=account=>run('/practice',{method:'POST',headers:{origin},body:'account='+account})
assert.equal((await choose('visitor')).status,403)
const result=await choose('one')
assert.equal(result.headers.get('location'),'/admin/')
const cookie=result.headers.getSetCookie()[0].split(';')[0]
let user=''
async function call(action,body={}) {
  const res=await run('/api/'+action,{method:'POST',headers:{cookie,origin,'X-AIV-User':user,'X-AIV-Editor':'2','content-type':'application/json'},body:JSON.stringify(body)})
  const data=await res.json()
  assert.equal(res.status,200,data.error)
  return data
}
user=(await call('session')).user.id
assert.match(user,/^[a-f0-9]{64}$/)
const slug='practice-'+randomBytes(6).toString('hex')
const path='content/news/'+slug+'/index.md'
const page='/news-'+slug+'.html'
const initial=await call('tree')
assert.ok(!initial.files.some(f=>f.path===path))
const originals = new Map()
for (const url of ['/news.html','/en/news.html','/en/index.html','/index.html']) originals.set(url,await (await run(url)).text())
const refs = {ko:null,en:null}
async function publish(edition,title) {
  const text=JSON.stringify({title,date:'2026-12-28',photos:[],cover:'',summary:title})+'\n'+title+'\n'
  const changes=[{path, base:refs[edition], ...(title?{text}:{remove:true})}]
  const {commit}=await call('commit',{edition,message:title||'Remove practice article',changes})
  const next=await call('tree',{edition,commit})
  assert.ok(!next.files.some(f=>f.path.startsWith('content/en/')))
  refs[edition]=next.files.find(f=>f.path===path)?.sha || null
  const prefix=edition==='ko'?'':'/en'
  const res=await run(prefix+page)
  if (!title) { assert.equal(res.status,404);return }
  const html=await res.text()
  assert.ok(html.includes(title))
  assert.ok((await (await run(prefix+'/news.html')).text()).includes(title))
  console.log(edition,title,'OK')
  return html
}
const html=async url=>(await run(url)).text()
try {
  const ko=await publish('ko','연습용 소식 작성')
  assert.ok(!ko.includes('data-english=') && ko.includes('href="en/news.html" data-lang="en"'))
  assert.equal((await run('/en'+page)).status,404)
  await publish('ko','연습용 소식 수정')
  for (const url of ['/en/news.html','/en/index.html']) assert.equal(await html(url),originals.get(url))
  const koList=await html('/news.html')
  const en=await publish('en','Independent article')
  assert.ok(en.includes('href="..'+page+'" data-lang="ko"'))
  assert.ok((await html(page)).includes('data-english="en'+page+'"'))
  assert.equal(await html('/news.html'),koList)
  await publish('ko','새 소식 수정 후에도 영어 유지')
  assert.equal(await html('/en'+page),en)
  const korean=await html(page)
  await publish('en','English update')
  assert.equal(await html(page),korean)
  await publish('ko',null)
  const englishOnly=await html('/en'+page)
  assert.ok(englishOnly.includes('English update') && englishOnly.includes('href="../news.html" data-lang="ko"'))
  console.log('Paired and single-edition routes OK')
} finally {
  for (const edition of ['ko','en']) if (refs[edition]) await publish(edition,null)
  assert.equal((await call('tree')).head,initial.head)
  for (const [url,source] of originals) assert.equal(await html(url),source)
  await run('/practice/logout',{headers:{cookie}})
  assert.equal((await run('/api/session',{method:'POST',headers:{origin,cookie}})).status,401)
  console.log('Both editions restored; signed out')
}
