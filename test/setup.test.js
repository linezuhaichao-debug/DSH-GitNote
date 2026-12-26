import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { NotesEngine } from '../src/engine.js'
import { HTTP_HEADER, HTTP_PREFIX, createTolariaHttpHandler } from '../src/http.js'
import { apply as applyPlugin } from '../index.js'
import {
  cloneGitHubVault,
  cloneGitRepository,
  defaultCloneParent,
  inspectVaultSetup,
  parseGitHubRepoUrl,
  validateLocalVault,
} from '../src/setup.js'

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LANG: 'C', LC_ALL: 'C' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

async function makeRepo(root, name) {
  const repo = path.join(root, name)
  await fs.mkdir(repo, { recursive: true })
  git(repo, 'init', '--initial-branch=main')
  git(repo, 'config', 'user.name', 'Tolaria Notes Test')
  git(repo, 'config', 'user.email', 'tolaria-notes-test@example.invalid')
  await fs.writeFile(path.join(repo, 'README.md'), '# Notes\n\nseed\n', 'utf8')
  git(repo, 'add', '.')
  git(repo, 'commit', '-m', 'seed')
  return repo
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

test('GitHub links are normalized to an allowlisted https clone source', () => {
  const plain = parseGitHubRepoUrl('https://github.com/Octocat/Hello-World')
  assert.deepEqual(plain, {
    owner: 'Octocat',
    name: 'Hello-World',
    cloneUrl: 'https://github.com/Octocat/Hello-World.git',
    webUrl: 'https://github.com/Octocat/Hello-World',
  })
  assert.equal(parseGitHubRepoUrl('  github.com/some-owner/notes.git/  ').cloneUrl, 'https://github.com/some-owner/notes.git')
  assert.equal(parseGitHubRepoUrl('http://www.github.com/some-owner/notes').webUrl, 'https://github.com/some-owner/notes')
  assert.equal(parseGitHubRepoUrl('https://github.com/a/re.po_name-2').name, 're.po_name-2')

  for (const bad of [
    '',
    'not a url',
    'https://gitlab.com/owner/repo',
    'https://github.com.evil.example/owner/repo',
    'https://github.com@evil.example/owner/repo',
    'file:///C:/notes/repo',
    'ext::sh -c whoami',
    'https://user:secret@github.com/owner/repo',
    'https://github.com/owner',
    'https://github.com/owner/repo/tree/main',
    'https://github.com/owner/repo?tab=readme',
    'https://github.com/owner/repo#readme',
    'https://github.com/../repo',
    'https://github.com/owner/..',
    'https://github.com/owner/%2e%2e',
    'https://github.com/owner/%2Frepo',
    'https://github.com/-owner/repo',
    'https://github.com/owner/con',
    'git@github.com:owner/repo.git',
    'C:\\repos\\notes',
    null,
  ]) {
    assert.throws(() => parseGitHubRepoUrl(bad), (error) => error.code === 'invalid_github_url', `should reject: ${String(bad)}`)
  }
})

test('first-run inspection distinguishes unconfigured, missing, plain folders and Git repositories', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-inspect-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const homeDir = path.join(root, 'home')
  assert.equal(defaultCloneParent(homeDir), path.join(homeDir, 'DSH-GitNote'))

  const fresh = resolveConfig({})
  assert.equal(fresh.vaultPath, '')
  const unconfigured = await inspectVaultSetup(fresh, { homeDir })
  assert.equal(unconfigured.state, 'unconfigured')
  assert.equal(unconfigured.configuredPath, '')
  assert.equal(unconfigured.defaultCloneParent, path.join(homeDir, 'DSH-GitNote'))

  const missing = await inspectVaultSetup(resolveConfig({ vaultPath: path.join(root, 'missing') }), { homeDir })
  assert.equal(missing.state, 'missing')
  assert.equal(missing.configuredPath, path.join(root, 'missing'))

  const file = path.join(root, 'file.txt')
  await fs.writeFile(file, 'not a directory', 'utf8')
  assert.equal((await inspectVaultSetup(resolveConfig({ vaultPath: file }), { homeDir })).state, 'not_directory')

  const plain = path.join(root, 'plain')
  await fs.mkdir(plain)
  assert.equal((await inspectVaultSetup(resolveConfig({ vaultPath: plain }), { homeDir })).state, 'not_git')

  const repo = await makeRepo(root, 'notes-repo')
  const ready = await inspectVaultSetup(resolveConfig({ vaultPath: repo }), { homeDir })
  assert.equal(ready.state, 'ready')
  assert.equal(ready.vaultPath, repo)

  const noGit = await inspectVaultSetup(resolveConfig({ vaultPath: repo, gitBinary: path.join(root, 'no-such-git') }), { homeDir })
  assert.equal(noGit.state, 'git_unavailable')
})

