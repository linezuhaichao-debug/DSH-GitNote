import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { redactGitText } from './git-sync.js'
import { NoteError, SyncError } from './errors.js'

const execFileAsync = promisify(execFile)
const MAX_GIT_OUTPUT = 8 * 1024 * 1024
const PROBE_TIMEOUT_MS = 15000
const CLONE_TIMEOUT_MS = 180000

const GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const GITHUB_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i

function invalidGitHubUrl() {
  return new NoteError(
    'invalid_github_url',
    '请输入有效的 GitHub 仓库链接，例如 https://github.com/用户名/仓库名。',
    undefined,
    400,
  )
}

/**
 * Accept only a canonical GitHub repository URL. The clone command receives
 * the normalized https URL, never the raw user input, so non-web transports
 * (file://, ext::, ssh aliases, local paths) cannot reach Git.
 */
export function parseGitHubRepoUrl(input) {
  if (typeof input !== 'string') throw invalidGitHubUrl()
  let raw = input.trim()
  if (!raw || raw.length > 500) throw invalidGitHubUrl()
  if (/^(?:www\.)?github\.com[\\/]/i.test(raw)) raw = `https://${raw}`

  let url
  try {
    url = new URL(raw)
  } catch {
    throw invalidGitHubUrl()
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.port) throw invalidGitHubUrl()
  if (url.hostname.toLowerCase() !== 'github.com' && url.hostname.toLowerCase() !== 'www.github.com') throw invalidGitHubUrl()
  if (url.search || url.hash) throw invalidGitHubUrl()

  const segments = url.pathname.split('/').filter(Boolean)
  if (segments.length !== 2) throw invalidGitHubUrl()
  const owner = segments[0]
  let repo = segments[1]
  if (repo.toLowerCase().endsWith('.git')) repo = repo.slice(0, -4)
  if (!GITHUB_OWNER.test(owner) || !GITHUB_REPO.test(repo)) throw invalidGitHubUrl()
  if (repo.endsWith('.') || WINDOWS_RESERVED_NAME.test(repo)) throw invalidGitHubUrl()

  return {
    owner,
    name: repo,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    webUrl: `https://github.com/${owner}/${repo}`,
  }
}

export function defaultCloneParent(homeDir = os.homedir()) {
  return path.join(homeDir, 'DSH-GitNote')
}

function requireAbsolutePath(value, message) {
  if (typeof value !== 'string' || !value.trim()) throw new NoteError('invalid_path', message, undefined, 400)
  let raw = value.trim()
  if (raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))) {
    raw = raw.slice(1, -1).trim()
  }
  if (!raw || !path.isAbsolute(raw)) throw new NoteError('invalid_path', message, undefined, 400)
  return path.resolve(raw)
}

async function runGit(gitBinary, args, { cwd = undefined, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  const fullArgs = cwd ? ['-C', cwd, ...args] : args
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
    const { stdout = '', stderr = '' } = await execFileAsync(gitBinary, fullArgs, {
      cwd,
      env,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: MAX_GIT_OUTPUT,
      encoding: 'utf8',
    })
    return { ok: true, code: 0, stdout: String(stdout), stderr: String(stderr), timedOut: false, notFound: false }
  } catch (error) {
    const stdout = String(error?.stdout ?? '')
    const stderr = String(error?.stderr ?? '')
    return {
      ok: false,
      code: typeof error?.code === 'number' ? error.code : null,
      stdout,
      stderr: redactGitText(stderr.trim() || stdout.trim() || error?.message || 'Git 命令失败'),
      timedOut: error?.killed === true || error?.signal === 'SIGTERM',
      notFound: error?.code === 'ENOENT',
    }
  }
}

async function probeWorkTree(directory, config) {
  return runGit(config.gitBinary || 'git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: directory,
    timeoutMs: Math.min(PROBE_TIMEOUT_MS, Math.max(5000, Number(config.gitTimeoutMs) || PROBE_TIMEOUT_MS)),
  })
}

/**
 * Read-only first-run check. `ready` means the configured folder exists and
 * Git recognises it as a work tree; every other state should open onboarding.
 */
export async function inspectVaultSetup(config, { homeDir = os.homedir() } = {}) {
  const configuredPath = typeof config?.vaultPath === 'string' ? config.vaultPath : ''
  const defaultParent = defaultCloneParent(homeDir)
  if (!configuredPath) {
    return { state: 'unconfigured', configuredPath: '', defaultCloneParent: defaultParent }
  }

  let stat
  try {
    stat = await fs.stat(configuredPath)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      return { state: 'missing', configuredPath, defaultCloneParent: defaultParent }
    }
    return { state: 'unavailable', configuredPath, defaultCloneParent: defaultParent, message: redactGitText(error?.message || error) }
  }
  if (!stat.isDirectory()) {
    return { state: 'not_directory', configuredPath, defaultCloneParent: defaultParent }
  }

  const inside = await probeWorkTree(configuredPath, config || {})
  if (inside.notFound) {
    return { state: 'git_unavailable', configuredPath, defaultCloneParent: defaultParent }
  }
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return { state: 'not_git', configuredPath, defaultCloneParent: defaultParent }
  }
  return { state: 'ready', configuredPath, vaultPath: configuredPath, defaultCloneParent: defaultParent }
}

