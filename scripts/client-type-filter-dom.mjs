import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// Real client.js + ReactDOM + jsdom against the real Host HTTP/NotesEngine.
// Covers the left-list type filter: facets, search combination, empty state,
// clearing filters, and creating a note while a named type is active.
const project = path.resolve(process.argv[2] || 'dsh-gitnote-notes')
const runtimeDir = process.env.GITNOTE_UI_TEST_RUNTIME
  ? path.resolve(process.env.GITNOTE_UI_TEST_RUNTIME)
  : path.resolve(project, '..', '.client-test-runtime')
const runtimeRequire = createRequire(path.join(runtimeDir, 'package.json'))
const { JSDOM } = runtimeRequire('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:9913/', pretendToBeVisual: true,
})
const { window } = dom
globalThis.window = window
globalThis.document = window.document
globalThis.HTMLElement = window.HTMLElement
globalThis.Element = window.Element
globalThis.Node = window.Node
globalThis.Event = window.Event
globalThis.KeyboardEvent = window.KeyboardEvent
try { Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true }) } catch { /* Node's navigator is read-only */ }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
window.IS_REACT_ACT_ENVIRONMENT = true

const React = runtimeRequire('react')
const { createRoot } = runtimeRequire('react-dom/client')
const { act } = React
const h = React.createElement
const scrollCalls = []
window.Element.prototype.scrollIntoView = function scrollIntoView(options) {
  scrollCalls.push({ id: this.id, options })
}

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
const Main = registered.get('main:gitnote-notes')
assert.ok(Main)

const { resolveConfig } = await import(pathToFileURL(path.join(project, 'src/config.js')).href)
const { NotesEngine } = await import(pathToFileURL(path.join(project, 'src/engine.js')).href)
const { createGitNoteHttpHandler } = await import(pathToFileURL(path.join(project, 'src/http.js')).href)

