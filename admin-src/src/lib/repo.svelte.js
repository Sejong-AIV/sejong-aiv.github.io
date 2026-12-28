// Files of the site plus the editor's unpublished changes ("drafts").
// A private browser stores drafts by account. Shared PCs use memory only.
import { ConflictError } from './backend.js'
import { SvelteMap } from 'svelte/reactivity'
import { getPath, parseEntry, serializeEntry, setPath } from './util.js'

const DB = 'aiv-admin'

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export const storage = $state({ ok: true }) // false when this browser refuses IndexedDB (some private windows)

async function idb(mode, fn) {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode)
      const result = fn(tx.objectStore('drafts'))
      db.close()
      tx.oncomplete = () => resolve(result?.result)
      tx.onabort = () => reject(tx.error)
    })
  } catch {
    storage.ok = false // private windows may block storage; editing still works but closing the tab loses drafts
    return undefined
  }
}

/** "settings/pages#home.title" -> { path, field, type } */
export function resolveTarget(target) {
  const [file, field = ''] = target.split('#')
  if (file.startsWith('settings/')) return { path: `content/${file}.json`, field, type: 'json', file }
  return { path: `content/${file}/index.md`, field, type: 'entry', file }
}

export function draftKey(backend, user) {
  if (backend.kind === 'local') return 'local'
  if (backend.identity === 'access') {
    if (typeof user.id !== 'string' || !/^[a-f0-9]{64}$/.test(user.id)) throw new Error('초안 작성자를 확인할 수 없습니다.')
    return `access:${backend.repo}:${backend.branch}:user:${user.id}`
  }
  if (!Number.isSafeInteger(user.id)) throw new Error('초안 작성자를 확인할 수 없습니다.')
  return `github:${backend.repo}:${backend.branch}:user:${user.id}`
}

export class Repo {
  publishing = $state(false)
  needsReload = $state(false)
  writing = $state(false)
  writes = Promise.resolve()
  pending = new Set()
  inFlight = new Map()
  files = new SvelteMap() // path -> { size, sha }
  drafts = new SvelteMap() // path -> { text } | { blob } | { deleted: true }
  rev = $state(0)
  cache = new Map() // path -> original text
  urls = new Map() // path -> object URL of a draft blob

  constructor(backend, key) {
    this.backend = backend
    this.key = key // null for shared PCs. Never import unowned legacy GitHub drafts.
  }

  async load() {
    await this.refresh()
    if (!this.key) return
    // A second tab must never overwrite the whole draft store of the first one.
    if (globalThis.navigator?.locks) {
      await new Promise((resolve, reject) => {
        navigator.locks.request(DB + ':' + this.key, { ifAvailable: true }, (lock) => {
          if (!lock) return reject(new Error('같은 계정의 편집실이 다른 탭에 열려 있습니다. 먼저 그 탭을 닫아 주세요.'))
          return new Promise((release) => {
            this.release = release
            resolve()
          })
        }).catch(reject)
      })
    }
    const saved = (await idb('readonly', (store) => store.get(this.key))) || {}
    for (const [path, draft] of Object.entries(saved)) this.drafts.set(path, draft)
    this.rev++
  }

  async refresh(commit) {
    const files = await this.backend.tree(commit)
    this.files.clear()
    for (const file of files) this.files.set(file.path, file)
    this.cache.clear()
    this.rev++
  }

  persist() {
    if (!this.key) return
    clearTimeout(this.persistTimer)
    this.writing = true
    this.persistTimer = setTimeout(() => this.flush(), 300)
  }

  async flush() {
    if (!this.key) return
    clearTimeout(this.persistTimer)
    if (this.writing) {
      const plain = Object.fromEntries(this.drafts)
      const write = this.writes.then(() => idb('readwrite', (store) => store.put(plain, this.key)))
      this.writes = write
      this.persistTimer = null
      await write
      if (this.writes === write && !this.persistTimer) this.writing = false
    } else await this.writes
  }

