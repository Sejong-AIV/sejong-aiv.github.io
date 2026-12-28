<script>
  import Icon from './Icon.svelte'
  import { app, flushSaves, navigate, toast } from '../lib/app.svelte.js'
  import { checkDeletedLinks, describePath, mediaFolder, privateContent, validate } from '../lib/schema.js'
  import { parseEntry } from '../lib/util.js'
  import { ConflictError, siteRoot } from '../lib/backend.js'

  let open = $state(false)
  let message = $state('')
  const busy = $derived(app.publishing)
  const conflicts = $derived(app.repo.conflicts())
  let conflictNotice = $state('')
  let problems = $state([]) // [{ where, label, message, href }]

  const changes = $derived(app.repo.changes())
  const local = app.backend.kind === 'local'
  const lab = app.backend.sandbox
  const edition = app.backend.edition === 'en' ? '영어' : '한국어'

  // a photo uploaded from a settings page travels with that page's file: undoing one undoes both
  function settingFileOf(path, changed) {
    const folder = path.slice(0, path.lastIndexOf('/'))
    const owners = app.schema.settings.filter((setting) => mediaFolder(setting) === folder)
    const touched = owners.filter((setting) => changed.has(setting.file))
    return touched.length === 1 ? touched[0].file : owners.length === 1 ? owners[0].file : null
  }

  // group files by entry/settings so a post with 5 new photos shows as one change
  const groups = $derived.by(() => {
    const map = new Map()
    const changed = new Set(changes.map((change) => change.path))
    for (const change of changes) {
      let info = describePath(app.schema, change.path)
      let key = info.collection ? `${info.collection.name}/${info.slug}` : change.path
      if (!info.collection && !info.setting && change.binary) {
        const owner = settingFileOf(change.path, changed)
        if (owner) {
          key = owner
          info = describePath(app.schema, owner)
        }
      }
      if (!map.has(key)) map.set(key, { key, info, files: [], kind: 'modified' })
      const group = map.get(key)
      group.files.push(change)
      if (change.path.endsWith('index.md') || change.path === key) group.kind = change.kind
    }
    return [...map.values()]
  })

  // posts are listed by their title, not by their random address (a deleted post by its last title)
  async function postTitle(group) {
    const path = `${group.info.collection.folder}/${group.info.slug}/index.md`
    try {
      const entry = (await app.repo.entry(path)) ?? parseEntry((await app.repo.original(path)) || '')
      return entry?.meta?.title?.trim() || ''
    } catch {
      return ''
    }
  }

  let titles = $state({})
  $effect(() => {
    for (const group of groups) {
      if (!group.info.collection || group.key in titles) continue
      postTitle(group).then((text) => (titles = { ...titles, [group.key]: text }))
    }
  })

  function title(group) {
    const { info } = group
    if (info.collection) return `${info.collection.label_singular || info.collection.label} · ${titles[group.key] || info.slug}`
    return info.name
  }

  function kindLabel(kind) {
    return kind === 'added' ? '새로 만듦' : kind === 'deleted' ? '삭제' : '수정'
  }

  function defaultMessage() {
    if (!groups.length) return ''
    const first = title(groups[0])
    return `[관리자] ${first} ${kindLabel(groups[0].kind)}${groups.length > 1 ? ` 외 ${groups.length - 1}건` : ''}`
  }

  async function openDialog() {
    if (busy) return
    await flushSaves()
    await app.repo.settle()
    // titles as they are now (one may have changed since the dialog was last open), before the message is written
    const fresh = {}
    await Promise.all(groups.filter((group) => group.info.collection).map(async (group) => {
      fresh[group.key] = await postTitle(group)
    }))
    titles = fresh
    message = defaultMessage()
    open = true
  }

  // what would break the build: checked whenever the dialog is open and the drafts change
  async function check() {
    const found = []
    const repo = app.repo
    const revision = repo.rev
    for (const change of repo.changes()) {
      if (change.kind === 'deleted' || change.binary) continue
      const info = describePath(app.schema, change.path)
      const text = await repo.text(change.path)
      if (text == null) continue
      try {
        const warning = privateContent(text)
        if (warning) found.push({ where: info.name, label: '공개 범위', message: warning, href: '' })
        if (info.collection && change.path.endsWith('/index.md')) {
          const { meta } = parseEntry(text)
          for (const problem of validate(info.collection.fields, meta))
            found.push({ where: meta.title || info.slug, ...problem, href: `#/c/${info.collection.name}/${encodeURIComponent(info.slug)}` })
        } else if (info.setting) {
          for (const problem of validate(info.setting.fields, JSON.parse(text)))
            found.push({ where: info.setting.label.replace(/\s*\(.*\)$/, ''), ...problem, href: `#/s/${info.setting.key.replace('settings/', '')}` })
        }
      } catch (error) {
        found.push({ where: info.name, label: '파일', message: `읽을 수 없습니다: ${error.message}`, href: '' })
      }
    }
    try {
      found.push(...await checkDeletedLinks(app.schema, repo))
    } catch {
      found.push({ where: '삭제 검사', label: '연결된 글', message: '파일을 불러오지 못했습니다. 창을 다시 열어 확인하세요.' })
    }
    if (repo === app.repo && revision === repo.rev) problems = found
    return found
  }

  $effect(() => {
    void app.repo.rev
    if (open && !busy) check()
  })

  // nothing left to publish after undoing the last change: close the dialog
  $effect(() => {
    if (open && !busy && !changes.length) open = false
  })

  function closeOnEscape(event) {
    if (open && event.key === 'Escape' && !busy) open = false
    // Ctrl+S / Cmd+S opens the save dialog instead of the browser's "save page"
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!open && changes.length) openDialog()
    }
  }

  async function waitForSite(result) {
    const backend = app.backend
    if (local) {
      app.pendingBuild = { version: result.version, since: Date.now() }
      for (let i = 0; i < 120; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000))
        if (app.backend !== backend || app.pendingBuild?.version !== result.version) return
        const status = await backend.status().catch(() => null)
        if (status && status.version > result.version && !status.building) {
          app.pendingBuild = null
          if (status.error) toast(`미리보기를 만들지 못했습니다: ${status.error}`, { error: true })
          return
        }
      }
      app.pendingBuild = null
      return
    }
    app.pendingBuild = { commit: result.commit, since: Date.now() }
    for (let i = 0; i < 120; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5000))
      if (app.backend !== backend || app.pendingBuild?.commit !== result.commit) return
      try {
        const response = await fetch(siteRoot + 'build.json', { cache: 'no-store' })
        const build = await response.json()
        if (app.backend !== backend || app.pendingBuild?.commit !== result.commit) return
        if (build.commit === result.commit) {
          app.pendingBuild = null
          toast('사이트에 반영되었습니다.')
          return
        }
      } catch { /* not built yet */ }
    }
    app.pendingBuild = null
    toast('사이트 반영이 늦어지고 있습니다. GitHub의 Actions 탭을 확인해 주세요.', { error: true })
  }

  // Undo discards the whole group. Offer every draft in that group for
  // recovery, including attachments that have no conflict of their own.
  const reviewPaths = $derived(groups
    .filter((group) => group.files.some((file) => conflicts.includes(file.path)))
    .flatMap((group) => group.files.map((file) => file.path)))

  function undo(group) {
    if (busy) return
    if (group.files.some((file) => conflicts.includes(file.path)) &&
        !confirm('이 항목의 초안과 함께 올린 파일을 버릴까요? 필요한 내용은 먼저 복사해 두세요.')) return
    group.files.forEach((file) => app.repo.discard(file.path))
  }

  async function publish() {
    if (busy || conflicts.length || app.repo.needsReload) return
    app.publishing = true
    try {
      await flushSaves()
      await app.repo.settle()
      app.repo.dropStrayUploads()
      if (!app.repo.changes().length) {
        open = false
        toast('저장할 변경이 없습니다.')
        return
      }
      const checked = app.repo.rev
      if ((await check()).length) return
      if (checked !== app.repo.rev) throw new Error('검사 중에 내용이 바뀌었습니다. 다시 확인해 주세요.')
      const headline = message.trim() || defaultMessage()
      if (privateContent(headline)) throw new Error('변경 설명에서 연락처나 지원서 주소를 삭제해 주세요.')
      const result = await app.repo.publish(headline, checked)
      open = false
      if (app.repo.needsReload) toast('저장은 완료됐지만 파일 목록을 읽지 못했습니다. 다시 게시하지 말고 새로고침해 주세요.', { error: true, duration: 12000 })
      else if (lab) toast('연습본에 저장했습니다. 다른 언어와 운영 사이트에는 반영되지 않습니다.')
      else toast(local ? '저장했습니다. 미리보기를 다시 만드는 중입니다.' : 'GitHub에 게시했습니다. 배포 결과를 확인하고 있습니다.')
      if (!lab) waitForSite(result)
      else { app.pendingBuild = {commit:result.commit}; setTimeout(() => { if (app.pendingBuild?.commit === result.commit) app.pendingBuild = null }, 100) }
    } catch (error) {
      if (error instanceof ConflictError) {
        await app.repo.flush()
        try {
          await app.repo.refresh()
          conflictNotice = ''
        } catch {
          conflictNotice = '같은 파일이 먼저 변경되어 게시를 중단했습니다. 새로고침하기 전에 내 내용과 첨부 파일을 따로 보관하세요.'
        }
      } else toast(error.message, { error: true })
    } finally {
      app.publishing = false
    }
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<div class="publish">
  {#if app.pendingBuild}
    <span class="building"><span class="spinner"></span>{local ? '미리보기 만드는 중' : '사이트에 반영 중'}</span>
  {/if}
  <button class="btn" class:primary={changes.length > 0} disabled={busy || !changes.length} onclick={openDialog}>
    {app.backend.publishLabel}{#if changes.length}<span class="badge">{groups.length}</span>{/if}
  </button>
</div>

{#if open}
  <div class="dialog-backdrop" role="presentation" onclick={(event) => { if (!busy && event.target === event.currentTarget) open = false }}>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="publish-title">
      <div class="dialog-head">
        <h2 id="publish-title">{lab ? edition + ' 연습본에 게시' : local ? '이 PC에 저장' : '사이트에 게시'}</h2>
        <p class="muted sub">{lab ? '선택한 언어의 연습본에만 적용됩니다. 다른 언어와 운영 사이트는 바뀌지 않습니다.' : local ? '아래 변경이 content 폴더에 저장되고 미리보기가 다시 만들어집니다.' : '아래 변경이 한 번에 GitHub에 올라가고 1~2분 뒤 사이트에 반영됩니다.'}</p>
      </div>
      <div class="dialog-body">
        <ul class="change-list">
          {#each groups as group (group.key)}
            <li>
              <span class="kind" data-kind={group.kind}>{kindLabel(group.kind)}</span>
              <span class="what"><strong>{title(group)}</strong>{#if group.files.length > 1}<span class="faint"> · 파일 {group.files.length}개</span>{/if}</span>
              <button class="btn ghost small" disabled={busy} onclick={() => undo(group)} title="이 변경 되돌리기">
                <Icon name="undo" size={14} /> 되돌리기
              </button>
            </li>
          {/each}
        </ul>
        {#if app.repo.needsReload}
          <p class="problems" role="alert">저장은 완료됐습니다. 파일 목록을 다시 읽으려면 새로고침해 주세요.</p>
        {:else if conflicts.length}
          <section class="problems" role="alert">
            <strong>원본이 바뀌었거나 초안의 기준을 확인할 수 없어 게시를 중단했습니다.</strong>
            <p>먼저 필요한 글을 복사하고 첨부 파일을 내려받으세요. 되돌리면 함께 변경한 파일도 지워집니다. 최신 내용에 내 변경을 다시 반영하세요.</p>
            {#each reviewPaths as path (path)}
              {@const draft = app.repo.drafts.get(path)}
              <details>
                <summary>{conflicts.includes(path) ? '충돌' : '함께 변경한 파일'} · {path}</summary>
                {#if draft.blob}
                  <a href={app.repo.url(path)} download={path.split('/').pop()}>내 첨부 파일 내려받기</a>
                {:else if draft.deleted}
                  <p>삭제 예정이었던 파일입니다.</p>
                {:else}
                  <label>내 초안<textarea readonly value={draft.text}></textarea></label>
                {/if}
                {#if !app.repo.files.has(path)}
                  <p>현재 저장소에 없는 파일입니다.</p>
                {:else if /\.(md|json)$/.test(path)}
                  {#await app.repo.original(path)}
                    <p>최신 내용을 읽고 있습니다.</p>
                  {:then original}
                    <label>저장소의 내용<textarea readonly value={original}></textarea></label>
                  {:catch}
                    <p>최신 내용을 읽지 못했습니다. 인터넷 연결을 확인하세요.</p>
                  {/await}
                {:else}
                  <a href={app.backend.fileURL(path)} target="_blank" rel="noopener">저장소의 첨부 파일 보기</a>
                {/if}
              </details>
            {/each}
          </section>
        {:else if conflictNotice}
          <p class="problems" role="alert">{conflictNotice}</p>
        {/if}
        {#if problems.length}
          <div class="problems" role="alert">
            <p><strong>고칠 곳이 있어 {local ? '저장' : '게시'}할 수 없습니다.</strong> 그대로 올리면 사이트를 만들다 멈출 수 있습니다.</p>
            <ul>
              {#each problems as problem, index (index)}
                <li>
                  {#if problem.href}<a href={problem.href} onclick={() => (open = false)}>{problem.where}</a>{:else}{problem.where}{/if}
                  · {problem.label}: {problem.message}
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if !local}
          <label class="field">
            <span class="field-label">변경 설명 <span class="optional">기록에 남습니다</span></span>
            <input class="input" bind:value={message} />
          </label>
        {/if}
      </div>
      <div class="dialog-foot">
        <button class="btn ghost" disabled={busy} onclick={() => (open = false)}>닫기</button>
        <button class="btn primary" onclick={publish} disabled={busy || app.repo.needsReload || conflicts.length > 0 || !groups.length || problems.length > 0}>
          {busy ? (local ? '저장하는 중…' : '게시하는 중…') : lab ? '연습 게시' : local ? '저장' : '게시'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .publish { display: flex; align-items: center; gap: .6rem; }
  .badge { display: inline-grid; place-items: center; min-width: 1.25rem; height: 1.25rem; padding: 0 .3rem; border-radius: 99px; background: rgb(255 255 255 / 22%); font-size: 12px; }
  .building { display: inline-flex; align-items: center; gap: .4rem; color: var(--muted); font-size: 12.5px; }
  .spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--accent); animation: spin 800ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .sub { margin-top: .35rem; font-size: 13px; }
  .problems { padding: .75rem .9rem; border-radius: var(--radius); background: var(--danger-soft); color: var(--danger); font-size: 13px; display: grid; gap: .35rem; }
  .problems details { min-width: 0; overflow-wrap: anywhere; }
  .problems summary { cursor: pointer; }
  .problems textarea { display: block; width: 100%; min-height: 8rem; font: 13px/1.5 monospace; color: var(--ink); }
  .problems ul { margin: 0; padding-left: 1.1rem; display: grid; gap: .2rem; }
  .problems a { color: inherit; font-weight: 600; }
  .change-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--radius); }
  .change-list li { display: flex; align-items: center; gap: .6rem; padding: .55rem .5rem .55rem .75rem; }
  .change-list li + li { border-top: 1px solid var(--line); }
  .what { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
  .what strong { font-weight: 600; color: var(--ink); }
  .kind { flex-shrink: 0; font-size: 11.5px; font-weight: 600; padding: .1rem .4rem; border-radius: 4px; background: var(--sunken); color: var(--muted); }
  .kind[data-kind="added"] { background: var(--ok-soft); color: var(--ok); }
  .kind[data-kind="deleted"] { background: var(--danger-soft); color: var(--danger); }
</style>