test('local vault validation accepts only existing absolute Git work trees', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-local-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const repo = await makeRepo(root, 'notes')
  const plain = path.join(root, 'plain')
  await fs.mkdir(plain)

  assert.deepEqual(await validateLocalVault(repo), { vaultPath: path.resolve(repo) })
  assert.deepEqual(await validateLocalVault(`"${repo}"`), { vaultPath: path.resolve(repo) })
  await assert.rejects(validateLocalVault('relative/notes'), (error) => error.code === 'invalid_path')
  await assert.rejects(validateLocalVault(''), (error) => error.code === 'invalid_path')
  await assert.rejects(validateLocalVault(path.join(root, 'missing')), (error) => error.code === 'not_directory')
  await assert.rejects(validateLocalVault(plain), (error) => error.code === 'not_git')
  await assert.rejects(validateLocalVault(repo, { gitBinary: path.join(root, 'no-such-git') }), (error) => error.code === 'git_unavailable')
  await assert.rejects(cloneGitHubVault({ url: 'file:///C:/secret', parentDir: root }), (error) => error.code === 'invalid_github_url')
})

test('Git clone helper creates a new folder, never overwrites one, and cleans up failures', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-clone-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const seed = await makeRepo(root, 'seed')
  const bare = path.join(root, 'remote.git')
  await fs.mkdir(bare)
  git(bare, 'init', '--bare', '--initial-branch=main')
  git(seed, 'remote', 'add', 'origin', bare.replace(/\\/g, '/'))
  git(seed, 'push', '-u', 'origin', 'main')

  const parent = path.join(root, 'new-parent')
  const cloned = await cloneGitRepository({ source: bare.replace(/\\/g, '/'), repoName: 'my-notes', parentDir: parent })
  assert.equal(cloned.vaultPath, path.join(parent, 'my-notes'))
  assert.match(await fs.readFile(path.join(cloned.vaultPath, 'README.md'), 'utf8'), /# Notes/)
  assert.equal(git(cloned.vaultPath, 'remote', 'get-url', 'origin'), bare.replace(/\\/g, '/'))

  await fs.writeFile(path.join(cloned.vaultPath, 'keep.txt'), 'keep me', 'utf8')
  await assert.rejects(
    gitCloneAgain({ source: bare.replace(/\\/g, '/'), repoName: 'my-notes', parentDir: parent }),
    (error) => error.code === 'already_exists',
  )
  assert.equal(await fs.readFile(path.join(cloned.vaultPath, 'keep.txt'), 'utf8'), 'keep me')

  await assert.rejects(
    gitCloneAgain({ source: path.join(root, 'missing.git'), repoName: 'broken-notes', parentDir: parent }),
    (error) => error.code === 'clone_failed',
  )
  await assert.rejects(fs.stat(path.join(parent, 'broken-notes')), (error) => error.code === 'ENOENT')
  await assert.rejects(
    gitCloneAgain({ source: bare.replace(/\\/g, '/'), repoName: 'bad', parentDir: 'relative-parent' }),
    (error) => error.code === 'invalid_path',
  )

  function gitCloneAgain(options) {
    return cloneGitRepository({ ...options, timeoutMs: 30000 })
  }
})

test('unconfigured engine stays inert until onboarding supplies a repository', async (t) => {
  const engine = new NotesEngine(resolveConfig({}))
  t.after(() => engine.dispose())
  engine.start()
  assert.equal(engine.status().state, 'unconfigured')
  await assert.rejects(engine.listNotes(), (error) => error.code === 'vault_unavailable' && /尚未配置/.test(error.message))
  await assert.rejects(engine.syncNow(), (error) => error.code === 'not_configured')
  assert.equal(engine.status().state, 'unconfigured')
})

