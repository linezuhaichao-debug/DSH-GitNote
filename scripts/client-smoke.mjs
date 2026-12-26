import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const project = path.resolve(process.argv[2] || 'dsh-tolaria-notes')
const runtimeDir = process.env.TOLARIA_UI_TEST_RUNTIME
  ? path.resolve(process.env.TOLARIA_UI_TEST_RUNTIME)
  : path.resolve(project, '..', '.client-test-runtime')
const runtimeFile = path.join(runtimeDir, 'package.json')
const runtimeRequire = createRequire(runtimeFile)
const React = runtimeRequire('react')
const TestRenderer = runtimeRequire('react-test-renderer')
const { act, create } = TestRenderer
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let loadedModule
const storage = new Map()
globalThis.window = {
  __ModuleLoader__: { load(definition) { loadedModule = definition } },
  addEventListener() {},
  removeEventListener() {},
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null },
    setItem(key, value) { storage.set(key, String(value)) },
    removeItem(key) { storage.delete(key) },
  },
}
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
}

await import(pathToFileURL(path.join(project, 'client.js')).href + `?t=${Date.now()}`)
assert.ok(loadedModule, 'client.js should register its module loader factory')
assert.equal(loadedModule.id, '@local/dsh-tolaria-notes')

let dicts
const registered = new Map()
const registrationOptions = new Map()
const layoutCalls = []
const locale = {
  register(ns, dictionaries) { dicts = dictionaries; return () => {} },
  subscribe() { return () => {} },
  bind() {
    return (key, params = {}) => {
      let template = dicts?.zh?.[key] ?? key
      return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
    }
  },
}
const ctx = {
  locale,
  layout: { selectPanel(id) { layoutCalls.push(id) } },
  slots: {
    inject(name, callback) { callback(); return () => {} },
    register(options, Component) {
      const key = options.name + ':' + (options.key || options.id || '')
      registered.set(key, Component)
      registrationOptions.set(key, options)
      return () => {}
    },
  },
}
const plugin = loadedModule.factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})
assert.deepEqual(plugin.inject, ['slots', 'layout', 'locale'])
plugin.apply(ctx)
assert.ok(registered.has('main:tolaria-notes'))
assert.ok(registered.has('sidebar.panellist:tolaria-notes'))
assert.equal(registered.has('sidebar.footer.action:tolaria-notes-open'), false)
const MainComponent = registered.get('main:tolaria-notes')
const PanelEntryIcon = registered.get('sidebar.panellist:tolaria-notes')

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-ui-'))
const repo = path.join(root, 'vault')
const remote = path.join(root, 'remote.git')
await fs.mkdir(repo)
await fs.mkdir(remote)
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {
  encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LANG: 'C', LC_ALL: 'C' },
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim()
git(remote, 'init', '--bare', '--initial-branch=main')
git(repo, 'init', '--initial-branch=main')
git(repo, 'config', 'user.name', 'Tolaria UI Test')
git(repo, 'config', 'user.email', 'tolaria-ui-test@example.invalid')
await fs.writeFile(path.join(repo, 'README.md'), '# seed\n', 'utf8')
git(repo, 'add', '.')
git(repo, 'commit', '-m', 'seed')
git(repo, 'remote', 'add', 'origin', remote.replace(/\\/g, '/'))
git(repo, 'push', '-u', 'origin', 'main')