  async close() {
    await this.settle()
    await this.flush()
    this.release?.()
    this.key = null
    for (const url of this.urls.values()) URL.revokeObjectURL(url)
    this.urls.clear()
  }

  async settle() {
    while (this.pending.size) await Promise.all(this.pending)
  }

  // null means absent. An unknown base on a restored draft is never auto-approved.
  baseFor(path) {
    const previous = this.drafts.get(path)
    return previous ? previous.base : this.files.get(path)?.sha ?? null
  }

  stage(path, change) {
    this.drafts.set(path, { ...change, base: this.baseFor(path) })
  }

  conflicts() {
    if (this.backend.kind !== 'github') return []
    return [...this.drafts.keys()].filter((path) => this.drafts.get(path).base !== (this.files.get(path)?.sha ?? null))
  }

  // ------------------------------------------------------------ reading
  exists(path) {
    const draft = this.drafts.get(path)
    if (draft) return !draft.deleted
    return this.files.has(path)
  }

  list(prefix) {
    const found = new Set()
    for (const path of this.files.keys()) if (path.startsWith(prefix)) found.add(path)
    for (const [path, draft] of this.drafts) {
      if (!path.startsWith(prefix)) continue
      if (draft.deleted) found.delete(path)
      else found.add(path)
    }
    return [...found].sort()
  }

  async original(path) {
    if (!this.files.has(path)) return null
    if (!this.cache.has(path)) this.cache.set(path, this.backend.readText(path))
    try {
      return await this.cache.get(path)
    } catch (error) {
      this.cache.delete(path)
      throw error
    }
  }

  async text(path) {
    const draft = this.drafts.get(path)
    if (draft?.deleted) return null
    if (draft && 'text' in draft) return draft.text
    return this.original(path)
  }

  async json(path, fallback = {}) {
    const text = await this.text(path)
    return text ? JSON.parse(text) : structuredClone(fallback)
  }

  async entry(path) {
    const text = await this.text(path)
    return text == null ? null : parseEntry(text)
  }

  url(path) {
    const draft = this.drafts.get(path)
    if (draft?.blob) {
      if (!this.urls.has(path)) this.urls.set(path, URL.createObjectURL(draft.blob))
      return this.urls.get(path)
    }
    return this.backend.fileURL(path)
  }

  // ------------------------------------------------------------ writing
  setText(path, text) {
    const task = this.writeText(path, text).finally(() => this.pending.delete(task))
    this.pending.add(task)
    return task
  }

  async writeText(path, text) {
    // Another file may finish publishing and refresh the tree while we read.
    // Bind this edit to the version visible when typing started.
    const base = this.baseFor(path)
    const original = this.files.has(path) ? await this.original(path).catch(() => null) : null
    // keep the file's own line endings so a one-word edit is a one-line change in git
    if (original?.includes('\r\n')) text = text.replace(/\r?\n/g, '\r\n')
    if (original !== null && original === text && !this.inFlight.has(path)) this.drafts.delete(path)
    else this.drafts.set(path, { text, base })
    this.rev++
    this.persist()
  }

  setJSON(path, value) {
    return this.setText(path, JSON.stringify(value, null, 2) + '\n')
  }

  setEntry(path, meta, body) {
    return this.setText(path, serializeEntry(meta, body))
  }

  setBlob(path, blob) {
    if (this.urls.has(path)) URL.revokeObjectURL(this.urls.get(path))
    this.urls.delete(path)
    this.stage(path, { blob })
    this.rev++
    this.persist()
  }

  remove(path) {
    if (this.files.has(path) || this.inFlight.has(path)) this.stage(path, { deleted: true })
    else this.drafts.delete(path)
    this.rev++
    this.persist()
  }

  discard(path) {
    if (this.urls.has(path)) URL.revokeObjectURL(this.urls.get(path))
    this.urls.delete(path)
    this.drafts.delete(path)
    this.rev++
    this.persist()
  }

