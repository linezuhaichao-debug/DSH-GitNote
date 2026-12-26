import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const project = path.resolve(process.argv[2] || 'dsh-tolaria-notes')
const runtimeDir = process.env.TOLARIA_UI_TEST_RUNTIME
  ? path.resolve(process.env.TOLARIA_UI_TEST_RUNTIME)
  : path.resolve(project, '..', '.client-test-runtime')
const runtimeRequire = createRequire(path.join(runtimeDir, 'package.json'))
const { JSDOM } = runtimeRequire('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:9912/', pretendToBeVisual: true,
})
const { window } = dom
globalThis.window = window
globalThis.document = window.document
globalThis.HTMLElement = window.HTMLElement
globalThis.Event = window.Event
globalThis.KeyboardEvent = window.KeyboardEvent
try { Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true }) } catch { /* node exposes a read-only navigator */ }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
window.IS_REACT_ACT_ENVIRONMENT = true

const React = runtimeRequire('react')
const { createRoot } = runtimeRequire('react-dom/client')
const { act } = React
const h = React.createElement

let loadedModule
window.__ModuleLoader__ = { load(definition) { loadedModule = definition } }
await import(pathToFileURL(path.join(project, 'client.js')).href + `?t=${Date.now()}`)
assert.ok(loadedModule)

let dicts
const registered = new Map()
const ctx = {
  locale: {
    register(ns, dictionaries) { dicts = dictionaries; return () => {} },
    subscribe() { return () => {} },
    bind() {
      return (key, params = {}) => {
        const template = dicts?.zh?.[key] ?? key
        return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
      }
    },
  },
  layout: { selectPanel() {} },
  slots: {
    inject(name, callback) { callback(); return () => {} },
    register(options, Component) { registered.set(options.name + ':' + (options.key || options.id || ''), Component); return () => {} },
  },
}
loadedModule.factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require ' + name)
}).apply(ctx)
const Main = registered.get('main:tolaria-notes')
assert.ok(Main)

const now = new Date().toISOString()
const status = {
  state: 'synced', step: 'done', enabled: true, vaultPath: 'C:/test-vault', branch: 'main',
  remote: { name: 'origin', display: 'test/repo' }, ahead: 0, behind: 0, pendingFiles: 0,
  lastSyncAt: now, lastAttemptAt: now, lastFetchAt: now, lastCommit: null, lastError: null,
  conflict: null, nextScheduledAt: null,
}
function json(value) {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } })
}
globalThis.fetch = async (input) => {
  const url = String(input)
  if (url.endsWith('/setup')) return json({ ok: true, setup: { state: 'ready', configuredPath: 'C:/test-vault', vaultPath: 'C:/test-vault' } })
  if (url.endsWith('/status')) return json({ ok: true, status })
  if (url.includes('/notes?')) return json({ ok: true, vault: { name: 'test-vault', path: 'C:/test-vault' }, total: 0, matched: 0, skipped: 0, query: '', notes: [] })
  throw new Error('unexpected request ' + url)
}

const container = document.getElementById('root')
const root = createRoot(container)
try {
  await act(async () => { root.render(h(Main, {})) })
  await waitFor(() => document.querySelector('.tn-new-btn'))
  const newButton = document.querySelector('.tn-new-btn')
  newButton.focus()
  assert.equal(document.activeElement, newButton)

  await act(async () => { newButton.click() })
  await waitFor(() => document.querySelector('.tn-modal'))
  let modal = document.querySelector('.tn-modal')
  const input = modal.querySelector('input')
  assert.equal(document.activeElement, input, 'autoFocus should land on the title input')
  assert.equal(document.querySelector('.tn-shell').hasAttribute('inert'), true)

  const focusables = () => Array.from(modal.querySelectorAll('button:not([disabled]), input:not([disabled])'))
  const list = focusables()
  const first = list[0]
  const last = list[list.length - 1]
  last.focus()
  assert.equal(document.activeElement, last)
  await act(async () => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
  })
  assert.equal(document.activeElement, first, 'Tab on the last dialog control wraps to the first')
  await act(async () => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
  })
  assert.equal(document.activeElement, last, 'Shift+Tab on the first dialog control wraps to the last')

  await act(async () => {
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await waitFor(() => !document.querySelector('.tn-modal'))
  assert.equal(document.activeElement, newButton, 'Escape should restore focus to the trigger')

  // A second open/close via the Cancel button must restore focus too.
  await act(async () => { newButton.click() })
  await waitFor(() => document.querySelector('.tn-modal'))
  modal = document.querySelector('.tn-modal')
  assert.equal(document.activeElement, modal.querySelector('input'))
  const cancel = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent.trim() === '取消')
  assert.ok(cancel)
  await act(async () => { cancel.click() })
  await waitFor(() => !document.querySelector('.tn-modal'))
  assert.equal(document.activeElement, newButton, 'Cancel should restore focus to the trigger')

  // Clicking the sync pill opens sync details as a transient hint. It must
  // clear itself after a few seconds, and a second click must still collapse it.
  const syncPill = document.querySelector('.tn-sync-status')
  assert.ok(syncPill)
  assert.equal(syncPill.getAttribute('aria-expanded'), 'false')
  assert.equal(document.querySelector('.tn-sync-info'), null)
  await act(async () => { syncPill.click() })
  await waitFor(() => document.querySelector('.tn-sync-info'))
  assert.equal(syncPill.getAttribute('aria-expanded'), 'true')
  assert.match(document.querySelector('.tn-sync-info').textContent, /test\/repo/)
  await waitFor(() => !document.querySelector('.tn-sync-info'), 7000)
  assert.equal(syncPill.getAttribute('aria-expanded'), 'false')
  await act(async () => { syncPill.click() })
  await waitFor(() => document.querySelector('.tn-sync-info'))
  await act(async () => { syncPill.click() })
  await waitFor(() => !document.querySelector('.tn-sync-info'))
  assert.equal(syncPill.getAttribute('aria-expanded'), 'false')

  console.log('CLIENT_DOM_FOCUS_OK', JSON.stringify({
    activeTag: document.activeElement.tagName,
    activeClass: document.activeElement.className,
    inertCleared: !document.querySelector('.tn-shell').hasAttribute('inert'),
    syncInfoAutoHidden: true,
  }))
} finally {
  await act(async () => { root.unmount() })
  window.close()
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }

async function waitFor(fn, timeout = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const value = await fn()
    if (value) return value
    await sleep(40)
  }
  throw new Error('waitFor timed out')
}