const { resolveConfig } = await import(pathToFileURL(path.join(project, 'src/config.js')).href)
const { NotesEngine } = await import(pathToFileURL(path.join(project, 'src/engine.js')).href)
const { createTolariaHttpHandler } = await import(pathToFileURL(path.join(project, 'src/http.js')).href)
const engine = new NotesEngine(resolveConfig({
  vaultPath: repo, autoSync: true, syncDebounceMs: 70, pullIntervalMs: 60000,
  syncOnStart: false, watchVault: false, gitTimeoutMs: 30000,
}))
engine.start()
const initial = await engine.createNote({ content: '# 界面测试\n\n原始正文\n' })
await waitEngine('synced', 8000)
const server = http.createServer((req, res) => void createTolariaHttpHandler(engine)(req, res, { principal: { kind: 'owner' } }))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`
const realFetch = globalThis.fetch
let noteGate = null
let failUpdate = false
let updateResponseGate = null
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : ''
  if (noteGate && url.startsWith('/api/game-notes/note?')) {
    const gate = noteGate
    noteGate = null
    await gate
  }
  if (failUpdate && url === '/api/game-notes/update' && init?.method === 'POST') {
    throw new TypeError('simulated offline')
  }
  const response = await realFetch(url.startsWith('/') ? base + url : input, init)
  if (updateResponseGate && url === '/api/game-notes/update' && init?.method === 'POST') {
    const gate = updateResponseGate
    updateResponseGate = null
    await gate
  }
  return response
}

let renderer
try {
  await act(async () => { renderer = create(h(MainComponent, {})) })
  await sleep(600)
  let text = collectText(renderer.toJSON())
  assert.match(text, /游戏笔记/)
  assert.match(text, /界面测试/)
  // New installations open in the Tolaria-style reading view by default.
  assert.match(text, /阅读模式 · 任务可勾选/)
  assert.equal(renderer.root.findAllByType('textarea').length, 0)
  let richBody = renderer.root.findByProps({ className: 'tn-rich-body' })
  assert.match(richBody.props.dangerouslySetInnerHTML.__html, /<p>原始正文<\/p>/)
  assert.doesNotMatch(richBody.props.dangerouslySetInnerHTML.__html, /<h1>/)

  const modeButton = (label) => renderer.root.findAllByType('button').find((b) => b.props['aria-pressed'] !== undefined && buttonText(b) === label)
  await act(async () => { modeButton('源码').props.onClick() })
  assert.equal(storage.get('dsh.tolaria-notes.viewMode'), 'source')
  let textarea = renderer.root.findByType('textarea')
  assert.equal(textarea.props.value, '# 界面测试\n\n原始正文\n')

  // Ctrl+\ is Tolaria's raw-mode shortcut: it toggles reading and source.
  const pressRawShortcut = async () => {
    const rootDiv = renderer.root.findAll((node) => node.props?.className === 'tn-root' && typeof node.props.onKeyDown === 'function')[0]
    await act(async () => {
      rootDiv.props.onKeyDown({ ctrlKey: true, metaKey: false, altKey: false, key: '\\', code: 'Backslash', preventDefault() {} })
    })
  }
  await pressRawShortcut()
  assert.equal(renderer.root.findAllByType('textarea').length, 0)
  assert.ok(renderer.root.findByProps({ className: 'tn-rich-body' }))
  await pressRawShortcut()
  textarea = renderer.root.findByType('textarea')
  assert.equal(textarea.props.value, '# 界面测试\n\n原始正文\n')

  const newText = '# 界面测试（已修改）\n\n自动保存后的新正文\n'
  await act(async () => { textarea.props.onChange({ target: { value: newText } }) })
  await waitFor(async () => (await engine.getNote(initial.path)).content === newText, 5000)
  await act(async () => { await sleep(150) })
  assert.match(collectText(renderer.toJSON()), /已保存/)

  await waitEngine('synced', 8000)
  let remoteHead = (git(remote, 'log', '-1', '--pretty=%s', 'main'))
  assert.match(remoteHead, /Update 界面测试/)

  const syncButton = renderer.root.findAllByType('button').find((b) => buttonText(b).includes('立即同步'))
  assert.ok(syncButton, 'manual sync button should exist')
  await act(async () => { syncButton.props.onClick() })
  await act(async () => { await sleep(500) })
  await waitEngine('synced', 8000)

  // The "new note" dialog is a normal form. Fill the title and submit.
  const buttonsBefore = renderer.root.findAllByType('button')
  const newButton = buttonsBefore.find((b) => buttonText(b) === '新建笔记')
  assert.ok(newButton, 'new note button should exist')
  await act(async () => { newButton.props.onClick() })
  assert.equal(renderer.root.findByProps({ className: 'tn-shell' }).props.inert, true)
  const titleInput = renderer.root.findAllByType('input').find((i) => i.props.placeholder === '例如：游戏设计要点')
  assert.ok(titleInput, 'new note dialog input should be rendered')
  await act(async () => { titleInput.props.onChange({ target: { value: '界面新建的笔记' } }) })
  const form = renderer.root.findAllByType('form')[0]
  await act(async () => { form.props.onSubmit({ preventDefault() {} }) })
  await waitFor(async () => (await engine.listNotes({ query: '界面新建的笔记' })).matched === 1, 5000)
  await act(async () => { await sleep(500) })
  textarea = renderer.root.findByType('textarea')
  assert.equal(textarea.props.value, '# 界面新建的笔记\n\n')

  // Delete through the confirmation dialog.
  const deleteIcon = renderer.root.findAllByType('button').find((b) => b.props['aria-label'] === '删除笔记')
  assert.ok(deleteIcon, 'delete icon should exist')
  await act(async () => { deleteIcon.props.onClick() })
  await act(async () => { await sleep(250) })
  assert.equal(renderer.root.findByProps({ className: 'tn-shell' }).props.inert, true)
  const confirmDelete = renderer.root.findAllByType('button').find((b) => buttonText(b) === '删除')
  assert.ok(confirmDelete, 'delete confirmation should be rendered')
  await act(async () => { confirmDelete.props.onClick() })
  await waitFor(async () => (await engine.listNotes({ query: '界面新建的笔记' })).matched === 0, 5000)
  await act(async () => { await sleep(400) })
  assert.equal((await engine.listNotes()).total, 2) // README.md from the test repository + the edited note

  // Switching notes locks editing while the target GET is in flight. A
  // keystroke arriving in that window must not be recorded or overwrite the
  // response for the target note.
  const noteButton = (p) => renderer.root.findAllByType('button').find((b) => b.props.title === p)
  await act(async () => { noteButton(initial.path).props.onClick() })
  await act(async () => { await sleep(300) })
  assert.equal(renderer.root.findByType('textarea').props.value, newText)
  let releaseGate
  noteGate = new Promise((resolve) => { releaseGate = resolve })
  await act(async () => { noteButton('README.md').props.onClick(); await sleep(60) })
  const lockedTextarea = renderer.root.findByType('textarea')
  assert.equal(lockedTextarea.props.readOnly, true)
  await act(async () => { lockedTextarea.props.onChange({ target: { value: '# 不应写入\n\n竞态输入' } }) })
  releaseGate()
  await act(async () => { await sleep(350) })
  assert.equal(renderer.root.findByType('textarea').props.value, '# seed\n')

  // Back awaits the save before asking the shell to switch panels.
  await act(async () => { noteButton(initial.path).props.onClick() })
  await act(async () => { await sleep(300) })
  const backText = '# 界面测试（返回前保存）\n\n保存后返回\n'
  await act(async () => { renderer.root.findByType('textarea').props.onChange({ target: { value: backText } }) })
  const backButton = renderer.root.findAllByType('button').find((b) => b.props['aria-label'] === '返回对话')
  assert.ok(backButton, 'back button should exist')
  await act(async () => { backButton.props.onClick(); await sleep(80) })
  await waitFor(() => layoutCalls.length > 0, 5000)
  assert.equal(layoutCalls.at(-1), null)
  assert.equal((await engine.getNote(initial.path)).content, backText)
  layoutCalls.length = 0

  // If a save cannot reach the host and the panel unmounts, the draft is kept
  // in localStorage. Reopening the panel restores it and saves it later.
  failUpdate = true
  const offlineText = '# 离线草稿恢复\n\n尚未写入磁盘\n'
  await act(async () => { renderer.root.findByType('textarea').props.onChange({ target: { value: offlineText } }) })
  await act(async () => { renderer.unmount() })
  renderer = null
  await sleep(120)
  assert.ok(storage.has('dsh.tolaria-notes.draft'), 'draft backup should survive a failed cleanup save')
  failUpdate = false
  await act(async () => { renderer = create(h(MainComponent, {})) })
  await waitFor(() => {
    const areas = renderer.root.findAllByType('textarea')
    return areas.length > 0 && areas[0].props.value === offlineText
  }, 5000)
  assert.equal(renderer.root.findByType('textarea').props.value, offlineText)
  await waitFor(async () => (await engine.getNote(initial.path)).content === offlineText, 6000)
  await act(async () => { await sleep(150) })
  assert.equal(storage.has('dsh.tolaria-notes.draft'), false)
  await waitEngine('synced', 8000)
  remoteHead = git(remote, 'log', '-1', '--pretty=%s', 'main')

  // A save A is in flight while the user types draft B. When A's response
  // arrives, the backup (content B) must be rebased to A's new revision.
  // Then force an unmount with a failed save: reopening must auto-save B
  // without a false revision conflict.
  const interleavedA = '# 交错保存 A\n\nA 已经写入服务器\n'
  const interleavedB = '# 交错保存 B\n\nB 是仍在内存里的草稿\n'
  let releaseUpdateResponse
  updateResponseGate = new Promise((resolve) => { releaseUpdateResponse = resolve })
  await act(async () => { renderer.root.findByType('textarea').props.onChange({ target: { value: interleavedA } }) })
  await act(async () => { await sleep(900) })
  assert.equal((await engine.getNote(initial.path)).content, interleavedA)
  await act(async () => { renderer.root.findByType('textarea').props.onChange({ target: { value: interleavedB } }) })
  releaseUpdateResponse()
  await act(async () => { await sleep(80) })
  failUpdate = true
  await act(async () => { renderer.unmount() })
  renderer = null
  await sleep(120)
  assert.ok(storage.has('dsh.tolaria-notes.draft'))
  failUpdate = false
  await act(async () => { renderer = create(h(MainComponent, {})) })
  await waitFor(() => {
    const areas = renderer.root.findAllByType('textarea')
    return areas.length > 0 && areas[0].props.value === interleavedB
  }, 5000)
  await waitFor(async () => (await engine.getNote(initial.path)).content === interleavedB, 8000)
  await act(async () => { await sleep(200) })
  await waitEngine('synced', 8000)
  assert.equal(storage.has('dsh.tolaria-notes.draft'), false)

  // A first-class global panel row above Plugins: the sidebar shell owns the
  // interactive button/label, and our icon-only contribution uses the same id
  // as the main-panel key so the shell opens the registered notes workspace.
  const panelOptions = registrationOptions.get('sidebar.panellist:tolaria-notes')
  assert.equal(panelOptions.id, 'tolaria-notes')
  assert.equal(panelOptions.order, -10)
  assert.equal(panelOptions.label(), '游戏笔记')
  assert.ok(registrationOptions.has('main:tolaria-notes'))
  let iconRenderer
  await act(async () => { iconRenderer = create(h(PanelEntryIcon, { size: 20, active: false })) })
  const iconSvg = iconRenderer.root.findByType('svg')
  assert.equal(iconSvg.props.width, 20)
  assert.equal(iconSvg.props.height, 20)
  assert.equal(iconRenderer.root.findAllByType('button').length, 0, 'the sidebar owns the row button')
  await act(async () => { iconRenderer.unmount() })
  assert.deepEqual(layoutCalls, [])

  console.log('CLIENT_SMOKE_OK', JSON.stringify({
    title: initial.title,
    updatedPath: initial.path,
    registeredSlots: [...registered.keys()],
    finalNotes: (await engine.listNotes()).total,
    remoteHead,
  }))
} finally {
  if (renderer) await act(async () => { renderer.unmount() })
  await engine.dispose()
  await new Promise((resolve) => server.close(resolve))
  await fs.rm(root, { recursive: true, force: true })
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }

async function waitFor(fn, timeout = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await fn()) return
    await sleep(50)
  }
  throw new Error('waitFor timed out')
}

async function waitEngine(expected, timeout) {
  await waitFor(() => engine.status().state === expected && engine.status().pendingFiles === 0, timeout).catch((error) => {
    throw new Error(`${error.message}: ${JSON.stringify(engine.status())}`)
  })
}

function collectText(node) {
  if (node == null) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(collectText).join(' ')
  return collectText(node.children)
}

function buttonText(instance) {
  return instance.children.map((child) => typeof child === 'string' ? child : collectText(child)).join('').replace(/\s+/g, '')
}
