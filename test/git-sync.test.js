import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { NotesEngine } from '../src/engine.js'

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LANG: 'C', LC_ALL: 'C' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function gitDir(gitDirPath, ...args) {
  return execFileSync('git', ['--git-dir', gitDirPath, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LANG: 'C', LC_ALL: 'C' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

async function waitUntil(fn, timeoutMs = 12000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeoutMs) {
    last = await fn()
    if (last) return last
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error(`waitUntil timed out; last=${JSON.stringify(last)}`)
}

async function setup(t, { withRemote = true } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-git-'))
  const seed = path.join(root, 'seed')
  const vault = path.join(root, 'vault')
  const remote = path.join(root, 'remote.git')
  await fs.mkdir(seed)
  await fs.mkdir(vault)
  if (withRemote) {
    await fs.mkdir(remote)
    git(remote, 'init', '--bare', '--initial-branch=main')
  }
  for (const repo of [seed, vault]) {
    git(repo, 'init', '--initial-branch=main')
    git(repo, 'config', 'user.name', 'GitNote Notes Test')
    git(repo, 'config', 'user.email', 'gitnote-notes-test@example.invalid')
  }
  await fs.writeFile(path.join(seed, 'README.md'), '# Seed\n\ninitial\n', 'utf8')
  git(seed, 'add', '.')
  git(seed, 'commit', '-m', 'seed')
  if (withRemote) {
    git(seed, 'remote', 'add', 'origin', remote.replace(/\\/g, '/'))
    git(seed, 'push', '-u', 'origin', 'main')
    git(vault, 'fetch', remote.replace(/\\/g, '/'), 'main:refs/remotes/origin/main')
    git(vault, 'reset', '--hard', 'origin/main')
    git(vault, 'remote', 'add', 'origin', remote.replace(/\\/g, '/'))
    git(vault, 'branch', '--set-upstream-to=origin/main', 'main')
  } else {
    await fs.writeFile(path.join(vault, 'README.md'), '# Seed\n\ninitial\n', 'utf8')
    git(vault, 'add', '.')
    git(vault, 'commit', '-m', 'seed')
  }
  return { root, seed, vault, remote }
}

// Stop filesystem watchers and in-flight Git work before removing the
// temporary tree. The reverse order intermittently fails with EBUSY on
// Windows because the watcher still holds the vault directory open.
function cleanup(t, root, engine) {
  t.after(async () => {
    await engine.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })
}

function engineFor(vault, overrides = {}) {
  return new NotesEngine(resolveConfig({
    vaultPath: vault,
    autoSync: true,
    syncDebounceMs: 80,
    pullIntervalMs: 60000,
    syncOnStart: false,
    watchVault: false,
    gitTimeoutMs: 30000,
    ...overrides,
  }))
}

test('note create triggers automatic commit and push to a bare GitHub-like remote', async (t) => {
  const { vault, remote, root } = await setup(t)
  const engine = engineFor(vault)
  engine.start()
  cleanup(t, root, engine)
  engine.sync.schedule = (reason) => {
    engine.sync._scheduleSync(reason, 32)
  }
  // NoteVault captured the original callback; drive the same debounced path explicitly.
  const note = await engine.createNote({ content: '# 自动同步\n\n这是新文章。\n' })
  engine.sync.schedule('test:create')
  await waitUntil(() => {
    const s = engine.status()
    return s.state === 'synced' && s.pendingFiles === 0 && s.lastSyncAt
  })
  const status = engine.status()
  assert.equal(status.enabled, true)
  assert.equal(status.branch, 'main')
  assert.match(status.remote.display, /remote/i)
  assert.equal(status.ahead, 0)
  assert.equal(status.behind, 0)
  const log = gitDir(remote, 'log', '--pretty=%s', 'main')
  assert.match(log, /Add 自动同步/)
  const remoteFile = gitDir(remote, 'show', `main:${note.path}`)
  assert.match(remoteFile, /这是新文章/)
  assert.equal(git(vault, 'status', '--porcelain'), '')
  assert.ok(status.lastCommit && status.lastCommit.subject.includes('自动同步'))
  const suspicious = await fs.readdir(path.join(root, 'vault'))
  assert.ok(suspicious.includes('.git'))
})

test('external GitNote-style file changes trigger the watcher and auto sync', async (t) => {
  const { root, vault, remote } = await setup(t)
  const engine = engineFor(vault, { watchVault: true, syncDebounceMs: 120 })
  engine.start()
  cleanup(t, root, engine)
  await waitUntil(() => engine.status().step === 'ready' || engine.status().state === 'pending')
  // Simulate a Markdown file saved by GitNote or another external editor.
  await fs.writeFile(path.join(vault, '外部编辑器新建.md'), '# 外部编辑器新建\n\nGitNote 写的正文。\n', 'utf8')
  await waitUntil(() => {
    const s = engine.status()
    return s.state === 'synced' && s.pendingFiles === 0 && s.lastSyncAt
  }, 12000)
  assert.match(gitDir(remote, 'log', '--pretty=%s', 'main'), /Add 外部编辑器新建/)
  assert.match(gitDir(remote, 'show', 'main:外部编辑器新建.md'), /GitNote 写的正文/)
  assert.equal(git(vault, 'status', '--porcelain'), '')
})

test('syncNow fast-forwards a clean vault when the remote is ahead', async (t) => {
  const { root, vault, remote } = await setup(t)
  const engine = engineFor(vault)
  cleanup(t, root, engine)
  const other = path.join(root, 'other')
  git(root, 'clone', remote.replace(/\\/g, '/'), other)
  git(other, 'config', 'user.name', 'Other Device')
  git(other, 'config', 'user.email', 'other@example.invalid')
  await fs.writeFile(path.join(other, 'README.md'), '# Seed\n\nfrom another device\n', 'utf8')
  git(other, 'add', 'README.md')
  git(other, 'commit', '-m', 'Update README from other device')
  git(other, 'push')

  const status = await engine.syncNow()
  assert.equal(status.state, 'synced')
  assert.equal(status.behind, 0)
  assert.match(await fs.readFile(path.join(vault, 'README.md'), 'utf8'), /from another device/)
  assert.match(await fs.readFile(path.join(other, 'README.md'), 'utf8'), /from another device/)
})

test('divergent edits stop safely at conflict, preserving both sides and never pushing', async (t) => {
  const { root, vault, remote } = await setup(t)
  const engine = engineFor(vault, { autoSync: false })
  cleanup(t, root, engine)
  engine.start()
  const created = await engine.createNote({ content: '# 冲突测试\n\n原文第一行\n' })
  await engine.syncNow()

  const other = path.join(root, 'other')
  git(root, 'clone', remote.replace(/\\/g, '/'), other)
  git(other, 'config', 'user.name', 'Other Device')
  git(other, 'config', 'user.email', 'other@example.invalid')
  await fs.writeFile(path.join(other, created.path), '# 冲突测试\n\n远端先修改\n', 'utf8')
  git(other, 'add', created.path)
  git(other, 'commit', '-m', 'remote edit')
  git(other, 'push')
  const remoteBefore = gitDir(remote, 'rev-parse', 'refs/heads/main')

  await engine.updateNote({
    path: created.path,
    content: '# 冲突测试\n\n本地同时修改\n',
    expectedRevision: created.revision,
  })
  await assert.rejects(engine.syncNow(), (error) => error.code === 'sync_conflict')
  const status = engine.status()
  assert.equal(status.state, 'conflict')
  assert.ok(status.conflict.files.includes(created.path))
  assert.match(await fs.readFile(path.join(vault, created.path), 'utf8'), /本地同时修改/)
  assert.match(gitDir(remote, 'show', `main:${created.path}`), /远端先修改/)
  assert.equal(gitDir(remote, 'rev-parse', 'refs/heads/main'), remoteBefore)
  assert.equal(git(vault, 'status', '--porcelain'), '')
  assert.match(git(vault, 'log', '-1', '--pretty=%s'), /冲突测试|Update/)
  // Auto scheduling must stay stopped until the user explicitly retries.
  engine.sync.schedule('should-not-run')
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal(engine.status().state, 'conflict')
})

test('without a GitHub remote notes are still committed locally and state is explicit', async (t) => {
  const { root, vault } = await setup(t, { withRemote: false })
  const engine = engineFor(vault, { autoSync: false })
  cleanup(t, root, engine)
  engine.start()
  await engine.createNote({ content: '# 仅本地\n\n先保存在本机。\n' })
  await assert.rejects(engine.syncNow(), (error) => error.code === 'no_remote')
  const status = engine.status()
  assert.equal(status.state, 'no_remote')
  assert.match(status.lastError.message, /远程仓库/)
  assert.match(git(vault, 'log', '-1', '--pretty=%s'), /仅本地/)
  assert.equal(git(vault, 'status', '--porcelain'), '')
})
