// Run with Node 24+ from admin-src. Compile the actual Svelte module without
// starting Vite (its buildStart hook clears admin/app). No network or real login.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { compileModule } from 'svelte/compiler'
import { load as yaml } from 'js-yaml'
import { checkDeletedLinks, validate, privateContent } from '../src/lib/schema.js'

globalThis.location = { href: 'https://example.org/site/admin/' }
globalThis.fetch = () => { throw new Error('Network disabled during editor tests') }
registerHooks({
  load(url, context, next) {
    if (!url.endsWith('/repo.svelte.js')) return next(url, context)
    const source = readFileSync(new URL(url), 'utf8')
    return { format: 'module', shortCircuit: true, source: compileModule(source, { filename: 'repo.svelte.js' }).js.code }
  },
})
const { GitHubBackend, ConflictError } = await import('../src/lib/backend.js')
const { Repo, draftKey } = await import('../src/lib/repo.svelte.js')
const path = 'content/settings/pages.json'
const other = 'content/settings/other.json'

// Async storage stub. Each read/write goes through the editor's real IDB wrapper.
const db = new Map()
globalThis.indexedDB = {
  open() {
    const request = { result: {
      close() {},
      transaction() {
        const tx = { objectStore: () => ({
          get: (key) => ({ result: structuredClone(db.get(key)) }),
          put: (value, key) => db.set(key, structuredClone(value)),
        }) }
        queueMicrotask(() => tx.oncomplete())
        return tx
      },
    } }
    queueMicrotask(() => request.onsuccess())
    return request
  },
}

function fixture() {
  db.clear()
  const state = { head: 'h1', commits: 0, remote: new Map([[path, 'original']]) }
  const backend = new GitHubBackend({ repo: 'club/site', branch: 'main' })
  backend.headCommit = async () => state.head
  backend.treeAt = async () => [...state.remote].map(([path, text]) => ({ path, sha: 'sha-' + text }))
  backend.readText = async (path) => state.remote.get(path)
  backend.api = async (endpoint, options) => {
    assert.equal(endpoint, '/graphql')
    const { input } = JSON.parse(options.body).variables
    assert.equal(input.expectedHeadOid, state.head)
    state.commits++
    for (const { path, contents } of input.fileChanges.additions) state.remote.set(path, Buffer.from(contents, 'base64').toString())
    for (const { path } of input.fileChanges.deletions) state.remote.delete(path)
    state.head = 'commit-' + state.commits
    return { data: { createCommitOnBranch: { commit: { oid: state.head } } } }
  }
  const open = async (id = 11) => {
    const repo = new Repo(backend, id ? draftKey(backend, { id }) : null)
    await repo.load()
    return repo
  }
  return { backend, state, open }
}

test('conflict survives reload, a further edit, and another publish attempt', async () => {
  const { open, state } = fixture()
  const first = await open()
  await first.setText(path, 'local')
  state.head = 'h2'
  state.remote.set(path, 'another editor')
  await assert.rejects(first.publish('first'), ConflictError)
  await first.close()
  const next = await open()
  assert.equal(await next.text(path), 'local')
  assert.equal(await next.original(path), 'another editor')
  await next.setText(path, 'local again')
  assert.deepEqual(next.conflicts(), [path])
  await assert.rejects(next.publish('retry'), ConflictError)
  assert.equal(state.commits, 0)
  next.discard(path)
  await next.setText(path, 'merged manually')
  await next.publish('after review')
  assert.equal(state.remote.get(path), 'merged manually')
  await next.close()
})

test('removal and a new attachment keep their own base across logout', async () => {
  const { open, state } = fixture()
  const first = await open()
  first.remove(path)
  const photo = 'content/activity/demo/01.webp'
  first.setBlob(photo, new Blob(['data']))
  await first.close()
  state.head = 'h2'
  state.remote.set(path, 'changed')
  state.remote.set(photo, 'another photo')
  const next = await open()
  assert.deepEqual(next.conflicts(), [path, photo])
  await assert.rejects(next.publish('retry'), ConflictError)
  assert.equal(state.commits, 0)
  await next.close()
})

test('a change elsewhere does not block publishing', async () => {
  const { open, state } = fixture()
  const repo = await open()
  await repo.setText(path, 'ours')
  state.head = 'h2'
  state.remote.set(other, 'theirs')
  await repo.publish('independent')
  assert.equal(state.remote.get(other), 'theirs')
  assert.equal(state.remote.get(path), 'ours')
  assert.equal(repo.changes().length, 0)
  await repo.close()
})

test('late edits survive completion, reload and the next commit', async () => {
  const { open, state, backend } = fixture()
  const repo = await open()
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  const commit = backend.commit.bind(backend)
  backend.commit = async (request) => { started.resolve(); await response.promise; return commit(request) }
  await repo.setText(path, 'first')
  const running = repo.publish('one')
  await started.promise
  await assert.rejects(repo.publish('duplicate'))
  await repo.setText(path, 'second')
  await repo.setText(other, 'new')
  response.resolve()
  await running
  assert.equal(state.remote.get(path), 'first')
  assert.equal(state.remote.has(other), false)
  await repo.close()
  const next = await open()
  assert.equal(await next.text(path), 'second')
  assert.equal(await next.text(other), 'new')
  await next.publish('two')
  assert.equal(state.remote.get(path), 'second')
  assert.equal(state.commits, 2)
  await next.close()
})

