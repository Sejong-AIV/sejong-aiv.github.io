<script>
  import {onMount, tick} from 'svelte'
  import {app, flushSaves, toast, parseRoute} from './lib/app.svelte.js'
  import {Repo, draftKey, storage} from './lib/repo.svelte.js'
  import {loadSchema} from './lib/schema.js'
  import {SessionBackend} from './lib/session.js'
  import {LoginError} from './lib/backend.js'
  import Shell from './components/Shell.svelte'
  import Toasts from './components/Toasts.svelte'

  const initial = new SessionBackend()
  initial.edition = new URL(location.href).searchParams.get('edition') === 'en' ? 'en' : 'ko'
  let backend = $state.raw(initial)
  const workspaces = new Map()
  let edition = $state(initial.edition)
  const lab = initial.sandbox
  let state = $state('loading')
  let problem = $state('')
  let ended = $state(false)
  let timer
  let busy = $state(false)

  function workspace(client,user) {
    const key = draftKey(client,user)
    const suffix = client.edition === 'en' ? ':en' : ''
    return new Repo(client, key && (lab?'practice:':'') + key + suffix)
  }
  async function switchEdition(next) {
    if (next === edition || busy || ended || app.publishing || app.repo.publishing) return
    busy = true
    let target = workspaces.get(next)
    try {
      await flushSaves()
      await app.repo.settle()
      await app.repo.flush()
      if (!target) {
        const client = Object.assign(new SessionBackend(),backend,{edition:next})
        target = workspace(client,app.user)
        await target.load()
        workspaces.set(next,target)
      } else await target.refresh()
      let hash = location.hash
      const route = parseRoute(hash)
      if (route.view === 'site' && route.page !== 'index.html') {
        const url = (next==='en'?'/en/':'/') + route.page
        if (!/^[a-zA-Z0-9_-]+\.html$/.test(route.page) || !(await fetch(url,{method:'HEAD',redirect:'error'})).ok) hash='#/'
      }
      // Unmount the current editor before handing the new Repo to any component.
      state='switching'
      await tick()
      await app.repo.settle()
      await app.repo.flush()
      history.replaceState(null,'','/admin/' + (next==='en'?'?edition=en':'') + hash)
      app.route=parseRoute(hash)
      app.pendingBuild=null
      app.toasts=[]
      app.repo=target
      app.backend=backend=target.backend
      edition=next
      state='ready'
      checkTime()
    } catch (e) {
      if (!workspaces.has(next)) await target?.close()
      state='ready'
      toast(e.message,{error:true})
    } finally {busy=false}
  }

  function warnUnsaved(event) {
    if ([...workspaces.values()].some(r => r !== app.repo && r.drafts.size && (!r.key || !storage.ok))) event.preventDefault()
  }
  function login() {
    location.replace(lab ? '/admin/' : 'https://sejong-aiv.github.io/admin/')
  }
  function expire() {
    ended = true
    problem = '로그인이 만료됐거나 권한이 변경되었습니다.'
    if (app.repo?.key && storage.ok && !app.publishing) void signOut(true)
    else toast(problem + ' 복사할 내용을 확인하고 로그아웃하세요.', {error:true,duration:15000})
  }
  function checkTime() {
    clearTimeout(timer)
    if (state !== 'ready' || ended) return
    const left = backend.expiresAt-Date.now()
    if (left<=0) expire()
    else timer=setTimeout(checkTime,Math.min(left,2_000_000_000))
  }
  async function signOut(expired=false) {
    if (busy || app.publishing || app.repo?.publishing) return
    busy = true
    try {
      await flushSaves()
      for (const repo of workspaces.values()) {
        await repo.settle()
        await repo.flush()
      }
      if ([...workspaces.values()].some(repo=>(!repo.key || !storage.ok) && repo.drafts.size)
          && !confirm('기기에 저장하지 못한 초안이 사라집니다. 두 언어에서 모두 로그아웃할까요?')) return
      clearTimeout(timer)
      for (const repo of workspaces.values()) await repo.close()
      workspaces.clear()
      state='closing'
      await tick()
      app.toasts=[]
      app.pendingBuild=app.user=app.repo=app.backend=null
      history.replaceState(null,'','/admin/')
      if (expired) login()
      else location.replace(backend.logoutURL)
    } catch {
      toast('로그아웃이 완료되지 않았습니다. 연결을 확인하고 다시 시도해 주세요.',{error:true})
    } finally { busy=false }
  }
  async function start() {
    let repo
    try {
      const user = await backend.login()
      app.schema = await loadSchema()
      repo = workspace(backend,user)
      await repo.load()
      workspaces.set(edition,repo)
      app.user=user
      app.backend=backend
      app.repo=repo
      backend.onExpire=expire
      if (repo.conflicts().length) toast('원본이 변경된 초안이 있습니다. 게시 전 확인하세요.',{error:true})
      if (repo.key && !storage.ok) toast('초안을 기기에 보관할 수 없습니다.',{error:true})
      state='ready'
      checkTime()
    } catch (e) {
      await repo?.close()
      if (!(e instanceof LoginError) || !e.message.startsWith('로그인이 만료')) problem=e.message
      state='login'
    }
  }
  onMount(()=>{
    void start()
    document.addEventListener('visibilitychange',checkTime)
    return ()=>{clearTimeout(timer); document.removeEventListener('visibilitychange',checkTime)}
  })
