import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DEFAULT_PULL_INTERVAL_MS = 5 * 60 * 1000
const DEFAULT_DEBOUNCE_MS = 2500
const DEFAULT_MAX_NOTE_BYTES = 5 * 1024 * 1024

function asPositiveInteger(value, fallback, min = 1) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.floor(n))
}

/**
 * Read Tolaria's own vault registry. This is only a zero-config fallback:
 * an explicit vaultPath always wins and nothing is written back to Tolaria.
 */
export function detectTolariaVault(env = process.env, platform = process.platform) {
  let appData
  if (platform === 'win32') appData = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  else if (platform === 'darwin') appData = path.join(os.homedir(), 'Library', 'Application Support')
  else appData = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')

  const file = path.join(appData, 'com.tolaria.app', 'vaults.json')
  try {
    const registry = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (typeof registry.active_vault === 'string' && registry.active_vault.trim()) return registry.active_vault
    const vaults = Array.isArray(registry.vaults) ? registry.vaults : []
    const mounted = vaults.find((v) => v && v.mounted !== false && typeof v.path === 'string')
    return mounted?.path
  } catch {
    return undefined
  }
}

export function resolveConfig(raw = {}, env = process.env) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  const vaultPath = typeof raw.vaultPath === 'string' && raw.vaultPath.trim()
    ? raw.vaultPath.trim()
    : detectTolariaVault(env)

  return {
    vaultPath: vaultPath ? path.resolve(vaultPath) : '',
    autoSync: raw.autoSync !== false,
    syncDebounceMs: asPositiveInteger(raw.syncDebounceMs, DEFAULT_DEBOUNCE_MS, 50),
    pullIntervalMs: asPositiveInteger(raw.pullIntervalMs, DEFAULT_PULL_INTERVAL_MS, 1000),
    syncOnStart: raw.syncOnStart !== false,
    watchVault: raw.watchVault !== false,
    remoteName: typeof raw.remoteName === 'string' && raw.remoteName.trim() ? raw.remoteName.trim() : 'origin',
    gitBinary: typeof raw.gitBinary === 'string' && raw.gitBinary.trim() ? raw.gitBinary.trim() : 'git',
    maxNoteBytes: asPositiveInteger(raw.maxNoteBytes, DEFAULT_MAX_NOTE_BYTES, 1024),
    commitMessage: typeof raw.commitMessage === 'string' && raw.commitMessage.trim()
      ? raw.commitMessage.trim()
      : undefined,
    gitTimeoutMs: asPositiveInteger(raw.gitTimeoutMs, 120000, 5000),
  }
}
