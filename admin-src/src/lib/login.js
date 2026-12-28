// Keep the two options mutually exclusive. Opening the editor never renews a login.
const KEY = 'aiv-editor-login-v1'
export const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000

function remove(area, expected) {
  try {
    const storage = globalThis[area]
    if (!expected || storage.getItem(KEY) === JSON.stringify(expected)) storage.removeItem(KEY)
  } catch { /* Browser privacy settings can disable storage. */ }
}

export function clearLogin(expected) {
  remove('sessionStorage', expected)
  remove('localStorage', expected)
}

export function saveLogin(repo, token, remember) {
  clearLogin()
  const login = { repo, token, expiresAt: remember ? Date.now() + REMEMBER_MS : null }
  try {
    const storage = remember ? localStorage : sessionStorage
    storage.setItem(KEY, JSON.stringify(login))
    return login
  } catch {
    return null // The current tab still works in memory.
  }
}

export function readLogin(repo) {
  for (const area of ['sessionStorage', 'localStorage']) {
    let raw
    try {
      raw = globalThis[area].getItem(KEY)
      if (!raw) continue
      const login = JSON.parse(raw)
      const now = Date.now()
      const validTime = area === 'sessionStorage'
        ? login.expiresAt === null
        : Number.isSafeInteger(login.expiresAt) && login.expiresAt > now && login.expiresAt <= now + REMEMBER_MS
      if (validTime && login.repo === repo && typeof login.token === 'string' && login.token.trim()) return login
    } catch { /* Ignore malformed data and unavailable storage. */ }
    if (raw) remove(area)
  }
  return null
}

// 30 days exceeds the browser's single setTimeout limit. Also check after sleep.
export function watchLogin(login, end) {
  if (!login?.expiresAt) return () => {}
  let timer
  function stop() {
    clearTimeout(timer)
    window.removeEventListener('storage', onStorage)
    document.removeEventListener('visibilitychange', check)
  }
  function onStorage(event) {
    if (event.key === null || event.key === KEY) check()
  }
  function check() {
    clearTimeout(timer)
    const remaining = login.expiresAt - Date.now()
    const current = readLogin(login.repo)
    if (remaining <= 0 || current?.token !== login.token || current.expiresAt !== login.expiresAt) {
      stop()
      clearLogin(login)
      end()
      return
    }
    timer = setTimeout(check, Math.min(remaining, 2_000_000_000))
  }
  window.addEventListener('storage', onStorage)
  document.addEventListener('visibilitychange', check)
  check()
  return stop
}