test('setup HTTP API requires owner auth and persists validated local or cloned repositories', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-http-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const repo = await makeRepo(root, 'local-repo')
  const plain = path.join(root, 'plain-dir')
  await fs.mkdir(plain)
  const cloned = path.join(root, 'cloned-repo')
  await fs.mkdir(cloned)

  const saved = []
  const cloneCalls = []
  const engine = new NotesEngine(resolveConfig({ autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const handler = createTolariaHttpHandler(engine, {
    saveVaultPath: async (vaultPath) => { saved.push(vaultPath) },
    cloneGitHub: async (options) => {
      cloneCalls.push(options)
      return { vaultPath: cloned, webUrl: 'https://github.com/demo/notes' }
    },
  })
  const ownerServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'owner' } }))
  const guestServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'guest' } }))
  t.after(() => new Promise((resolve) => ownerServer.close(resolve)))
  t.after(() => new Promise((resolve) => guestServer.close(resolve)))
  const base = await listen(ownerServer)
  const guestBase = await listen(guestServer)
  const headers = { [HTTP_HEADER]: '1' }
  const jsonHeaders = { ...headers, 'content-type': 'application/json' }
  const post = (route, body, extra = jsonHeaders) => fetch(`${base}${HTTP_PREFIX}${route}`, {
    method: 'POST', headers: extra, body: JSON.stringify(body),
  })

  assert.equal((await fetch(`${base}${HTTP_PREFIX}/setup`)).status, 403)
  assert.equal((await fetch(`${guestBase}${HTTP_PREFIX}/setup`, { headers })).status, 403)
  const initial = await (await fetch(`${base}${HTTP_PREFIX}/setup`, { headers })).json()
  assert.equal(initial.ok, true)
  assert.equal(initial.setup.state, 'unconfigured')
  assert.equal(initial.setup.defaultCloneParent, path.join(os.homedir(), 'DSH-GitNote'))

  const noHeader = await post('/setup/local', { path: repo }, { 'content-type': 'application/json' })
  assert.equal(noHeader.status, 403)
  const wrongType = await post('/setup/local', { path: repo }, headers)
  assert.equal(wrongType.status, 415)
  const plainResult = await post('/setup/local', { path: plain })
  assert.equal(plainResult.status, 400)
  assert.equal((await plainResult.json()).error.code, 'not_git')
  assert.deepEqual(saved, [])
  const badPath = await post('/setup/local', { path: '' })
  assert.equal(badPath.status, 400)

  const localResult = await post('/setup/local', { path: repo })
  assert.equal(localResult.status, 200)
  assert.deepEqual(await localResult.json(), { ok: true, vaultPath: path.resolve(repo) })
  assert.deepEqual(saved, [path.resolve(repo)])

  const badLink = await post('/setup/clone', { url: 'file:///C:/secret' })
  assert.equal(badLink.status, 400)
  assert.equal((await badLink.json()).error.code, 'invalid_github_url')
  assert.equal(cloneCalls.length, 0)

  const cloneResult = await post('/setup/clone', { url: 'https://github.com/demo/notes' })
  assert.equal(cloneResult.status, 200)
  assert.deepEqual(await cloneResult.json(), { ok: true, vaultPath: cloned, repository: 'https://github.com/demo/notes' })
  assert.equal(cloneCalls.length, 1)
  assert.equal(cloneCalls[0].url, 'https://github.com/demo/notes')
  assert.equal(cloneCalls[0].parentDir, undefined)
  assert.equal(cloneCalls[0].gitBinary, 'git')
  assert.ok(cloneCalls[0].timeoutMs >= 180000)
  assert.deepEqual(saved, [path.resolve(repo), cloned])

  const parentDir = path.join(root, 'chosen-parent')
  const cloneCustom = await post('/setup/clone', { url: 'https://github.com/demo/notes', parentDir })
  assert.equal(cloneCustom.status, 200)
  assert.equal(cloneCalls[1].parentDir, parentDir)
  assert.equal(saved.at(-1), cloned)
})