  /** Move the unpublished files of a new post to another folder (its address changed before publishing). */
  moveFolder(from, to) {
    for (const [path, draft] of [...this.drafts]) {
      if (!path.startsWith(from + '/') || this.files.has(path)) continue
      const target = to + path.slice(from.length)
      this.drafts.delete(path)
      this.drafts.set(target, { ...draft, base: null })
      if (this.urls.has(path)) {
        this.urls.set(target, this.urls.get(path))
        this.urls.delete(path)
      }
    }
    this.rev++
    this.persist()
  }

  /**
   * Photos uploaded into a post and then taken out of it again (a photo row's ×) are
   * kept until publishing so undo can bring them back; whatever the post no longer
   * names is dropped here instead of being published as a stray file.
   */
  dropStrayUploads() {
    for (const [path, draft] of [...this.drafts]) {
      if (!draft.blob || this.files.has(path)) continue
      const match = path.match(/^(content\/.+)\/([^/]+)$/)
      if (!match) continue
      const index = `${match[1]}/index.md`
      if (!this.files.has(index) && !this.drafts.has(index)) continue // not a post folder
      const text = this.drafts.get(index)?.text
      if (text == null || !text.includes(match[2])) this.discard(path)
    }
  }

  // ------------------------------------------------------- field access
  async getField(target) {
    const { path, field, type } = resolveTarget(target)
    if (type === 'json') return getPath(await this.json(path), field)
    const entry = await this.entry(path)
    return entry ? getPath(entry.meta, field) : undefined
  }

  async setField(target, value) {
    const { path, field, type } = resolveTarget(target)
    if (type === 'json') return this.setJSON(path, setPath(await this.json(path), field, value))
    const entry = await this.entry(path)
    return this.setEntry(path, setPath(entry.meta, field, value), entry.body)
  }

  // ------------------------------------------------------------ publish
  changes() {
    void this.rev
    return [...this.drafts].map(([path, draft]) => ({
      path,
      kind: draft.deleted ? 'deleted' : this.files.has(path) ? 'modified' : 'added',
      binary: Boolean(draft.blob),
    }))
  }

  async publish(message, checkedRevision) {
    if (this.publishing) throw new Error('이미 게시하는 중입니다.')
    if (this.needsReload) throw new Error('파일 목록을 다시 불러온 뒤 게시해 주세요.')
    this.publishing = true
    try {
      await this.settle()
      if (checkedRevision !== undefined && checkedRevision !== this.rev) throw new Error('내용이 바뀌었습니다. 다시 확인해 주세요.')
      const conflicts = this.conflicts()
      if (conflicts.length) throw new ConflictError(conflicts)
      const files = []
      const deletes = []
      const bases = new Map()
      this.inFlight = new Map(this.drafts)
      for (const [path, draft] of this.inFlight) {
        bases.set(path, draft.base)
        if (draft.deleted) deletes.push(path)
        else files.push(draft.blob ? { path, blob: draft.blob } : { path, text: draft.text })
      }
      if (!bases.size) throw new Error('게시할 변경이 없습니다.')
      const result = await this.backend.commit({ message, files, deletes, bases })
      // The commit is durable even if the read after it fails. Read exactly our
      // commit, never rebase a later edit on another author's intervening commit.
      try {
        await this.refresh(result.commit)
      } catch {
        this.needsReload = true
      }
      for (const [path, sent] of this.inFlight) {
        const remaining = this.drafts.get(path)
        if (sent === remaining) this.discard(path)
        else if (remaining && !this.needsReload) {
          this.drafts.set(path, { ...remaining, base: this.files.get(path)?.sha ?? null })
        }
      }
      if (!this.needsReload) {
        for (const { path, text } of files) if (text !== undefined) this.cache.set(path, Promise.resolve(text))
      }
      this.rev++
      this.persist()
      await this.flush()
      return result
    } finally {
      this.inFlight.clear()
      this.publishing = false
    }
  }
}