</script>

<svelte:window onbeforeunload={warnUnsaved} />
{#if state==='ready'}
  <div class="session">
    <div class="bar">
      <div class="editions" role="group" aria-label="편집 언어">
        {#each ['ko','en'] as code}
          <button aria-pressed={edition===code} disabled={busy || ended || app.publishing}
            onclick={()=>switchEdition(code)}>{code==='ko'?'한국어':'English'}</button>
        {/each}
      </div>
      {#if lab}<span>PC 연습용<span class="detail"> · 운영 사이트에 반영되지 않습니다</span></span>{/if}
      {#if ended}<button onclick={()=>signOut(true)}>로그인 만료 · 나가기</button>{:else if lab}<a href={edition==='ko'?'/':'/en/'} target="_blank" rel="noopener">연습 사이트 보기 ↗</a>{:else}<a href={'https://sejong-aiv.github.io/' + (edition==='en'?'en/':'')} target="_blank" rel="noopener">홈페이지 보기 ↗</a>{/if}
    </div>
    <div class="body"><Shell onsignout={()=>signOut()} /></div>
  </div>
{:else if state==='login'}
  <main>
    <section aria-labelledby="signin-title">
      <img class="brand" width="68" height="29" src="../assets/logo1_blue.svg" alt="AIV" />
      <h1 id="signin-title">홈페이지 편집실</h1>
      <p class="error" role="alert">{problem || '다시 로그인해 주세요.'}</p>
      <button class="retry" type="button" onclick={login}>로그인 화면으로</button>
    </section>
  </main>
{:else}<main aria-busy="true">{state==='closing'?'로그아웃 중…':'편집실을 여는 중…'}</main>{/if}
<Toasts />
<style>
  main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
    min-height: 100%;
    background: #f4f6f9;
    padding: 16px;
  }
  section {
    width: min(100%, 400px);
    padding: 36px clamp(20px, 6vw, 36px) 30px;
    text-align: center;
    border: 1px solid #dfe4eb;
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 2px 4px #13294704, 0 14px 40px #13294708;
  }
  .brand { display: block; margin: 0 auto 18px; object-fit: contain; }
  h1 { font-size: 23px; font-weight: 700; line-height: 1.35; letter-spacing: -.045em; }
  p { color: var(--muted); text-wrap: balance; line-height: 1.55; letter-spacing: -.02em; }
  p { margin-top: 8px; overflow-wrap: anywhere; }
  .error { margin: 16px 0; color: var(--danger); }
  .retry { background: #102e57; color: white; border: 0; padding: 12px 20px; border-radius: 24px; cursor: pointer; }
  .retry:focus-visible { outline: 3px solid #3973c1; outline-offset: 3px; }
  .session{height:100%;display:flex;flex-direction:column}
  .body{flex:1;min-height:0}
  .bar{background:#102e57;color:white;font-size:12px;display:flex;justify-content:space-between;align-items:center;padding:7px 14px;gap:12px;word-break:keep-all}
  .editions{display:flex;align-items:center;gap:2px;padding:3px;border-radius:22px;background:#ffffff21}
  .bar .editions button{border-radius:20px;text-decoration:none;padding:5px 14px;font-size:13px;line-height:1.5;font-weight:600;cursor:pointer}
  .bar .editions button[aria-pressed=true]{background:#fff;color:#102e57}
  .bar button:focus-visible,.bar a:focus-visible{outline:2px solid #9bd7ff;outline-offset:2px}
  .bar>span{flex:1}
  @media(max-width:650px){.bar .detail{display:none}.session .bar{gap:8px;padding:6px 8px}.bar .editions button{padding:4px 8px}}
  @media(max-width:390px){.bar>span{display:none}}
  .bar a,.bar button{color:white;flex-shrink:0;text-decoration:underline;background:none;border:0}
</style>