test('setup HTTP API reports missing persistence and clone failures without claiming success', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-errors-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const repo = await makeRepo(root, 'repo')
  const engine = new NotesEngine(resolveConfig({ autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const serverFor = (options) => {
    const handler = createTolariaHttpHandler(engine, options)
    return http.createServer((req, res) => void handler(req, res, { principal: { kind: 'owner' } }))
  }
  const jsonHeaders = { [HTTP_HEADER]: '1', 'content-type': 'application/json' }

  const noPersistence = serverFor({ inspectSetup: async () => ({ state: 'unconfigured', configuredPath: '' }), cloneGitHub: async () => ({ vaultPath: repo }) })
  t.after(() => new Promise((resolve) => noPersistence.close(resolve)))
  const base1 = await listen(noPersistence)
  const failedSave = await fetch(`${base1}${HTTP_PREFIX}/setup/local`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ path: repo }) })
  assert.equal(failedSave.status, 503)
  assert.equal((await failedSave.json()).error.code, 'setup_unavailable')

  const rejectedSave = serverFor({ saveVaultPath: async () => { throw new Error('higher layer wins') }, cloneGitHub: async () => ({ vaultPath: repo }) })
  t.after(() => new Promise((resolve) => rejectedSave.close(resolve)))
  const base2 = await listen(rejectedSave)
  const rejected = await fetch(`${base2}${HTTP_PREFIX}/setup/local`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ path: repo }) })
  assert.equal(rejected.status, 409)
  const rejectedPayload = await rejected.json()
  assert.equal(rejectedPayload.error.code, 'setup_save_failed')
  assert.match(rejectedPayload.error.message, /higher layer wins/)

  const cloneBroken = serverFor({
    saveVaultPath: async () => { throw new Error('disk full') },
    cloneGitHub: async () => ({ vaultPath: path.join(root, 'cloned-here') }),
  })
  t.after(() => new Promise((resolve) => cloneBroken.close(resolve)))
  const base3 = await listen(cloneBroken)
  const failedCloneSave = await fetch(`${base3}${HTTP_PREFIX}/setup/clone`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ url: 'https://github.com/demo/notes' }) })
  assert.equal(failedCloneSave.status, 409)
  const failedPayload = await failedCloneSave.json()
  assert.match(failedPayload.error.message, /repository|仓库已克隆|disk full/)
  assert.match(failedPayload.error.message, /disk full/)
})

test('plugin apply saves the chosen vault through configEditor.edit on its own entry', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-setup-apply-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const repo = await makeRepo(root, 'notes-for-apply')
  const entry = { id: 'include:tolaria-notes', options: { id: 'tolaria-notes', name: '@local/dsh-tolaria-notes', config: {} } }
  const routes = []
  const cleanups = []
  const edits = []
  const tools = []
  const fakeCtx = {
    logger: { info() {}, warn() {}, error() {} },
    fiber: { entry },
    effect(setup) {
      const cleanup = setup()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return () => {}
    },
    get(name) {
      if (name !== 'configEditor') return undefined
      return {
        async edit(receivedEntry, change) {
          assert.equal(receivedEntry, entry)
          const next = change({ autoSync: false, remoteName: 'upstream' })
          edits.push(next)
        },
      }
    },
    tools: { register(definition) { tools.push(definition.name); return () => {} } },
    webServer: { register(route) { routes.push(route); return () => {} } },
  }
  applyPlugin(fakeCtx, {})
  t.after(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup()
  })
  assert.equal(routes.length, 1)
  assert.equal(routes[0].auth, 'required')
  assert.equal(tools.length, 6)

  const server = http.createServer((req, res) => void routes[0].handler(req, res, { principal: { kind: 'owner' } }))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = await listen(server)
  const headers = { [HTTP_HEADER]: '1', 'content-type': 'application/json' }

  const initial = await (await fetch(`${base}${HTTP_PREFIX}/setup`, { headers })).json()
  assert.equal(initial.setup.state, 'unconfigured')
  const saved = await fetch(`${base}${HTTP_PREFIX}/setup/local`, { method: 'POST', headers, body: JSON.stringify({ path: repo }) })
  assert.equal(saved.status, 200)
  assert.deepEqual(edits, [{ autoSync: false, remoteName: 'upstream', vaultPath: path.resolve(repo) }])
})
