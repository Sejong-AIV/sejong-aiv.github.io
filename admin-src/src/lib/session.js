import {blobToBase64, ConflictError, LoginError} from './backend.js'

export class SessionBackend {
  kind = 'github'
  sandbox = document.querySelector('meta[name="aiv-session"]')?.content === 'sandbox'
  label = this.sandbox ? 'PC 연습본' : 'GitHub'
  publishLabel = this.sandbox ? '연습 게시' : '게시'
  repo = 'Sejong-AIV/sejong-aiv.github.io'
  branch = 'main'
  edition = 'ko'
  proof = ''
  head = ''
  async call(action, data = {}) {
    const headers = {'X-AIV-Editor':'2', 'Content-Type':'application/json'}
    if (this.uid) headers['X-AIV-User'] = String(this.uid)
    if (this.proof) headers['X-AIV-Tab'] = this.proof
    const r = await fetch('/api/' + action, {method:'POST', credentials:'same-origin', redirect:'error', cache:'no-store', headers, body:JSON.stringify({...data,edition:this.edition})})
    const result = await r.json()
    if (r.status === 409) throw new ConflictError(result.paths || [])
    if (r.status === 401 || r.status === 403) {
      this.onExpire?.()
      throw new LoginError(result.error)
    }
    if (!r.ok) throw new Error(result.error || '연결할 수 없습니다.')
    return result
  }
  async login() {
    const data = await this.call('session')
    this.proof = data.proof || ''
    this.uid = data.user.id
    this.mode = data.mode
    this.expiresAt = data.expiresAt
    return data.user
  }
  async logout() { await this.call('logout'); this.proof = '' }
  async tree(commit) {
    const result = await this.call('tree',{commit})
    this.head = result.head
    return result.files
  }
  fileURL(path) {
    if (this.edition === 'en') path = path.replace(/^content\//, 'content/en/')
    const file = path.split('/').map(encodeURIComponent).join('/')
    return this.sandbox ? '/snapshot/' + this.head + '/' + file
      : 'https://raw.githubusercontent.com/' + this.repo + '/' + this.head + '/' + file
  }
  async readText(path) {
    const r = await fetch(this.fileURL(path),{credentials:'omit',redirect:'error',cache:'no-store'})
    if (!r.ok) throw new Error('글을 읽을 수 없습니다. 새로고침해 주세요.')
    return r.text()
  }
  async commit({message,files,deletes,bases}) {
    const changes = []
    for (const f of files) {
      changes.push({path:f.path,base:bases.get(f.path),...(f.blob ? {base64:await blobToBase64(f.blob)} : {text:f.text})})
    }
    for (const path of deletes) changes.push({path,base:bases.get(path),remove:true})
    return this.call('commit',{message,changes})
  }
}
