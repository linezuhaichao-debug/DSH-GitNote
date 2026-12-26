import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// Real client.js + ReactDOM + jsdom against the real Host HTTP handler and
// NotesEngine. The only fakes are the operating-system folder picker and the
// remote clone network boundary; config persistence swaps to a new engine,
// mirroring DSH restarting the plugin after configEditor.edit succeeds.
const project = path.resolve(process.argv[2] || '.')
const runtimeDir = process.env.GITNOTE_UI_TEST_RUNTIME
  ? path.resolve(process.env.GITNOTE_UI_TEST_RUNTIME)
  : path.resolve(project, '..', '.client-test-runtime')
const runtimeRequire = createRequire(path.join(runtimeDir, 'package.json'))
const { JSDOM } = runtimeRequire('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:9916/', pretendToBeVisual: true,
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

let loadedModule
window.__ModuleLoader__ = { load(definition) { loadedModule = definition } }
await import(pathToFileURL(path.join(project, 'client.js')).href + `?t=${Date.now()}`)
assert.ok(loadedModule)

// Desktop exposes a window-owned preload bridge; ordinary Web has none and
// uses ctx.uiWorkspace.pickDirectory(). Track both so the test proves which
// surface was used.
let bridgePickImpl = async () => null
let bridgeCalls = 0
const nativeBridge = { pick() { bridgeCalls++; return bridgePickImpl() } }
globalThis.__DSH_DIRECTORY_PICKER__ = nativeBridge
let workspacePickImpl = async () => null
let workspacePickerCalls = 0
let dicts
const registered = new Map()
const selectedPanels = []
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
  layout: { selectPanel(id) { selectedPanels.push(id) } },
  slots: {
    inject(name, callback) { callback(); return () => {} },
    register(options, Component) { registered.set(options.name + ':' + (options.key || options.id || ''), Component); return () => {} },
  },
  get(name) {
    if (name === 'uiWorkspace') return { pickDirectory() { workspacePickerCalls++; return workspacePickImpl() } }
    return undefined
  },
}
const plugin = loadedModule.factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require ' + name)
})
plugin.apply(ctx)
const Main = registered.get('main:gitnote-notes')
assert.ok(Main)

const { resolveConfig } = await import(pathToFileURL(path.join(project, 'src/config.js')).href)
const { NotesEngine } = await import(pathToFileURL(path.join(project, 'src/engine.js')).href)
const { createGitNoteHttpHandler } = await import(pathToFileURL(path.join(project, 'src/http.js')).href)
const { cloneGitRepository, inspectVaultSetup } = await import(pathToFileURL(path.join(project, 'src/setup.js')).href)

const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-setup-dom-'))
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {
  encoding: 'utf8',
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LANG: 'C', LC_ALL: 'C' },
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim()
async function makeRepo(name, noteName, title, body) {
  const repo = path.join(rootDir, name)
  await fs.mkdir(repo, { recursive: true })
  git(repo, 'init', '--initial-branch=main')
  git(repo, 'config', 'user.name', 'GitNote Setup UI Test')
  git(repo, 'config', 'user.email', 'gitnote-setup-ui@example.invalid')
  await fs.writeFile(path.join(repo, noteName), `# ${title}\n\n${body}\n`, 'utf8')
  git(repo, 'add', '.')
  git(repo, 'commit', '-m', 'seed notes')
  return repo
}

const localRepo = await makeRepo('local-vault', '接入测试.md', '接入测试', '来自所选本地仓库。')
const seedRepo = await makeRepo('github-seed', '克隆笔记.md', '来自 GitHub', '克隆后的正文。')
const plainDir = path.join(rootDir, 'plain-folder')
const chosenParent = path.join(rootDir, 'chosen-clone-parent')
const manualParent = path.join(rootDir, 'manually-entered-parent')
const missingPath = path.join(rootDir, 'legacy-vault-that-is-missing')
await fs.mkdir(plainDir)
await fs.mkdir(chosenParent)
await fs.mkdir(manualParent)

