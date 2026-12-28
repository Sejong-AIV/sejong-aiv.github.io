<script>
  import { onMount } from 'svelte'
  import { app, flushSaves, toast } from './lib/app.svelte.js'
  import { loadSchema } from './lib/schema.js'
  import { LocalBackend, localToken } from './lib/backend.js'
  import { Repo, draftKey, storage } from './lib/repo.svelte.js'
  import Login from './components/Login.svelte'
  import Shell from './components/Shell.svelte'
  import Toasts from './components/Toasts.svelte'

  let status = $state('loading') // loading | login | ready | error
  let problem = $state('')

  async function start(backend, shared = false) {
    const user = await backend.login()
    const repo = new Repo(backend, shared ? null : draftKey(backend, user))
    await repo.load()
    app.user = user
    if (repo.conflicts().length) toast('다른 사람이 바꾼 파일이 있습니다. 게시 창에서 초안과 최신 내용을 비교해 주세요.', { error: true, duration: 12000 })
    if (repo.key && !storage.ok) toast('초안을 기기에 보관할 수 없습니다. 탭을 닫기 전에 내용을 따로 보관해 주세요.', { error: true })
    app.backend = backend
    app.repo = repo
    status = 'ready'
  }

  async function signIn() {
    if (!localToken()) throw new Error('로컬 편집 서버로 접속하세요.')
    await start(new LocalBackend(localToken()))
    try { sessionStorage.setItem('aiv-mode', 'local') } catch { /* storage blocked */ }
  }

  async function signOut() {
    const repo = app.repo
    if (!repo || app.publishing || repo.publishing) return
    await flushSaves()
    await repo.settle()
    await repo.flush()
    if ((!repo.key || !storage.ok) && repo.drafts.size && !confirm('게시하지 않은 초안을 이 기기에 저장할 수 없습니다. 초안을 버리고 로그아웃할까요?')) return
    await repo.close()
    try { sessionStorage.removeItem('aiv-mode') } catch { /* storage blocked */ }
    app.pendingBuild = null
    app.toasts = []
    app.repo = null
    app.backend = null
    app.user = null
    status = 'login'
  }

  onMount(async () => {
    try {
      app.schema = await loadSchema()
    } catch (error) {
      problem = error.message
      status = 'error'
      return
    }
    try {
      if (sessionStorage.getItem('aiv-mode') === 'local' && localToken()) return await signIn()
    } catch (error) { problem = error.message }
    status = 'login'
  })
</script>

{#if status === 'loading'}
  <div class="boot" aria-busy="true"><span class="boot-mark"></span></div>
{:else if status === 'error'}
  <div class="boot"><p class="muted">{problem}</p></div>
{:else if status === 'login'}
  <Login onsignin={signIn} initialError={problem} />
{:else}
  <Shell onsignout={signOut} />
{/if}
<Toasts />

<style>
  .boot { height: 100%; display: grid; place-items: center; }
  .boot-mark { width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--accent); animation: spin 800ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
