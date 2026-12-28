import { mount } from 'svelte'
import './app.css'
import SessionApp from './SessionApp.svelte'

const target = document.getElementById('app')
const editor = import.meta.env.VITE_EDITOR_ORIGIN || ''
const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
if ((editor && location.origin === editor) || (local && document.querySelector('meta[name="aiv-session"]'))) {
  mount(SessionApp, { target })
} else if (local && (document.querySelector('meta[name="aiv-local"]')?.content || import.meta.env.DEV)) {
  import('./App.svelte').then(({ default: App }) => mount(App, { target }))
} else {
  target.textContent = '편집실 연결을 준비하고 있습니다.'
}

if (import.meta.env.MODE === 'development') import('./lib/debug.js')