test('a delayed read cannot silently rebase the next edit onto someone else’s version', async () => {
  const { open, state, backend } = fixture()
  state.remote.set(other, 'before')
  const repo = await open()
  await repo.setText(path, 'first')
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  const commit = backend.commit.bind(backend)
  backend.commit = async (request) => { started.resolve(); await response.promise; return commit(request) }
  const running = repo.publish('one')
  await started.promise
  const reading = Promise.withResolvers()
  backend.readText = () => reading.promise
  const typing = repo.setText(other, 'edited while publishing')
  state.remote.set(other, 'someone else')
  state.head = 'h2'
  response.resolve()
  await running
  reading.resolve('before')
  await typing
  assert.deepEqual(repo.conflicts(), [other])
  await assert.rejects(repo.publish('two'), ConflictError)
  assert.equal(state.remote.get(other), 'someone else')
  await repo.close()
})

test('a successful commit followed by a failed tree read is not published twice', async () => {
  const { open, state, backend } = fixture()
  const repo = await open()
  await repo.setText(path, 'first')
  backend.treeAt = async () => { throw new Error('offline') }
  const result = await repo.publish('one')
  assert.equal(result.commit, 'commit-1')
  assert.equal(repo.needsReload, true)
  assert.equal(repo.changes().length, 0)
  await assert.rejects(repo.publish('oops'))
  assert.equal(state.commits, 1)
  await repo.close()
})

test('Access drafts use a separate per-account namespace without storing email', () => {
  const backend = {kind:'github', identity:'access', repo:'club/site', branch:'main'}
  const a = draftKey(backend, {id:'a'.repeat(64),name:'member@example.invalid'})
  assert.ok(a.startsWith('access:club/site:main:user:') && !a.includes('@'))
  assert.notEqual(a, draftKey(backend, {id:'b'.repeat(64)}))
  assert.throws(() => draftKey(backend, {id:12}))
})

test('legacy drafts, accounts and shared PC sessions stay separate', async () => {
  const { open, backend } = fixture()
  const legacy = 'github:club/site:main'
  db.set(legacy, { [path]: { text: 'unknown' } })
  assert.throws(() => draftKey(backend, {}))
  const first = await open()
  assert.equal(first.drafts.size, 0)
  await first.setText(path, 'private')
  await first.close()
  const second = await open(12)
  assert.equal(second.drafts.size, 0)
  await second.close()
  const shared = await open(null)
  assert.equal(shared.drafts.size, 0)
  await shared.setText(path, 'temporary')
  await shared.close()
  assert.equal(db.has(null), false)
  assert.equal(db.get(legacy)[path].text, 'unknown')
  const restored = await open()
  assert.equal(await restored.text(path), 'private')
  await restored.close()
})

test('unknown base and incomplete remote listings fail closed', async () => {
  const { open, backend } = fixture()
  db.set(draftKey(backend, { id: 11 }), { [path]: { text: 'unknown' } })
  const repo = await open()
  await assert.rejects(repo.publish('unknown'), ConflictError)
  await repo.close()
  const gh = new GitHubBackend({ repo: 'club/site', branch: 'main' })
  gh.api = async () => ({ truncated: true, tree: [] })
  await assert.rejects(gh.treeAt('h1'))
})

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const settings = yaml(read('admin/config.yml')).collections.find((collection) => collection.files).files
function check(name, update) {
  const setting = settings.find((item) => item.file === 'content/settings/' + name + '.json')
  const data = JSON.parse(read(setting.file))
  update(data)
  return validate(setting.fields, data)
}
test('schema and generator allow one slide and missing press thumbnail', () => {
  assert.equal(check('hero', (data) => { data.slides.length = 1 }).length, 0)
  assert.ok(check('hero', (data) => { data.slides = [] }).length)
  assert.equal(check('press', (data) => {
    data.articles = [{ title: 'article', date: '2026-10-01', outlet: 'news', url: 'https://example.org/' }]
  }).length, 0)
})
test('preflight catches reversed dates, missing dates, invalid links and private content', () => {
  assert.ok(check('recruitment', (data) => { data.start = '2026-10-02'; data.end = '2026-10-01' }).length)
  assert.ok(check('recruitment', (data) => { data.start = '2026-02-30' }).length)
  assert.ok(check('history', (data) => { data.items = [{ title: 'A' }] }).length)
  assert.ok(check('events', (data) => { data.items = [{ title: 'A', date: '2026-10-02', url: 'file:example' }] }).length)
  assert.ok(privateContent('[form](https://' + 'forms.gle' + '/example)'))
  assert.ok(privateContent('010-' + '0000-0000'))
  assert.equal(privateContent('https://example.org/news'), '')
})

test('a deleted activity referenced by history must be unlinked first', async () => {
  const { open, state } = fixture()
  const activity = 'content/activity/example/index.md'
  const history = 'content/settings/history.json'
  state.remote.set(activity, '{}')
  state.remote.set(history, JSON.stringify({ items: [{ title: 'Event', post: 'example' }] }))
  const repo = await open()
  repo.remove(activity)
  const schema = yaml(read('admin/config.yml'))
  assert.equal((await checkDeletedLinks(schema, repo))[0].href, '#/s/history')
  await repo.setJSON(history, { items: [] })
  assert.deepEqual(await checkDeletedLinks(schema, repo), [])
  await repo.close()
})

test('failed commit keeps drafts and a changed revision needs a new review', async () => {
  const { open, backend, state } = fixture()
  const repo = await open()
  await repo.setText(path, 'checked')
  const reviewed = repo.rev
  await repo.setText(path, 'changed')
  await assert.rejects(repo.publish('outdated', reviewed))
  assert.equal(state.commits, 0)
  backend.commit = async () => { throw new Error('offline') }
  await assert.rejects(repo.publish('offline'))
  assert.equal(await repo.text(path), 'changed')
  assert.equal(repo.publishing, false)
  await repo.close()
})