const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-type-filter-dom-'))
const engine = new NotesEngine(resolveConfig({
  vaultPath: vault, autoSync: false, watchVault: false, syncOnStart: false,
}))
await engine.createNote({ path: '苹果设计.md', content: '---\ntype: 设计理论\n---\n\n# 苹果设计\n\n苹果味的设计笔记，关联 [[技术苹果]]。\n' })
await engine.createNote({ path: '香蕉设计.md', content: '---\ntype: 设计理论\n---\n\n# 香蕉设计\n\n香蕉味的设计笔记。\n' })
await engine.createNote({ path: '技术苹果.md', content: '---\ntype: 技术笔记\n---\n\n# 技术苹果\n\n苹果味的技术笔记。\n' })
await engine.createNote({ path: '无类型笔记.md', content: '# 无类型笔记\n\n苹果味的未分类笔记。\n' })
const server = http.createServer((req, res) => void createGitNoteHttpHandler(engine, {
  inspectSetup: async () => ({ state: 'ready', configuredPath: vault, vaultPath: vault }),
})(req, res, { principal: { kind: 'owner' } }))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`
const realFetch = globalThis.fetch
const requestedUrls = []
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url
  requestedUrls.push(url)
  return realFetch(url.startsWith('/') ? base + url : url, init)
}

function nativeValue(el, value) {
  const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
  setter.call(el, value)
  el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}

function listTitles() {
  return Array.from(document.querySelectorAll('.tn-note-item .tn-note-title')).map((el) => el.textContent).sort()
}

function listHeadText() {
  return document.querySelector('.tn-list-head')?.textContent || ''
}

async function chooseType(label) {
  await openTypeMenu()
  const option = Array.from(document.querySelectorAll('.tn-type-option')).find((item) => {
    return item.querySelector('.tn-type-option-label')?.textContent.startsWith(label + ' (')
  })
  assert.ok(option, `missing type option: ${label}`)
  await act(async () => { option.click() })
  await waitFor(() => !document.querySelector('.tn-type-menu'))
}

async function openTypeMenu() {
  const trigger = document.querySelector('.tn-type-trigger')
  assert.ok(trigger, 'type filter trigger should exist')
  if (trigger.getAttribute('aria-expanded') !== 'true') await act(async () => { trigger.click() })
  await waitFor(() => document.querySelector('.tn-type-menu[role="listbox"]'))
  return trigger
}

function typeOptions() {
  return Array.from(document.querySelectorAll('.tn-type-option')).map((option) => ({
    label: option.querySelector('.tn-type-option-label')?.textContent || '',
    selected: option.getAttribute('aria-selected') === 'true',
  }))
}

async function setQuery(value) {
  const input = document.querySelector('.tn-search input')
  assert.ok(input, 'search input should exist')
  await act(async () => { nativeValue(input, value) })
}

const container = document.getElementById('root')
const root = createRoot(container)
window.localStorage.setItem('dsh.gitnote-notes.last', '无类型笔记.md')
try {
  await act(async () => { root.render(h(Main, {})) })
  await waitFor(() => listTitles().length === 4 && document.querySelector('.tn-editor-title')?.textContent === '无类型笔记')

  const trigger = document.querySelector('.tn-type-trigger')
  assert.ok(trigger)
  assert.equal(trigger.tagName, 'BUTTON')
  assert.equal(trigger.id, 'tn-type-filter')
  assert.equal(trigger.getAttribute('role'), 'combobox')
  assert.equal(trigger.getAttribute('aria-haspopup'), 'listbox')
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  assert.equal(document.querySelector('label[for="tn-type-filter"]')?.textContent, '类型')
  assert.equal(trigger.getAttribute('aria-labelledby'), 'tn-type-filter-label tn-type-filter-value')
  assert.equal(document.querySelector('.tn-type-trigger-label')?.textContent, '全部类型 (4)')
  assert.equal(trigger.getAttribute('data-active'), 'false')
  assert.equal(document.querySelector('select'), null, 'type filter must not use a native select popup')
  const styleText = Array.from(document.querySelectorAll('style')).map((node) => node.textContent).join('\n')
  assert.ok(styleText.includes('.tn-type-menu{') && styleText.includes('background:var(--dsw-alias-bg-overlay)'))
  assert.ok(styleText.includes('.tn-type-option:hover,.tn-type-option.is-active{background:var(--dsw-alias-interactive-bg-hover)'))
  assert.equal(listHeadText().trim(), '共 4 篇')
  assert.ok(requestedUrls.some((url) => url.startsWith('/api/game-notes/notes?') && !url.includes('type=')), 'unfiltered request omits type')

  // The menu is our own token-styled listbox, not the native Windows popup.
  await openTypeMenu()
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
  assert.equal(trigger.getAttribute('aria-controls'), 'tn-type-listbox')
  assert.deepEqual(typeOptions().map((option) => option.label), [
    '全部类型 (4)', '设计理论 (2)', '技术笔记 (1)', '未分类 (1)',
  ])
  assert.equal(typeOptions().find((option) => option.selected)?.label, '全部类型 (4)')
  await waitFor(() => scrollCalls.some((call) => call.id === 'tn-type-option-0' && call.options?.block === 'nearest'))
  await act(async () => { trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await waitFor(() => !document.querySelector('.tn-type-menu'))
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  await openTypeMenu()
  await act(async () => { document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true })) })
  await waitFor(() => !document.querySelector('.tn-type-menu'))
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')

  // Filtering narrows the list without closing the currently open note.
  await chooseType('设计理论')
  await waitFor(() => JSON.stringify(listTitles()) === JSON.stringify(['苹果设计', '香蕉设计']) && listHeadText().includes('匹配 2 / 4 篇'))
  assert.equal(document.querySelector('.tn-editor-title').textContent, '无类型笔记')
  assert.equal(document.querySelector('.tn-type-trigger').getAttribute('data-active'), 'true')
  assert.equal(document.querySelector('.tn-type-trigger-label').textContent, '设计理论 (2)')
  assert.ok(requestedUrls.some((url) => url.includes(`type=${encodeURIComponent('设计理论')}`)), 'type filter is sent to the Host API')

  // A wikilink to a note outside the filtered page still resolves and opens.
  const designItem = Array.from(document.querySelectorAll('.tn-note-item')).find((item) => item.title === '苹果设计.md')
  assert.ok(designItem)
  await act(async () => { designItem.click() })
  await waitFor(() => document.querySelector('.tn-editor-title')?.textContent === '苹果设计')
  await waitFor(() => document.querySelector('.tn-rich-body .tn-wikilink[data-tn-wikilink="技术苹果.md"]'))
  const wikilink = document.querySelector('.tn-rich-body .tn-wikilink[data-tn-wikilink="技术苹果.md"]')
  assert.equal(wikilink.classList.contains('is-missing'), false)
  await act(async () => { wikilink.click() })
  await waitFor(() => document.querySelector('.tn-editor-title')?.textContent === '技术苹果'
    && document.querySelector('.tn-rich-body')?.textContent.includes('苹果味的技术笔记'))

  // Search and type filter combine with AND; counts describe the whole vault.
  await setQuery('苹果')
  await waitFor(() => JSON.stringify(listTitles()) === JSON.stringify(['苹果设计']) && listHeadText().includes('匹配 1 / 4 篇'))
  await chooseType('技术笔记')
  await waitFor(() => JSON.stringify(listTitles()) === JSON.stringify(['技术苹果']) && listHeadText().includes('匹配 1 / 4 篇'))
  await chooseType('未分类')
  await waitFor(() => JSON.stringify(listTitles()) === JSON.stringify(['无类型笔记']) && listHeadText().includes('匹配 1 / 4 篇'))
  assert.ok(requestedUrls.some((url) => /[?&]type=(?:&|$)/.test(url)), 'untyped filter sends an empty type parameter')

  // No matches explains the filter state and offers a one-click reset.
  await setQuery('不存在的词')
  await waitFor(() => document.querySelector('.tn-list-empty-title')?.textContent === '没有匹配的笔记')
  const clearButton = Array.from(document.querySelectorAll('.tn-list-empty .tn-btn')).find((button) => button.textContent === '清除搜索和筛选')
  assert.ok(clearButton, 'no-match state should offer clearing search and filters')
  await act(async () => { clearButton.click() })
  await waitFor(() => listTitles().length === 4 && listHeadText().trim() === '共 4 篇')
  assert.equal(document.querySelector('.tn-search input').value, '')
  assert.equal(document.querySelector('.tn-type-trigger-label').textContent, '全部类型 (4)')

  // Creating a note clears a named type filter so the new untyped note is visible.
  await chooseType('设计理论')
  await waitFor(() => listTitles().length === 2)
  await act(async () => { document.querySelector('.tn-new-btn').click() })
  await waitFor(() => document.querySelector('.tn-modal input.tn-input'))
  const titleInput = document.querySelector('.tn-modal input.tn-input')
  await act(async () => { nativeValue(titleInput, '新笔记') })
  const submitButton = document.querySelector('.tn-modal button[type="submit"]')
  await act(async () => { submitButton.click() })
  await waitFor(async () => {
    try { await engine.getNote('新笔记.md'); return true } catch { return false }
  }, 5000)
  await waitFor(() => listTitles().length === 5 && listHeadText().trim() === '共 5 篇' && document.querySelector('.tn-editor-title')?.textContent === '新笔记')
  const afterCreate = document.querySelector('.tn-type-trigger')
  assert.equal(document.querySelector('.tn-type-trigger-label').textContent, '全部类型 (5)')
  assert.equal(afterCreate.getAttribute('data-active'), 'false')

  await openTypeMenu()
  const finalOptions = typeOptions().map((option) => option.label)
  await act(async () => { afterCreate.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await waitFor(() => !document.querySelector('.tn-type-menu'))

  // Keyboard: ArrowDown opens on the selected option, moves the active
  // descendant, and Enter applies it while focus stays on the trigger.
  afterCreate.focus()
  await act(async () => { afterCreate.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
  await waitFor(() => document.querySelector('.tn-type-menu'))
  assert.equal(afterCreate.getAttribute('aria-activedescendant'), 'tn-type-option-0')
  await act(async () => { afterCreate.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
  assert.equal(afterCreate.getAttribute('aria-activedescendant'), 'tn-type-option-1')
  assert.equal(document.querySelector('.tn-type-option.is-active .tn-type-option-label')?.textContent, '设计理论 (2)')
  await waitFor(() => scrollCalls.some((call) => call.id === 'tn-type-option-1' && call.options?.block === 'nearest'))
  await act(async () => { afterCreate.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
  await waitFor(() => JSON.stringify(listTitles()) === JSON.stringify(['苹果设计', '香蕉设计']) && listHeadText().includes('匹配 2 / 5 篇'))
  assert.equal(document.querySelector('.tn-type-menu'), null)
  assert.equal(document.activeElement, afterCreate)
  assert.equal(document.querySelector('.tn-type-trigger-label').textContent, '设计理论 (2)')
  await chooseType('全部类型')
  await waitFor(() => listTitles().length === 5 && listHeadText().trim() === '共 5 篇')

  console.log('CLIENT_TYPE_FILTER_DOM_OK', JSON.stringify({
    options: finalOptions,
    notes: listTitles(),
    total: listHeadText().trim(),
  }))
} finally {
  await act(async () => { root.unmount() })
  await new Promise((resolve) => server.close(resolve))
  await engine.dispose()
  await fs.rm(vault, { recursive: true, force: true })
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
