import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// Built client bundle in jsdom: after the Host plugin has gone away, two
// consecutive 404 probes must withdraw every registration this plugin made
// and leave the notes panel if it is currently rendered.
const project = path.resolve(process.argv[2] || '.')
const runtimeDir = process.env.GITNOTE_UI_TEST_RUNTIME
  ? path.resolve(process.env.GITNOTE_UI_TEST_RUNTIME)
  : path.resolve(project, '..', '.client-test-runtime')
const runtimeRequire = createRequire(path.join(runtimeDir, 'package.json'))
const { JSDOM } = runtimeRequire('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div class="tn-root"></div></body></html>', {
  url: 'http://127.0.0.1:9917/', pretendToBeVisual: true,
})
const { window } = dom
globalThis.window = window
globalThis.document = window.document
globalThis.HTMLElement = window.HTMLElement
try { Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true }) } catch { /* Node's navigator is read-only */ }

let loadedModule
window.__ModuleLoader__ = { load(definition) { loadedModule = definition } }
await import(pathToFileURL(path.join(project, 'client.js')).href + `?t=${Date.now()}`)
assert.ok(loadedModule)
assert.equal(loadedModule.id, 'dsh-plugin-cloud-notes')

let dicts
let localeDisposed = false
const registrations = new Map()
const layoutCalls = []
const ctx = {
  locale: {
    register(ns, dictionaries) { dicts = dictionaries; return () => { localeDisposed = true } },
    subscribe() { return () => {} },
    bind() {
      return (key, params = {}) => {
        const template = dicts?.zh?.[key] ?? key
        return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
      }
    },
  },
  layout: { selectPanel(id) { layoutCalls.push(id) } },
  slots: {
    inject(name, callback) {
      let active = true
      const disposeRegistration = callback()
      return () => {
        if (!active) return
        active = false
        disposeRegistration?.()
      }
    },
    register(options, Component) {
      const key = options.name + ':' + (options.key || options.id || '')
      registrations.set(key, Component)
      return () => { registrations.delete(key) }
    },
  },
  get() { return undefined },
}

let probes = 0
const realFetch = globalThis.fetch
globalThis.fetch = async (input) => {
  const url = String(input)
  probes++
  return new Response(JSON.stringify({ ok: false, error: { code: 'not_found', message: 'plugin removed' } }), {
    status: 404, headers: { 'content-type': 'application/json' },
  })
}

const plugin = loadedModule.factory((name) => {
  if (name === 'react') return runtimeRequire('react')
  throw new Error('unexpected require ' + name)
})
const dispose = plugin.apply(ctx)
assert.equal(typeof dispose, 'function')
assert.deepEqual([...registrations.keys()].sort(), ['main:gitnote-notes', 'sidebar.panellist:gitnote-notes'])
assert.equal(localeDisposed, false)

try {
  // The watcher ticks every 4 s; two consecutive 404s are required.
  await waitFor(() => registrations.size === 0, 12000)
  assert.equal(localeDisposed, true)
  assert.deepEqual(layoutCalls, [null], 'an open notes panel returns to the conversation before cleanup')
  assert.ok(probes >= 2)
  assert.equal(registrations.size, 0)
  // A cleanup returned by apply remains safe to call again.
  dispose()
  assert.equal(registrations.size, 0)
  console.log('CLIENT_PRESENCE_DOM_OK', JSON.stringify({ probes, registrations: 0, layoutCalls }))
} finally {
  dispose()
  globalThis.fetch = realFetch
  window.close()
}

async function waitFor(fn, timeout) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (fn()) return
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error('waitFor timed out')
}
