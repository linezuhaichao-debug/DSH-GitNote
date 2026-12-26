import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// Real client.js + ReactDOM + jsdom against the real Host HTTP/NotesEngine.
// No browser download is involved; this covers DOM interactions and state.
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
globalThis.Element = window.Element
globalThis.Node = window.Node
globalThis.Event = window.Event
globalThis.KeyboardEvent = window.KeyboardEvent
try { Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true }) } catch { /* Node's navigator is read-only */ }
let copiedText = ''
Object.defineProperty(window.navigator, 'clipboard', {
  value: { writeText: async (text) => { copiedText = text } },
  configurable: true,
})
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

const { resolveConfig } = await import(pathToFileURL(path.join(project, 'src/config.js')).href)
const { NotesEngine } = await import(pathToFileURL(path.join(project, 'src/engine.js')).href)
const { createTolariaHttpHandler } = await import(pathToFileURL(path.join(project, 'src/http.js')).href)

const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-rich-dom-'))
await fs.mkdir(path.join(vault, 'attachments'), { recursive: true })
await fs.writeFile(path.join(vault, 'attachments', '图 片.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
const engine = new NotesEngine(resolveConfig({
  vaultPath: vault, autoSync: false, watchVault: false, syncOnStart: false,
}))
const noteContent = [
  '---',
  'type: 测试',
  'related_to:',
  '  - "[[目标笔记]]"',
  '_organized: true',
  '---',
  '',
  '# 测试笔记',
  '',
  '## 二级标题',
  '',
  '正文 **加粗** 和 [[目标笔记#另一个小节|跳转目标]]。',
  '',
  '![图](attachments/图%20片.png)',
  '',
  '> [!TIP] 小提示',
  '> 引用正文。',
  '',
  '- [ ] 任务一',
  '- [x] 任务二',
  '',
  '> [!TODO]',
  '> - [ ] 引用里的任务',
  '',
  '```js',
  'const answer = 42',
  '```',
  '',
  '| A | B |',
  '| - | - |',
  '| 1 | 2 |',
  '',
].join('\n')
await engine.createNote({ path: '测试笔记.md', content: noteContent })
await engine.createNote({ path: '目标笔记.md', content: '# 目标笔记\n\n另一个页面。\n\n## 另一个小节\n\n目标小节内容。\n' })
const server = http.createServer((req, res) => void createTolariaHttpHandler(engine, {
  inspectSetup: async () => ({ state: 'ready', configuredPath: vault, vaultPath: vault }),
})(req, res, { principal: { kind: 'owner' } }))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url
  return realFetch(url.startsWith('/') ? base + url : url, init)
}

const container = document.getElementById('root')
const root = createRoot(container)
window.localStorage.setItem('dsh.tolaria-notes.last', '测试笔记.md')
try {
  await act(async () => { root.render(h(Main, {})) })
  await waitFor(() => document.querySelector('.tn-rich-body'))
  assert.equal(document.querySelector('.tn-editor-title').textContent, '测试笔记')
  assert.ok(document.querySelector('.tn-props'), 'frontmatter should become a properties card')
  assert.match(document.querySelector('.tn-props').textContent, /属性/)
  assert.match(document.querySelector('.tn-props').textContent, /type/)
  assert.equal(document.querySelector('.tn-rich-body h2').textContent, '二级标题')
  assert.match(document.querySelector('.tn-callout').textContent, /小提示/)
  assert.match(document.querySelector('.tn-callout').textContent, /引用正文/)
  const img = document.querySelector('img.tn-rich-img')
  assert.ok(img)
  assert.equal(img.getAttribute('src'), `/api/game-notes/attachment?path=${encodeURIComponent('attachments/图 片.png')}`)
  let checkboxes = document.querySelectorAll('input.tn-task-checkbox')
  assert.equal(checkboxes.length, 3)
  assert.equal(checkboxes[0].checked, false)
  assert.equal(checkboxes[1].checked, true)
  assert.equal(checkboxes[2].checked, false)
  assert.equal(checkboxes[0].getAttribute('aria-label'), '任务一')
  assert.equal(checkboxes[2].getAttribute('aria-label'), '引用里的任务')

  // A wikilink opens the matching note.
  const link = document.querySelector('.tn-rich-body [data-tn-wikilink]')
  assert.ok(link)
  await act(async () => { link.click() })
  await waitFor(() => document.querySelector('.tn-editor-title')?.textContent === '目标笔记')
  await waitFor(() => document.querySelector('.tn-rich-body')?.textContent.includes('另一个页面'))
  await waitFor(() => document.querySelector('.tn-heading-target')?.textContent === '另一个小节')

  // Back to the first note through the list.
  const firstItem = Array.from(document.querySelectorAll('.tn-note-item')).find((b) => b.title === '测试笔记.md')
  assert.ok(firstItem)
  await act(async () => { firstItem.click() })
  await waitFor(() => document.querySelector('.tn-editor-title')?.textContent === '测试笔记')

  // Toggling a task checkbox edits only its Markdown marker and auto-saves.
  checkboxes = document.querySelectorAll('input.tn-task-checkbox')
  const firstTaskLine = checkboxes[0].getAttribute('data-tn-task-line')
  await act(async () => { checkboxes[0].click() })
  await waitFor(async () => (await engine.getNote('测试笔记.md')).content.includes('- [x] 任务一'), 5000)
  await waitFor(() => document.querySelector('input.tn-task-checkbox')?.checked === true)
  await waitFor(() => document.activeElement?.matches?.('input.tn-task-checkbox')
    && document.activeElement.getAttribute('data-tn-task-line') === firstTaskLine)
  assert.match((await engine.getNote('测试笔记.md')).content, /- \[x\] 任务二/)
  await act(async () => { document.querySelectorAll('input.tn-task-checkbox')[2].click() })
  await waitFor(async () => (await engine.getNote('测试笔记.md')).content.includes('> - [x] 引用里的任务'), 5000)
  assert.match((await engine.getNote('测试笔记.md')).content, /> - \[x\] 引用里的任务/)

  // Copy code uses the clipboard API for the actual fenced source.
  assert.equal(document.querySelector('.tn-copy-code').getAttribute('aria-label'), '复制 js 代码')
  await act(async () => { document.querySelector('.tn-copy-code').click() })
  await waitFor(() => copiedText === 'const answer = 42\n')
  await waitFor(() => document.querySelector('.tn-copy-code').textContent === '已复制')

  // Images are keyboard-reachable buttons; click/Enter open a lightbox,
  // Escape closes it, and focus returns to the triggering image.
  const lightboxImage = document.querySelector('img.tn-rich-img')
  assert.equal(lightboxImage.getAttribute('role'), 'button')
  assert.equal(lightboxImage.getAttribute('tabindex'), '0')
  assert.equal(lightboxImage.getAttribute('aria-label'), '放大查看图片：图')
  await act(async () => { lightboxImage.click() })
  await waitFor(() => document.querySelector('.tn-lightbox'))
  assert.ok(document.querySelector('.tn-lightbox-img').getAttribute('src').includes('/api/game-notes/attachment?path='))
  await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await waitFor(() => !document.querySelector('.tn-lightbox'))
  await waitFor(() => document.activeElement === lightboxImage)
  await act(async () => {
    lightboxImage.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })
  await waitFor(() => document.querySelector('.tn-lightbox'))
  await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await waitFor(() => !document.querySelector('.tn-lightbox'))

  // Reading <-> source switch preserves the edited buffer and the preference.
  const modeButton = (label) => Array.from(document.querySelectorAll('.tn-mode-btn')).find((b) => b.textContent.trim() === label)
  await act(async () => { modeButton('源码').click() })
  await waitFor(() => document.querySelector('textarea.tn-textarea'))
  assert.match(document.querySelector('textarea.tn-textarea').value, /- \[x\] 任务一/)
  assert.equal(window.localStorage.getItem('dsh.tolaria-notes.viewMode'), 'source')
  await act(async () => { modeButton('阅读').click() })
  await waitFor(() => document.querySelector('.tn-rich-body'))
  assert.equal(document.querySelector('input.tn-task-checkbox').checked, true)
  assert.equal(window.localStorage.getItem('dsh.tolaria-notes.viewMode'), 'rich')

  // The source textarea's caret/selection survives a round trip through reading.
  await act(async () => { modeButton('源码').click() })
  await waitFor(() => document.querySelector('textarea.tn-textarea'))
  const sourceArea = document.querySelector('textarea.tn-textarea')
  sourceArea.focus()
  sourceArea.setSelectionRange(2, 5)
  await act(async () => { modeButton('阅读').click() })
  await waitFor(() => document.querySelector('.tn-rich-body'))
  await act(async () => { modeButton('源码').click() })
  await waitFor(() => document.querySelector('textarea.tn-textarea'))
  const restoredArea = document.querySelector('textarea.tn-textarea')
  assert.equal(restoredArea.selectionStart, 2)
  assert.equal(restoredArea.selectionEnd, 5)
  assert.equal(document.activeElement, restoredArea)
  await act(async () => { modeButton('阅读').click() })
  await waitFor(() => document.querySelector('.tn-rich-body'))

  console.log('CLIENT_RICH_DOM_OK', JSON.stringify({
    title: document.querySelector('.tn-editor-title').textContent,
    properties: document.querySelectorAll('.tn-prop-key').length,
    images: document.querySelectorAll('img.tn-rich-img').length,
    finalMode: window.localStorage.getItem('dsh.tolaria-notes.viewMode'),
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
