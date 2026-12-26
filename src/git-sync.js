import { execFile } from 'node:child_process'
import { watch as watchFs } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { SyncError } from './errors.js'

const execFileAsync = promisify(execFile)
const MAX_OUTPUT = 24 * 1024 * 1024

function nowIso() {
  return new Date().toISOString()
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function redactGitText(input) {
  return String(input ?? '')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1<redacted>@')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, '<redacted-token>')
    .replace(/((?:token|password|passwd|secret)\s*[:=]\s*)\S+/gi, '$1<redacted>')
    .slice(0, 2000)
}

function safeRemoteUrl(url) {
  const value = String(url ?? '').trim()
  if (!value) return ''
  return redactGitText(value).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]+@/i, '$1')
}

function remoteDisplay(url) {
  const value = String(url ?? '').trim()
  const github = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(value)
  if (github) return `${github[1]}/${github[2]}`
  const cleaned = safeRemoteUrl(value).replace(/\.git$/, '')
  return cleaned || 'Git remote'
}

function statusEntries(porcelain) {
  const entries = []
  for (const rawLine of String(porcelain ?? '').split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, '')
    if (!line) continue
    const x = line[0] ?? ' '
    const y = line[1] ?? ' '
    let file = line.slice(3).trim()
    if (file.includes(' -> ')) file = file.split(' -> ').pop()
    if (file.startsWith('"') && file.endsWith('"')) file = file.slice(1, -1)
    entries.push({ x, y, path: file })
  }
  return entries
}

function isNewEntry(entry) {
  return entry.x === '?' || entry.x === 'A' || entry.y === 'A'
}

function isDeletedEntry(entry) {
  return entry.x === 'D' || entry.y === 'D'
}

function noteName(rel) {
  return path.posix.basename(rel, path.posix.extname(rel))
}

/**
 * Serialises every Git operation, debounces filesystem/plugin changes, commits
 * the vault, fetches, integrates remote work, and pushes. It never force-pushes.
 */
export class GitSync {
  constructor({
    vaultPath,
    gitBinary = 'git',
    autoSync = true,
    debounceMs = 2500,
    pullIntervalMs = 300000,
    syncOnStart = true,
    watchVault = true,
    remoteName = 'origin',
    commitMessage = undefined,
    gitTimeoutMs = 120000,
    logger = undefined,
  }) {
    this.vaultPath = vaultPath ? path.resolve(vaultPath) : ''
    this.gitBinary = gitBinary
    this.autoSync = autoSync
    this.debounceMs = debounceMs
    this.pullIntervalMs = pullIntervalMs
    this.syncOnStart = syncOnStart
    this.watchVault = watchVault
    this.remoteName = remoteName
    this.commitMessage = commitMessage
    this.gitTimeoutMs = gitTimeoutMs
    this.logger = logger

    this.started = false
    this.disposed = false
    this._tail = Promise.resolve()
    this._scheduleTimer = null
    this._retryTimer = null
    this._pollTimer = null
    this._watcher = null
    this._conflictBlocked = false
    this._failures = 0
    this._status = {
      state: 'initializing',
      step: 'init',
      enabled: autoSync,
      vaultPath: this.vaultPath,
      branch: null,
      remote: null,
      ahead: 0,
      behind: 0,
      pendingFiles: 0,
      lastSyncAt: null,
      lastAttemptAt: null,
      lastFetchAt: null,
      lastCommit: null,
      lastError: null,
      conflict: null,
      nextScheduledAt: null,
      debounceMs,
      pollIntervalMs: pullIntervalMs,
      updatedAt: nowIso(),
    }
  }

  snapshot() {
    return structuredClone(this._status)
  }

  _patch(patch) {
    this._status = { ...this._status, ...patch, updatedAt: nowIso() }
  }

  _log(level, message) {
    try {
      this.logger?.[level]?.(`[tolaria-notes] ${message}`)
    } catch {
      // Logging must never break sync.
    }
  }

  _enqueue(task) {
    const run = this._tail.then(task, task)
    this._tail = run.then(() => undefined, () => undefined)
    return run
  }

