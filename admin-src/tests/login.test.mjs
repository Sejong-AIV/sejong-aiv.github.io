import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { clearLogin, readLogin, saveLogin, watchLogin, REMEMBER_MS } from '../src/lib/login.js'

const repo = 'example/site'
const storage = () => {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
    get size() { return values.size },
  }
}
const now = Date.now
let clock
beforeEach(() => {
  for (const area of ['sessionStorage', 'localStorage']) {
    Object.defineProperty(globalThis, area, { value: storage(), writable: true, configurable: true })
  }
  globalThis.document = new EventTarget()
  globalThis.window = new EventTarget()
  clock = now()
  Date.now = () => clock
})
afterEach(() => { Date.now = now })

test('default login survives a reload but not a new tab', () => {
  const login = saveLogin(repo, 'dummy', false)
  assert.deepEqual(readLogin(repo), login)
  assert.equal(localStorage.size, 0)
  globalThis.sessionStorage = storage()
  assert.equal(readLogin(repo), null)
})

test('remember survives reopening, with exactly 30 days from the first login', () => {
  const login = saveLogin(repo, 'dummy', true)
  assert.equal(sessionStorage.size, 0)
  globalThis.sessionStorage = storage()
  clock += 30 * 86400000 - 1
  assert.deepEqual(readLogin(repo), login)
  clock++
  assert.equal(readLogin(repo), null)
  assert.equal(localStorage.size, 0)
})

test('switching modes, shared PC and logout leave no stale credentials', () => {
  const first = saveLogin(repo, 'first', true)
  const second = saveLogin(repo, 'second', false)
  clearLogin(first)
  assert.deepEqual(readLogin(repo), second)
  assert.equal(localStorage.size, 0)
  clearLogin(second)
  assert.equal(readLogin(repo), null)
  saveLogin(repo, 'third', true)
  clearLogin()
  assert.equal(readLogin(repo), null)
})

test('wrong repository, corrupt data and invalid expiry cannot restore', () => {
  saveLogin(repo, 'dummy', true)
  assert.equal(readLogin('another/site'), null)
  assert.equal(localStorage.size, 0)
  for (const raw of ['not JSON', 'null', ...[null, 0, clock + REMEMBER_MS + 1].map(expiresAt => JSON.stringify({ repo, token: 'dummy', expiresAt }))]) {
    localStorage.setItem('aiv-editor-login-v1', raw)
    assert.equal(readLogin(repo), null)
    assert.equal(localStorage.size, 0)
  }
})

test('an open editor expires after sleep and cannot erase a newer login', () => {
  const login = saveLogin(repo, 'dummy', true)
  let ended = 0
  const stop = watchLogin(login, () => { ended++ })
  try {
    clock += REMEMBER_MS
    document.dispatchEvent(new Event('visibilitychange'))
    assert.equal(ended, 1)
    assert.equal(localStorage.size, 0)
    const fresh = saveLogin(repo, 'new', true)
    clearLogin(login)
    assert.deepEqual(readLogin(repo), fresh)
  } finally { stop() }
})

test('storage blocked by the browser falls back to memory', () => {
  globalThis.localStorage = globalThis.sessionStorage = undefined
  assert.equal(saveLogin(repo, 'dummy', true), null)
  assert.equal(saveLogin(repo, 'dummy', false), null)
  assert.equal(readLogin(repo), null)
})

test('expired sessions cannot send GitHub requests before the timer wakes', async () => {
  globalThis.location = { href: 'https://example.org/site/admin/' }
  const { GitHubBackend, LoginError } = await import('../src/lib/backend.js')
  const backend = new GitHubBackend({ repo, branch: 'main', token: 'dummy', expiresAt: clock })
  globalThis.fetch = () => { throw new Error('network disabled') }
  await assert.rejects(backend.login(), LoginError)
})
