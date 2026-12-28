<script>
  import Icon from './Icon.svelte'
  import { localToken } from '../lib/backend.js'

  let { onsignin, initialError = '' } = $props()

  const local = Boolean(localToken())
  let busy = $state('')
  let error = $state(initialError)

  async function run(mode) {
    error = ''
    busy = mode
    try {
      await onsignin()
    } catch (problem) {
      error = problem.message
    } finally {
      busy = ''
    }
  }
</script>

<main class="login">
  <div class="column">
    <header>
      <img src="../assets/logo1_blue.svg" alt="AIV" width="96" height="40" />
      <h1>홈페이지 편집실</h1>
      <p class="muted">사이트 화면을 그대로 보면서 글자와 사진을 고치고, 활동 기록과 프로젝트 글을 씁니다.</p>
    </header>

    {#if local}
      <section class="option">
        <div class="option-head">
          <span class="option-icon"><Icon name="computer" size={18} /></span>
          <div>
            <h2>이 PC에서 편집</h2>
            <p class="muted">저장하면 이 컴퓨터의 content 폴더에 바로 써집니다. GitHub에는 올라가지 않습니다.</p>
          </div>
        </div>
        <button class="btn primary block" onclick={() => run('local')} disabled={Boolean(busy)}>
          {busy === 'local' ? '여는 중…' : '이 PC에서 편집하기'}
        </button>
      </section>
    {/if}
    <a class="btn" href="https://sejong-aiv.github.io/">공식 홈페이지 보기</a>

    {#if error}<p class="problem" role="alert">{error}</p>{/if}
  </div>
</main>

<style>
  .login { min-height: 100%; display: grid; place-items: center; padding: 3rem 1rem; }
  .column { width: min(26rem, 100%); display: grid; gap: 1.25rem; }
  header { display: grid; gap: .6rem; margin-bottom: .5rem; }
  header img { width: 84px; height: auto; }
  header h1 { font-size: 24px; letter-spacing: -.03em; }
  header p { font-size: 14px; line-height: 1.6; }
  .option { display: grid; gap: 1rem; padding: 1.25rem; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; }
  .option-head { display: flex; gap: .8rem; align-items: flex-start; }
  .option-icon { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 8px; background: var(--sunken); color: var(--ink); flex-shrink: 0; }
  .option h2 { font-size: 15px; margin-bottom: .2rem; }
  .option p { font-size: 13px; line-height: 1.55; }
  .problem { color: #a22418; }
</style>
