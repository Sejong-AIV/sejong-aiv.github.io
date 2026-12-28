<script>
  import {onMount, tick} from 'svelte'
  import {app, flushSaves, toast, parseRoute} from './lib/app.svelte.js'
  import {Repo, draftKey, storage} from './lib/repo.svelte.js'
  import {loadSchema} from './lib/schema.js'
  import {SessionBackend} from './lib/session.js'
  import {LoginError} from './lib/backend.js'
  import githubMark from './github-mark-white.svg'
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
  let remember = $state(false)
  let ended = $state(false)
  let timer
  let busy = $state(false)

  function workspace(client,user) {
    const key = client.mode === 'shared' ? null : draftKey(client,user)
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
    try {
      sessionStorage.setItem('aiv-return', location.hash)
      sessionStorage.setItem('aiv-return-edition', edition)
    } catch {}
    location.assign('/auth/login?mode=' + (remember ? 'remember' : 'normal'))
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
      if (!expired) await backend.logout()
      clearTimeout(timer)
      for (const repo of workspaces.values()) await repo.close()
      workspaces.clear()
      app.toasts=[]
      app.pendingBuild=app.user=app.repo=app.backend=null
      history.replaceState(null,'','/admin/')
      location.replace('/admin/')
    } catch {
      toast('로그아웃이 완료되지 않았습니다. 연결을 확인하고 다시 시도해 주세요.',{error:true})
    } finally { busy=false }
  }
  async function start() {
    const error = new URL(location.href).searchParams.get('auth')
    if (error) {
      history.replaceState(null,'','/admin/')
      problem = error==='denied' ? '이 계정에는 게시 권한이 없습니다. 관리자 계정으로 다시 로그인하세요.' : '로그인이 취소되었거나 인증 시간이 지났습니다. 다시 시도해 주세요.'
      state='login'
      return
    }
    let repo
    try {
      const user = await backend.login()
      try {
        if (sessionStorage.getItem('aiv-return-edition') === 'en') {
          backend.edition=edition='en'
          history.replaceState(null,'','/admin/?edition=en'+location.hash)
        }
        sessionStorage.removeItem('aiv-return-edition')
      } catch {}
      app.schema = await loadSchema()
      repo = workspace(backend,user)
      await repo.load()
      workspaces.set(edition,repo)
      app.user=user
      app.backend=backend
      app.repo=repo
      backend.onExpire=expire
      try {
        const route=sessionStorage.getItem('aiv-return')
        sessionStorage.removeItem('aiv-return')
        if (!location.hash && route?.startsWith('#/')) location.hash=route
      } catch {}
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
      {#if lab || backend.mode==='shared'}
        <span>{lab ? 'PC 연습용' : '공용 PC'}{lab && backend.mode==='shared' ? ' · 공용 PC' : ''}{#if lab}<span class="detail"> · 운영 사이트에 반영되지 않습니다</span>{/if}</span>
      {/if}
      {#if ended}<button onclick={()=>signOut(true)}>로그인 만료 · 나가기</button>{:else if lab}<a href={edition==='ko'?'/':'/en/'} target="_blank" rel="noopener">연습 사이트 보기 ↗</a>{:else}<a href={'https://sejong-aiv.github.io/' + (edition==='en'?'en/':'')} target="_blank" rel="noopener">홈페이지 보기 ↗</a>{/if}
    </div>
    <div class="body"><Shell onsignout={()=>signOut()} /></div>
  </div>
{:else if state==='login'}
  <main>
    <section aria-labelledby="signin-title">
      <img class="brand" width="68" height="29" src="../assets/logo1_blue.svg" alt="AIV" />
      <h1 id="signin-title">홈페이지 편집실</h1>
      {#if lab}
        <p>이 PC의 연습용 복사본입니다. 실제 GitHub 로그인과 운영 사이트 변경은 없습니다.</p>
      {:else}
        <details class="access">
          <summary>
            <span>홈페이지 저장소에 쓰기 권한이 필요합니다.</span>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </summary>
          <div class="steps">
            <h2>권한 받기</h2>
            <ol>
              <li>저장소 관리자에게 GitHub 아이디를 알려 주세요.</li>
              <li>GitHub 초대 메일에서 초대를 수락하세요.</li>
              <li>이 화면에서 초대받은 계정으로 로그인하세요.</li>
            </ol>
            <h2>권한 부여하기 <span>저장소 관리자</span></h2>
            <ol>
              <li>홈페이지 저장소의 <a href="https://github.com/Sejong-AIV/sejong-aiv.github.io/settings/access" target="_blank" rel="noopener noreferrer">Settings → Collaborators and teams</a>에서 <b>Add people</b>을 누르세요.</li>
              <li>GitHub 아이디로 계정을 찾아 Write 권한으로 초대하세요.</li>
            </ol>
          </div>
        </details>
      {/if}
      {#if problem}<p class="error" role="alert">{problem}</p>{/if}
      <label class="remember">
        <input type="checkbox" bind:checked={remember} />
        <span>로그인 유지</span>
        <span class="duration">최대 30일</span>
      </label>
      <button class="github-signin" type="button" onclick={login}>
        <img src={githubMark} width="21" height="21" alt="" />
        {lab ? 'GitHub 로그인 체험' : 'GitHub로 로그인'}
      </button>
    </section>
  </main>
{:else}<main aria-busy="true">편집실을 여는 중…</main>{/if}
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
  p, summary { color: var(--muted); text-wrap: balance; line-height: 1.55; letter-spacing: -.02em; }
  p { margin-top: 8px; overflow-wrap: anywhere; }
  .access { margin: 5px 0 -7px; }
  summary {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 36px;
    cursor: pointer;
    list-style: none;
    border-radius: 6px;
  }
  summary::-webkit-details-marker { display: none; }
  summary svg { flex: none; }
  @media (max-width: 360px) { summary { font-size: 13px; } }
  summary:hover, .access[open] summary { color: var(--accent); }
  .access[open] svg { transform: rotate(180deg); }
  .steps {
    margin: 6px 0 14px;
    padding: 16px;
    text-align: left;
    color: var(--text);
    background: var(--bg);
    border-radius: 10px;
    font-size: 13px;
    line-height: 1.6;
    letter-spacing: -.015em;
    overflow-wrap: anywhere;
  }
  .steps h2 { font-size: 14px; font-weight: 650; }
  .steps h2 span { color: var(--muted); font-weight: 400; font-size: 12px; margin-left: 4px; }
  .steps ol { margin: 6px 0 0; padding-left: 1.45em; }
  .steps li + li { margin-top: 4px; }
  .steps ol + h2 { border-top: 1px solid var(--line); padding-top: 12px; margin-top: 12px; }
  .steps b { white-space: nowrap; }
  .steps a { font-weight: 600; text-underline-offset: 3px; }
  .error { margin-top: 14px; color: var(--danger); }
  .remember {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 18px 0 6px;
    min-height: 40px;
    width: fit-content;
    cursor: pointer;
    color: var(--text);
    font-weight: 500;
    user-select: none;
  }
  .remember input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); cursor: pointer; }
  .duration { font-size: 13px; color: var(--muted); font-weight: 400; }
  .github-signin {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 10px 16px;
    background: #1f2328;
    color: #fff;
    border: 1px solid #15191e;
    border-radius: 10px;
    box-shadow: 0 1px 2px #0e1a2f16, inset 0 1px #ffffff12;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -.015em;
  }
  .github-signin img { object-fit: contain; }
  @media (hover:hover) { .github-signin:hover { background: #32373d; } }
  @media (prefers-reduced-motion:no-preference) { .github-signin { transition: background-color 140ms ease; } }
  .github-signin:active { background: #101418; }
  summary:focus-visible, .github-signin:focus-visible, .remember input:focus-visible { outline: 3px solid #3973c1; outline-offset: 3px; }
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