  async _git(args, { allowFailure = false, timeoutMs = this.gitTimeoutMs } = {}) {
    const fullArgs = ['-C', this.vaultPath, '-c', 'core.quotepath=false', '-c', 'color.ui=false', ...args]
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
      GIT_PAGER: 'cat',
      PAGER: 'cat',
      LANG: 'C',
      LC_ALL: 'C',
    }
    try {
      const { stdout = '', stderr = '' } = await execFileAsync(this.gitBinary, fullArgs, {
        cwd: this.vaultPath,
        env,
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: MAX_OUTPUT,
        encoding: 'utf8',
      })
      return { ok: true, code: 0, stdout: String(stdout), stderr: String(stderr) }
    } catch (error) {
      const code = typeof error?.code === 'number' ? error.code : 1
      const stderr = String(error?.stderr ?? '')
      const stdout = String(error?.stdout ?? '')
      const timedOut = error?.killed === true || error?.signal === 'SIGTERM'
      const detail = timedOut
        ? `Git 命令超时（${Math.round(timeoutMs / 1000)} 秒）`
        : redactGitText(stderr.trim() || stdout.trim() || error?.message || 'Git 命令失败')
      if (allowFailure) return { ok: false, code, stdout, stderr: detail }
      const wrapped = new Error(detail)
      wrapped.code = 'git_command_failed'
      wrapped.exitCode = code
      wrapped.stderr = detail
      throw wrapped
    }
  }

  async _repoInfo() {
    const inside = await this._git(['rev-parse', '--is-inside-work-tree'], { allowFailure: true })
    if (!inside.ok || inside.stdout.trim() !== 'true') return { ok: false }
    let branch = null
    const sym = await this._git(['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowFailure: true })
    if (sym.ok) branch = sym.stdout.trim() || null
    const top = await this._git(['rev-parse', '--show-toplevel'], { allowFailure: true })
    let isRoot = true
    if (top.ok) {
      try {
        const topReal = await fs.realpath(top.stdout.trim())
        const vaultReal = await fs.realpath(this.vaultPath)
        isRoot = path.relative(topReal, vaultReal) === ''
      } catch {
        isRoot = true
      }
    }
    const urlResult = await this._git(['remote', 'get-url', this.remoteName], { allowFailure: true })
    const remote = urlResult.ok && urlResult.stdout.trim()
      ? { name: this.remoteName, url: safeRemoteUrl(urlResult.stdout.trim()), display: remoteDisplay(urlResult.stdout.trim()) }
      : null
    return { ok: true, branch, remote, hasRemote: Boolean(remote), isRoot }
  }

  async _entries() {
    const result = await this._git(['status', '--porcelain=v1', '--untracked-files=normal', '--', '.'])
    return statusEntries(result.stdout)
  }

  async _upstream() {
    const result = await this._git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { allowFailure: true })
    return result.ok && result.stdout.trim() ? result.stdout.trim() : null
  }

  async _refExists(ref) {
    const result = await this._git(['show-ref', '--verify', '--quiet', ref], { allowFailure: true })
    return result.ok
  }

  async _counts() {
    const upstream = await this._upstream()
    if (!upstream) return { ahead: 0, behind: 0 }
    const result = await this._git(['rev-list', '--left-right', '--count', 'HEAD...@{u}'], { allowFailure: true })
    if (!result.ok) return { ahead: 0, behind: 0 }
    const [aheadRaw, behindRaw] = result.stdout.trim().split(/\s+/)
    const ahead = Number(aheadRaw)
    const behind = Number(behindRaw)
    return {
      ahead: Number.isFinite(ahead) ? ahead : 0,
      behind: Number.isFinite(behind) ? behind : 0,
    }
  }

  async _commitMessageFor(entries) {
    if (this.commitMessage) return this.commitMessage
    const allMarkdown = entries.length > 0 && entries.every((entry) => entry.path.toLowerCase().endsWith('.md'))
    if (entries.length === 1) {
      const entry = entries[0]
      if (allMarkdown) {
        if (isNewEntry(entry)) return `Add ${noteName(entry.path)}`
        if (isDeletedEntry(entry)) return `Delete ${noteName(entry.path)}`
        return `Update ${noteName(entry.path)}`
      }
      return `Update ${path.posix.basename(entry.path)}`
    }
    if (allMarkdown) {
      if (entries.every(isNewEntry)) return `Add ${entries.length} notes`
      if (entries.every(isDeletedEntry)) return `Delete ${entries.length} notes`
      return `Update ${entries.length} notes`
    }
    return `Sync ${entries.length} files from DSH`
  }

  async _commitNow(entries, isRoot) {
    const message = await this._commitMessageFor(entries)
    await this._git(['add', '-A', '--', '.'])
    const staged = await this._git(['diff', '--cached', '--quiet', '--', '.'], { allowFailure: true })
    if (staged.ok) return null
    if (staged.code !== 1) throw new Error(staged.stderr || '无法检查 Git 暂存区')
    // In a nested vault the pathspec keeps the commit scoped to the vault.
    const args = ['commit', '-m', message]
    if (!isRoot) args.push('--', '.')
    await this._git(args)
    const id = (await this._git(['rev-parse', '--short', 'HEAD'])).stdout.trim()
    const subject = (await this._git(['log', '-1', '--pretty=%s'])).stdout.trim()
    return { id, subject, at: nowIso() }
  }

  _scheduleSync(reason = 'change', delayMs = this.debounceMs) {
    if (!this.autoSync || this.disposed || this._conflictBlocked) return
    if (this._scheduleTimer) clearTimeout(this._scheduleTimer)
    if (this._retryTimer) {
      clearTimeout(this._retryTimer)
      this._retryTimer = null
    }
    const at = new Date(Date.now() + delayMs).toISOString()
    if (this._status.state !== 'syncing') {
      this._patch({ state: 'pending', step: 'waiting', nextScheduledAt: at })
    } else {
      this._patch({ nextScheduledAt: at })
    }
    this._scheduleTimer = setTimeout(() => {
      this._scheduleTimer = null
      void this.syncNow({ reason, throwOnError: false })
    }, delayMs)
    this._scheduleTimer.unref?.()
  }

  /** Called after a note mutation or any other vault-level change. */
  schedule(reason = 'change') {
    this._scheduleSync(reason)
  }

  _scheduleRetry() {
    if (!this.autoSync || this.disposed || this._conflictBlocked) return
    if (this._retryTimer) clearTimeout(this._retryTimer)
    const wait = Math.min(10 * 60 * 1000, 30 * 1000 * (2 ** Math.min(this._failures, 4)))
    const at = new Date(Date.now() + wait).toISOString()
    this._patch({ nextScheduledAt: at })
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null
      void this.syncNow({ reason: 'retry', throwOnError: false })
    }, wait)
    this._retryTimer.unref?.()
  }

  _clearScheduleTimers() {
    if (this._scheduleTimer) clearTimeout(this._scheduleTimer)
    if (this._retryTimer) clearTimeout(this._retryTimer)
    this._scheduleTimer = null
    this._retryTimer = null
  }

  _attachWatcher() {
    if (!this.watchVault || this._watcher) return
    try {
      this._watcher = watchFs(this.vaultPath, { recursive: true }, (_event, filename) => {
        if (this.disposed) return
        const rel = String(filename ?? '').replace(/\\/g, '/')
        if (rel === '.git' || rel.startsWith('.git/')) return
        if (rel === '.laputa/settings.json') return
        if (rel.endsWith('.tmp')) return
        this._scheduleSync('watch')
      })
      this._watcher.on('error', (error) => {
        this._log('warn', `文件监视失败：${redactGitText(error?.message || error)}`)
      })
    } catch (error) {
      this._log('warn', `文件监视不可用，将仅依赖定时同步：${redactGitText(error?.message || error)}`)
    }
  }

  start() {
    if (this.started || this.disposed) return
    this.started = true
    if (!this.vaultPath) {
      // First run: there is no vault yet, so there is nothing to watch, probe
      // or synchronise. The setup UI will persist a path and restart us.
      this._patch({ state: 'unconfigured', step: 'unconfigured', branch: null, remote: null, pendingFiles: 0 })
      return
    }
    this._attachWatcher()
    if (this.autoSync) {
      this._pollTimer = setInterval(() => {
        if (this.disposed || this._conflictBlocked || this._retryTimer || this._scheduleTimer) return
        void this.syncNow({ reason: 'poll', throwOnError: false })
      }, this.pullIntervalMs)
      this._pollTimer.unref?.()
    }
    this._enqueue(async () => {
      try {
        await this._initialProbe()
      } catch (error) {
        this._log('warn', `Git 状态读取失败：${redactGitText(error?.message || error)}`)
        this._patch({
          state: 'error',
          step: 'checking',
          lastError: { stage: 'checking', message: redactGitText(error?.message || error), at: nowIso() },
        })
      }
    }).then(() => {
      if (this.autoSync && this.syncOnStart && !this.disposed) {
        this._scheduleSync('startup', Math.max(600, Math.min(this.debounceMs, 1500)))
      }
    })
  }

  async _initialProbe() {
    const repo = await this._repoInfo()
    if (!repo.ok) {
      this._patch({ state: 'no_repo', step: 'no_repo', branch: null, remote: null })
      return
    }
    const entries = await this._entries()
    const counts = await this._counts()
    this._patch({
      state: 'pending',
      step: 'ready',
      branch: repo.branch,
      remote: repo.remote,
      pendingFiles: entries.length,
      ahead: counts.ahead,
      behind: counts.behind,
    })
  }

  async refresh() {
    if (!this.vaultPath) return this.snapshot()
    return this._enqueue(async () => {
      if (this.disposed) return this.snapshot()
      if (this._status.state === 'syncing') return this.snapshot()
      try {
        await this._initialProbe()
      } catch (error) {
        this._patch({
          state: 'error',
          step: 'checking',
          lastError: { stage: 'checking', message: redactGitText(error?.message || error), at: nowIso() },
        })
      }
      return this.snapshot()
    })
  }

  async syncNow({ reason = 'manual', throwOnError = true } = {}) {
    if (this.disposed) throw new SyncError('disposed', '笔记同步已停止。')
    if (this._conflictBlocked && reason !== 'manual') return this.snapshot()
    if (reason === 'manual') {
      this._conflictBlocked = false
      this._clearScheduleTimers()
    }
    const task = this._enqueue(() => this._performSync(reason))
    try {
      return await task
    } catch (error) {
      if (throwOnError) throw error
      return this.snapshot()
    }
  }

  async _performSync(reason) {
    if (this.disposed) return this.snapshot()
    if (!this.vaultPath) {
      this._patch({ state: 'unconfigured', step: 'unconfigured', branch: null, remote: null, pendingFiles: 0 })
      const error = new SyncError('not_configured', '尚未配置云端笔记的知识库，请先在云端笔记页面选择 Git 仓库或克隆 GitHub 仓库。', undefined, 409)
      if (reason === 'manual') throw error
      return this.snapshot()
    }
    this._clearScheduleTimers()
    this._patch({
      state: 'syncing',
      step: 'checking',
      lastAttemptAt: nowIso(),
      lastError: null,
      nextScheduledAt: null,
    })
    let stage = 'checking'
    try {
      const repo = await this._repoInfo()
      if (!repo.ok) {
        this._patch({ state: 'no_repo', step: 'no_repo', branch: null, remote: null })
        const error = new SyncError('not_a_repo', `知识库不是 Git 仓库：${this.vaultPath}`, undefined, 400)
        if (reason === 'manual') throw error
        return this.snapshot()
      }
      this._patch({ branch: repo.branch, remote: repo.remote })
      if (!repo.branch) {
        throw new SyncError('detached_head', 'Git 当前不在任何分支上（detached HEAD），请先切回分支。', undefined, 409)
      }

      stage = 'committing'
      const entries = await this._entries()
      this._patch({ step: 'committing', pendingFiles: entries.length })
      let committed
      if (entries.length > 0) {
        committed = await this._commitNow(entries, repo.isRoot)
        if (committed) this._patch({ lastCommit: committed })
      }

      if (!repo.hasRemote) {
        this._patch({ state: 'no_remote', step: 'no_remote', pendingFiles: 0, ahead: 0, behind: 0 })
        const error = new SyncError('no_remote', `知识库还没有名为 ${this.remoteName} 的 Git 远程仓库，无法推送到 GitHub。`, { status: this.snapshot() }, 409)
        if (reason === 'manual') throw error
        return this.snapshot()
      }

      stage = 'fetching'
      this._patch({ step: 'fetching' })
      await this._git(['fetch', '--prune', this.remoteName])
      this._patch({ lastFetchAt: nowIso() })

      let upstream = await this._upstream()
      if (!upstream) {
        const remoteRef = `${this.remoteName}/${repo.branch}`
        if (await this._refExists(`refs/remotes/${remoteRef}`)) {
          await this._git(['branch', `--set-upstream-to=${remoteRef}`, repo.branch])
          upstream = remoteRef
        } else {
          stage = 'pushing'
          this._patch({ step: 'pushing' })
          await this._git(['push', '-u', this.remoteName, `HEAD:refs/heads/${repo.branch}`])
        }
      }

      if (upstream) {
        let counts = await this._counts()
        if (counts.behind > 0) {
          if (counts.ahead === 0) {
            stage = 'pulling'
            this._patch({ step: 'pulling' })
            await this._git(['merge', '--ff-only', '@{u}'])
          } else {
            stage = 'merging'
            this._patch({ step: 'merging', ...counts })
            const merged = await this._git(['merge', '--no-edit', '@{u}'], { allowFailure: true })
            if (!merged.ok) {
              const conflictResult = await this._git(['diff', '--name-only', '--diff-filter=U'], { allowFailure: true })
              const files = conflictResult.ok
                ? conflictResult.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
                : []
              await this._git(['merge', '--abort'], { allowFailure: true })
              const after = await this._counts().catch(() => counts)
              const message = files.length
                ? `本地和 GitHub 都修改了同一处：${files.join('、')}。已安全停止并保留本地提交；请先在 Git 中解决冲突，再点「立即同步」。`
                : '本地和 GitHub 出现了分叉且无法自动合并。已安全停止并保留本地提交，请先在 Git 中解决，再点「立即同步」。'
              this._conflictBlocked = true
              this._patch({
                state: 'conflict',
                step: 'conflict',
                conflict: { files, message, at: nowIso() },
                ahead: after.ahead,
                behind: after.behind,
                lastError: null,
              })
              const error = new SyncError('sync_conflict', message, { status: this.snapshot(), files }, 409)
              if (reason === 'manual') throw error
              return this.snapshot()
            }
          }
          counts = await this._counts()
        }
        if (counts.ahead > 0) {
          stage = 'pushing'
          this._patch({ step: 'pushing', ...counts })
          await this._git(['push'])
        }
      }

      stage = 'finishing'
      const remaining = await this._entries()
      const counts = await this._counts()
      this._failures = 0
      this._conflictBlocked = false
      this._patch({
        state: remaining.length > 0 ? 'pending' : 'synced',
        step: remaining.length > 0 ? 'waiting' : 'done',
        lastSyncAt: nowIso(),
        lastError: null,
        conflict: null,
        pendingFiles: remaining.length,
        ...counts,
      })
      if (remaining.length > 0) this._scheduleSync('follow-up')
      this._log('info', `已同步到 GitHub（${reason}）`)
      return this.snapshot()
    } catch (error) {
      if (error instanceof SyncError && error.code === 'sync_conflict') throw error
      const message = redactGitText(error?.message || error)
      this._failures++
      const state = error instanceof SyncError && ['detached_head', 'no_remote', 'not_a_repo'].includes(error.code)
        ? (error.code === 'not_a_repo' ? 'no_repo' : error.code === 'no_remote' ? 'no_remote' : 'error')
        : 'error'
      this._clearScheduleTimers()
      this._patch({
        state,
        step: stage,
        lastError: { stage, message, at: nowIso() },
      })
      this._log('warn', `同步失败（${stage}）：${message}`)
      if (this.autoSync && state === 'error') this._scheduleRetry()
      const wrapped = new SyncError(error?.code || 'sync_failed', message, { status: this.snapshot(), stage }, error?.httpStatus || 502)
      if (reason === 'manual') throw wrapped
      return this.snapshot()
    }
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    this._clearScheduleTimers()
    if (this._pollTimer) clearInterval(this._pollTimer)
    this._pollTimer = null
    try {
      this._watcher?.close()
    } catch {
      // ignore
    }
    this._watcher = null
    await Promise.race([this._tail.catch(() => undefined), delay(5000)])
  }
}