const engines = []
let activeEngine
const saved = []
function makeEngine(raw) {
  const engine = new NotesEngine(resolveConfig({
    autoSync: false, watchVault: false, syncOnStart: false, ...raw,
  }))
  engine.start()
  engines.push(engine)
  return engine
}
async function persistVaultPath(vaultPath) {
  saved.push(vaultPath)
  const next = makeEngine({ vaultPath })
  const previous = activeEngine
  activeEngine = next
  await previous.dispose()
}

const cloneCalls = []
let cloneImpl = async (options) => {
  cloneCalls.push(options)
  const result = await cloneGitRepository({
    source: seedRepo, repoName: 'notes', parentDir: options.parentDir,
    gitBinary: options.gitBinary, timeoutMs: 30000,
  })
  return { ...result, webUrl: 'https://github.com/demo/notes' }
}

const server = http.createServer((req, res) => {
  const handler = createGitNoteHttpHandler(activeEngine, {
    saveVaultPath: persistVaultPath,
    inspectSetup: () => inspectVaultSetup(activeEngine.config, { homeDir: rootDir }),
    cloneGitHub: (options) => cloneImpl(options),
  })
  void handler(req, res, { principal: { kind: 'owner' } })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`
const realFetch = globalThis.fetch
const realSetTimeout = globalThis.setTimeout
const requestedUrls = []
let dropNextLocalResponse = false
let failNextLocalRequest = false
let simulateAcceptedClone = false
const simulatedClonePosts = []
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url
  requestedUrls.push(url)
  if (simulateAcceptedClone && url === '/api/game-notes/setup/clone' && init?.method === 'POST') {
    // The POST reached the new Host but this simulated harness never flips
    // GET /setup to ready until the test explicitly does so before re-check.
    simulateAcceptedClone = false
    simulatedClonePosts.push(JSON.parse(init.body))
    return Promise.resolve(new Response(JSON.stringify({
      ok: true, vaultPath: path.join(manualParent, 'slow-clone'), repository: 'https://github.com/demo/slow-clone',
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
  }
  if (failNextLocalRequest && url === '/api/game-notes/setup/local' && init?.method === 'POST') {
    failNextLocalRequest = false
    return Promise.reject(new TypeError('simulated network failure before the request reached the Host'))
  }
  return realFetch(url.startsWith('/') ? base + url : url, init).then((response) => {
    if (dropNextLocalResponse && url === '/api/game-notes/setup/local' && init?.method === 'POST') {
      dropNextLocalResponse = false
      // The Host has persisted and restarted, but the browser never receives
      // the response. The UI must discover readiness from GET /setup.
      throw new TypeError('simulated dropped response')
    }
    return response
  })
}

function nativeValue(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(el, value)
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
function text(selector, scope = document) {
  return scope.querySelector(selector)?.textContent || ''
}
function buttonByText(label, scope = document) {
  return Array.from(scope.querySelectorAll('button')).find((button) => button.textContent.trim() === label)
}

const container = document.getElementById('root')
let root = null
async function mount(engine) {
  activeEngine = engine
  root = createRoot(container)
  await act(async () => { root.render(h(Main, {})) })
}
async function unmount() {
  if (!root) return
  const current = root
  root = null
  await act(async () => { current.unmount() })
  container.innerHTML = ''
}

let ok = false
try {
  // 1. A legacy hard-coded folder that no longer exists opens onboarding with
  // an explanation instead of the old dead-end error screen.
  await mount(makeEngine({ vaultPath: missingPath }))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  assert.equal(text('.tn-setup-title'), '先连接一个笔记仓库')
  assert.match(text('.tn-setup-intro'), /Git 仓库目录/)
  assert.match(text('.tn-setup-intro'), /GitHub 仓库链接/)
  assert.match(text('.tn-setup-notice'), new RegExp(missingPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.match(text('.tn-setup-notice'), /不存在/)
  const cards = Array.from(document.querySelectorAll('.tn-setup-card'))
  assert.equal(cards.length, 2)
  assert.equal(text('.tn-setup-card-title', cards[0]), '选择本地 Git 仓库')
  assert.equal(text('.tn-setup-card-title', cards[1]), '从 GitHub 克隆')
  assert.ok(buttonByText('选择文件夹…', cards[0]))
  assert.ok(buttonByText('克隆并连接', cards[1]))
  assert.equal(document.querySelector('.tn-new-btn'), null, 'the dead-end workspace must not render before setup')
  assert.equal(document.querySelector('.tn-banner.is-error'), null)
  const warning = document.querySelector('.tn-setup-warning')
  assert.ok(warning, 'automatic-sync disclosure must be prominent, not muted footer copy')
  assert.equal(warning.getAttribute('role'), 'note')
  assert.match(text('.tn-setup-warning-title'), /自动同步/)
  assert.match(text('.tn-setup-warning'), /自动提交并推送/)
  assert.match(text('.tn-setup-warning'), /尚未提交或未跟踪/)
  assert.equal(document.querySelector('.tn-setup-foot'), null)
  const styles = Array.from(document.querySelectorAll('style')).map((node) => node.textContent).join('\n')
  assert.ok(styles.includes('.tn-setup-grid{display:grid') && styles.includes('var(--dsw-alias-bg-layer-1)'))
  assert.ok(styles.includes('.tn-setup-warning{') && styles.includes('var(--dsw-alias-state-warn-primary)'))
  await unmount()

  // 2. Fresh install: choosing a plain folder is rejected with feedback; then
  // choosing a real Git repository persists it and opens the notes workspace.
  await mount(makeEngine({}))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  assert.equal(document.querySelector('.tn-setup-notice'), null)
  let firstCard = document.querySelectorAll('.tn-setup-card')[0]
  let secondCard = document.querySelectorAll('.tn-setup-card')[1]
  let defaultParentInput = secondCard.querySelector('#tn-setup-clone-parent')
  assert.equal(defaultParentInput.value, '')
  assert.equal(defaultParentInput.placeholder, path.join(rootDir, 'DSH-GitNote'))
  assert.match(text('.tn-setup-hint', secondCard), new RegExp(path.join(rootDir, 'DSH-GitNote').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))

  // The Desktop preload bridge is preferred over uiWorkspace.
  const bridgeQueue = [plainDir]
  bridgePickImpl = async () => bridgeQueue.shift() ?? null
  await act(async () => { document.querySelector('.tn-setup-primary').click() })
  await waitFor(() => text('.tn-setup-card .tn-setup-error').includes('不是 Git 仓库'))
  assert.equal(bridgeCalls, 1)
  assert.equal(workspacePickerCalls, 0)
  assert.deepEqual(saved, [])
  assert.equal(buttonByText('选择文件夹…', firstCard).disabled, false)
  assert.equal(document.querySelector('.tn-new-btn'), null)

  // A rejecting Desktop picker is reported with friendly localized guidance
  // (never the raw RPC error) and focuses the manual fallback.
  bridgePickImpl = async () => { throw new Error('directory-picker/unavailable: raw transport detail') }
  await act(async () => { buttonByText('选择文件夹…', firstCard).click() })
  await waitFor(() => text('.tn-setup-error', firstCard).includes('当前界面无法打开系统文件夹选择器'))
  assert.doesNotMatch(text('.tn-setup-error', firstCard), /directory-picker|raw transport/)
  assert.equal(document.activeElement, firstCard.querySelector('#tn-setup-local-path'))
  assert.equal(bridgeCalls, 2)
  assert.equal(workspacePickerCalls, 0)
  assert.deepEqual(saved, [])

  // Ordinary Web has no preload bridge and falls back to the workspace picker.
  delete globalThis.__DSH_DIRECTORY_PICKER__
  workspacePickImpl = async () => localRepo
  await act(async () => { buttonByText('选择文件夹…', document.querySelectorAll('.tn-setup-card')[0]).click() })
  await waitFor(() => document.querySelector('.tn-new-btn') && text('.tn-note-title') === '接入测试')
  await waitFor(() => text('.tn-rich-body').includes('来自所选本地仓库。'))
  assert.equal(bridgeCalls, 2, 'missing bridge cannot be called')
  assert.equal(workspacePickerCalls, 1)
  globalThis.__DSH_DIRECTORY_PICKER__ = nativeBridge
  assert.deepEqual(saved, [path.resolve(localRepo)])
  assert.equal(activeEngine.config.vaultPath, path.resolve(localRepo))
  assert.equal(document.querySelector('.tn-setup-title'), null)
  assert.match(text('.tn-subtitle'), /local-vault/)
  assert.match(await fs.readFile(path.join(localRepo, '接入测试.md'), 'utf8'), /来自所选本地仓库。/)
  await unmount()

  // 3. Clone flow: change the parent folder, reject a non-GitHub URL, show a
  // busy state while cloning, then persist and open the cloned notes.
  await mount(makeEngine({}))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  secondCard = document.querySelectorAll('.tn-setup-card')[1]
  const bridgeBeforeParent = bridgeCalls
  bridgePickImpl = async () => chosenParent
  await act(async () => { buttonByText('更改位置…', secondCard).click() })
  const parentInput = secondCard.querySelector('#tn-setup-clone-parent')
  await waitFor(() => parentInput.value === chosenParent && buttonByText('更改位置…', secondCard).disabled === false)
  assert.match(text('.tn-setup-hint', secondCard), new RegExp(chosenParent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.equal(bridgeCalls, bridgeBeforeParent + 1)

  // Clone-location picker failure gives clone-specific guidance, then the
  // editable parent field works without any picker at all.
  bridgePickImpl = async () => { throw new Error('directory-picker/unavailable') }
  await act(async () => { buttonByText('更改位置…', secondCard).click() })
  await waitFor(() => text('.tn-setup-error', secondCard).includes('请直接在输入框中填写保存位置的绝对路径'))
  assert.doesNotMatch(text('.tn-setup-error', secondCard), /directory-picker/)
  assert.equal(parentInput.value, chosenParent)
  await act(async () => { nativeValue(parentInput, manualParent) })
  assert.equal(parentInput.value, manualParent)
  assert.equal(text('.tn-setup-error', secondCard), '')
  assert.match(text('.tn-setup-hint', secondCard), new RegExp(manualParent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))

  const githubInput = secondCard.querySelector('#tn-setup-github-url')
  await act(async () => { nativeValue(githubInput, 'https://gitlab.com/demo/notes') })
  await act(async () => { secondCard.querySelector('button[type="submit"]').click() })
  await waitFor(() => text('.tn-setup-error', secondCard).includes('请输入有效的 GitHub 仓库链接'))
  assert.equal(cloneCalls.length, 0)
  assert.deepEqual(saved, [path.resolve(localRepo)])
  assert.equal(document.querySelector('.tn-new-btn'), null)

  let releaseClone
  const cloneGate = new Promise((resolve) => { releaseClone = resolve })
  cloneImpl = async (options) => {
    cloneCalls.push(options)
    await cloneGate
    const result = await cloneGitRepository({
      source: seedRepo, repoName: 'notes', parentDir: options.parentDir,
      gitBinary: options.gitBinary, timeoutMs: 30000,
    })
    return { ...result, webUrl: 'https://github.com/demo/notes' }
  }
  await act(async () => { nativeValue(githubInput, 'github.com/demo/notes.git') })
  await act(async () => { secondCard.querySelector('button[type="submit"]').click() })
  await waitFor(() => cloneCalls.length === 1)
  const cloneButton = secondCard.querySelector('button[type="submit"]')
  assert.equal(cloneButton.disabled, true)
  assert.match(cloneButton.textContent, /正在克隆/)
  assert.equal(githubInput.disabled, true)
  assert.equal(parentInput.disabled, true)
  assert.equal(secondCard.querySelector('button[type="button"]').disabled, true)
  assert.equal(document.querySelector('.tn-new-btn'), null)
  assert.equal(cloneCalls[0].url, 'https://github.com/demo/notes')
  assert.equal(cloneCalls[0].parentDir, manualParent)
  assert.equal(cloneCalls[0].gitBinary, 'git')
  assert.ok(cloneCalls[0].timeoutMs >= 180000)
  assert.equal(saved.length, 1)

  await act(async () => { releaseClone() })
  const clonedVault = path.join(manualParent, 'notes')
  await waitFor(() => document.querySelector('.tn-new-btn') && text('.tn-note-title') === '来自 GitHub', 10000)
  await waitFor(() => text('.tn-rich-body').includes('克隆后的正文。'))
  assert.deepEqual(saved, [path.resolve(localRepo), path.resolve(clonedVault)])
  assert.equal(activeEngine.config.vaultPath, path.resolve(clonedVault))
  assert.equal(document.querySelector('.tn-setup-title'), null)
  assert.match(text('.tn-subtitle'), /notes/)
  assert.match(await fs.readFile(path.join(clonedVault, '克隆笔记.md'), 'utf8'), /克隆后的正文。/)
  assert.ok(requestedUrls.includes('/api/game-notes/setup'))
  assert.ok(requestedUrls.includes('/api/game-notes/setup/local'))
  assert.ok(requestedUrls.includes('/api/game-notes/setup/clone'))
  await unmount()

  // 4. A dropped success response after persistence/restart must recover by
  // observing the new Host, not by telling the user the connection failed.
  await mount(makeEngine({}))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  const localCard = document.querySelectorAll('.tn-setup-card')[0]
  await act(async () => { nativeValue(localCard.querySelector('#tn-setup-local-path'), localRepo) })
  const savedBeforeDrop = saved.length
  dropNextLocalResponse = true
  await act(async () => { buttonByText('连接', localCard).click() })
  await waitFor(() => document.querySelector('.tn-new-btn') && text('.tn-note-title') === '接入测试', 10000)
  await waitFor(() => text('.tn-rich-body').includes('来自所选本地仓库。'))
  assert.equal(dropNextLocalResponse, false, 'the simulated response drop must have been consumed')
  assert.equal(saved.length, savedBeforeDrop + 1)
  assert.equal(saved.at(-1), path.resolve(localRepo))
  assert.equal(document.querySelector('.tn-setup-pending'), null)
  assert.equal(document.querySelector('.tn-setup-error'), null)
  await unmount()

  // 5. POST was accepted but the restarted Host stays unready past the poll
  // deadline: show a submitted-pending state whose only primary action is a
  // read-only re-check. Clicking it must not resend the clone request.
  await mount(makeEngine({}))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  let timeoutCard = document.querySelectorAll('.tn-setup-card')[1]
  await act(async () => { nativeValue(timeoutCard.querySelector('#tn-setup-github-url'), 'https://github.com/demo/slow-clone') })
  simulateAcceptedClone = true
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, (ms === 150 || ms === 250) ? 1 : ms, ...args)
  try {
    await act(async () => { timeoutCard.querySelector('button[type="submit"]').click() })
    await waitFor(() => document.querySelector('.tn-setup-pending'), 10000)
  } finally {
    globalThis.setTimeout = realSetTimeout
  }
  assert.equal(simulateAcceptedClone, false)
  assert.equal(simulatedClonePosts.length, 1)
  assert.deepEqual(simulatedClonePosts[0], { url: 'https://github.com/demo/slow-clone' })
  assert.equal(cloneCalls.length, 1, 'the simulated accepted clone must not reach the real clone path twice')
  assert.equal(saved.length, savedBeforeDrop + 1)
  assert.match(text('.tn-setup-pending-title'), /正在等待新知识库就绪/)
  assert.match(text('.tn-setup-pending-desc'), /不要重复克隆/)
  assert.equal(document.querySelector('.tn-setup-grid'), null, 'forms must be hidden to prevent a duplicate clone')
  assert.equal(document.querySelector('#tn-setup-github-url'), null)
  assert.equal(document.querySelector('.tn-setup-primary'), null)
  assert.equal(document.querySelector('.tn-new-btn'), null)
  assert.deepEqual(Array.from(document.querySelectorAll('.tn-setup-pending button')).map((b) => b.textContent.trim()), ['重新检查', '返回对话'])

  // Once the delayed new Host reports ready, the same button enters the vault
  // without issuing another POST or performing another clone.
  const slowEngine = activeEngine
  activeEngine = makeEngine({ vaultPath: seedRepo })
  await slowEngine.dispose()
  const pendingButtons = document.querySelector('.tn-setup-pending')
  await act(async () => { buttonByText('重新检查', pendingButtons).click() })
  await waitFor(() => document.querySelector('.tn-new-btn') && text('.tn-note-title') === '来自 GitHub', 10000)
  await waitFor(() => text('.tn-rich-body').includes('克隆后的正文。'))
  assert.equal(simulatedClonePosts.length, 1)
  assert.equal(cloneCalls.length, 1)
  assert.equal(saved.length, savedBeforeDrop + 1)
  assert.equal(activeEngine.config.vaultPath, path.resolve(seedRepo))
  await unmount()

  // 6. A network error before any response is an unconfirmed outcome. Once
  // recovery polling cannot confirm readiness, use the neutral pending copy,
  // never a definitive "failed" error next to active clone forms.
  await mount(makeEngine({}))
  await waitFor(() => document.querySelector('.tn-setup-title'))
  const uncertainCard = document.querySelectorAll('.tn-setup-card')[0]
  await act(async () => { nativeValue(uncertainCard.querySelector('#tn-setup-local-path'), localRepo) })
  const savedBeforeUnknown = saved.length
  failNextLocalRequest = true
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, (ms === 150 || ms === 250) ? 1 : ms, ...args)
  try {
    await act(async () => { buttonByText('连接', uncertainCard).click() })
    await waitFor(() => document.querySelector('.tn-setup-pending'), 10000)
  } finally {
    globalThis.setTimeout = realSetTimeout
  }
  assert.equal(failNextLocalRequest, false)
  assert.equal(saved.length, savedBeforeUnknown, 'the Host never received the simulated request')
  assert.match(text('.tn-setup-pending-title'), /暂时无法确认连接结果/)
  assert.match(text('.tn-setup-pending-desc'), /请求在确认前中断/)
  assert.equal(document.querySelector('.tn-setup-grid'), null)
  assert.equal(document.querySelector('.tn-setup-error'), null)
  assert.deepEqual(Array.from(document.querySelectorAll('.tn-setup-pending button')).map((b) => b.textContent.trim()), ['重新检查', '返回对话'])
  await unmount()

  ok = true
  console.log('CLIENT_SETUP_DOM_OK', JSON.stringify({
    saved, cloneCalls: cloneCalls.map((call) => ({ url: call.url, parentDir: call.parentDir })),
    clonedVault, bridgeCalls, workspacePickerCalls, activeVault: activeEngine.config.vaultPath,
    simulatedAcceptedClonePosts: simulatedClonePosts.length,
  }))
} finally {
  await unmount().catch(() => {})
  await new Promise((resolve) => server.close(resolve))
  for (const engine of engines) await engine.dispose().catch(() => {})
  await fs.rm(rootDir, { recursive: true, force: true })
  globalThis.fetch = realFetch
  globalThis.setTimeout = realSetTimeout
  delete globalThis.__DSH_DIRECTORY_PICKER__
  window.close()
  if (!ok) process.exitCode = 1
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }
async function waitFor(fn, timeout = 7000) {
  const started = Date.now()
  let last
  while (Date.now() - started < timeout) {
    try { last = await fn() } catch { last = undefined }
    if (last) return last
    await sleep(40)
  }
  throw new Error('waitFor timed out; setup=' + text('.tn-setup-title') + ' loading=' + text('.tn-setup-loading') + ' error=' + text('.tn-setup-error'))
}
