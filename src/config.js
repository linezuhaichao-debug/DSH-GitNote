import path from 'node:path'

const DEFAULT_PULL_INTERVAL_MS = 5 * 60 * 1000
const DEFAULT_DEBOUNCE_MS = 2500
const DEFAULT_MAX_NOTE_BYTES = 5 * 1024 * 1024

function asPositiveInteger(value, fallback, min = 1) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.floor(n))
}

export function resolveConfig(raw = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  // A fresh installation starts unconfigured on purpose: the first-run UI
  // asks the owner to choose a local Git repository or clone a GitHub one.
  // Never fall back to the Host process working directory here.
  const requestedVault = typeof raw.vaultPath === 'string' ? raw.vaultPath.trim() : ''

  return {
    vaultPath: requestedVault ? path.resolve(requestedVault) : '',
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