/** Validate a folder picked by the owner before it becomes the active vault. */
export async function validateLocalVault(input, config = {}) {
  const message = '请选择一个本机 Git 仓库目录（需要绝对路径）。'
  const resolved = requireAbsolutePath(input, message)
  let stat
  try {
    stat = await fs.stat(resolved)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      throw new NoteError('not_directory', `找不到所选目录：${resolved}`, undefined, 400)
    }
    throw new NoteError('not_directory', `无法读取所选目录：${redactGitText(error?.message || error)}`, undefined, 400)
  }
  if (!stat.isDirectory()) throw new NoteError('not_directory', `所选路径不是文件夹：${resolved}`, undefined, 400)

  const inside = await probeWorkTree(resolved, config)
  if (inside.notFound) {
    throw new NoteError('git_unavailable', '找不到可用的 Git。请先安装 Git，并确保它已加入 PATH。', undefined, 503)
  }
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    throw new NoteError('not_git', `所选目录「${resolved}」不是 Git 仓库。请选择 Git 仓库目录，或改用 GitHub 链接克隆。`, undefined, 400)
  }
  return { vaultPath: resolved }
}

/**
 * Clone a repository into a brand-new folder below the chosen parent. The
 * low-level helper accepts any source so tests can use a local bare remote;
 * production callers reach it only through cloneGitHubVault's allowlist.
 */
export async function cloneGitRepository({
  source,
  repoName,
  parentDir,
  gitBinary = 'git',
  timeoutMs = CLONE_TIMEOUT_MS,
}) {
  if (typeof source !== 'string' || !source.trim()) throw new NoteError('invalid_input', '缺少要克隆的仓库地址。', undefined, 400)
  if (typeof repoName !== 'string' || !GITHUB_REPO.test(repoName) || WINDOWS_RESERVED_NAME.test(repoName)) {
    throw new NoteError('invalid_input', '无效的仓库目录名。', undefined, 400)
  }
  const base = requireAbsolutePath(parentDir, '保存克隆仓库的位置必须是绝对路径。')
  try {
    await fs.mkdir(base, { recursive: true })
    const stat = await fs.stat(base)
    if (!stat.isDirectory()) throw new NoteError('not_directory', `保存位置不是文件夹：${base}`, undefined, 400)
  } catch (error) {
    if (error instanceof NoteError) throw error
    throw new NoteError('not_directory', `无法使用保存位置 ${base}：${redactGitText(error?.message || error)}`, undefined, 400)
  }

  const destination = path.join(base, repoName)
  try {
    await fs.lstat(destination)
    throw new NoteError('already_exists', `目标文件夹已存在：${destination}。请更换保存位置，或直接选择该文件夹（如果它已经是 Git 仓库）。`, undefined, 409)
  } catch (error) {
    if (error instanceof NoteError) throw error
    if (error?.code !== 'ENOENT') throw error
  }

  const result = await runGit(gitBinary, ['clone', '--origin', 'origin', '--', source, destination], { timeoutMs })
  if (!result.ok) {
    // The clone was never allowed to reuse an existing folder, so anything at
    // this exact path was created by this failed clone and is safe to remove.
    await fs.rm(destination, { recursive: true, force: true }).catch(() => {})
    const detail = result.stderr || 'Git clone failed'
    throw new SyncError('clone_failed', detail, { destination, timedOut: result.timedOut, detail, notFound: result.notFound }, result.notFound ? 503 : 502)
  }
  return { vaultPath: destination, parentDir: base, repoName }
}

function cloneFailureMessage(repo, error) {
  const detail = String(error?.details?.detail || '')
  if (error?.details?.timedOut) return `克隆 ${repo.webUrl} 超时。请检查网络后重试。`
  if (error?.details?.notFound) return '找不到可用的 Git。请先安装 Git，并确保它已加入 PATH。'
  if (/Authentication failed|could not read Username|could not read Password|terminal prompts disabled|Repository not found|The requested URL returned error: 40[13]/i.test(detail)) {
    return `无法访问 ${repo.webUrl}。请确认链接正确且仓库已公开；如果是私有仓库，请先在本机 Git 中登录有权限的 GitHub 账号。`
  }
  if (/Could not resolve host|Failed to connect|unable to access|Could not resolve/i.test(detail)) {
    return `无法连接 GitHub 克隆 ${repo.webUrl}。请检查网络后重试。`
  }
  return `克隆 ${repo.webUrl} 失败：${detail || '未知 Git 错误'}`
}

/** Clone a public or locally-authenticated private GitHub repository. */
export async function cloneGitHubVault({
  url,
  parentDir = undefined,
  gitBinary = 'git',
  timeoutMs = CLONE_TIMEOUT_MS,
  homeDir = os.homedir(),
} = {}) {
  const repo = parseGitHubRepoUrl(url)
  const parent = typeof parentDir === 'string' && parentDir.trim() ? parentDir : defaultCloneParent(homeDir)
  try {
    const result = await cloneGitRepository({ source: repo.cloneUrl, repoName: repo.name, parentDir: parent, gitBinary, timeoutMs })
    return { ...result, webUrl: repo.webUrl }
  } catch (error) {
    if (error?.code !== 'clone_failed') throw error
    const message = cloneFailureMessage(repo, error)
    const status = error.details?.notFound ? 503 : error.details?.timedOut ? 504 : 502
    throw new SyncError('clone_failed', message, { detail: error.details?.detail || '', destination: error.details?.destination }, status)
  }
}
