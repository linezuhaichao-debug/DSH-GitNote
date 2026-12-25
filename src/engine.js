import { GitSync } from './git-sync.js'
import { NoteVault } from './note-vault.js'

/**
 * The single operation surface shared by agent tools and the Web UI.
 * Every mutation goes through NoteVault; its change callback queues GitSync.
 */
export class NotesEngine {
  constructor(config, { logger = undefined } = {}) {
    this.config = config
    this.sync = new GitSync({
      vaultPath: config.vaultPath,
      gitBinary: config.gitBinary,
      autoSync: config.autoSync,
      debounceMs: config.syncDebounceMs,
      pullIntervalMs: config.pullIntervalMs,
      syncOnStart: config.syncOnStart,
      watchVault: config.watchVault,
      remoteName: config.remoteName,
      commitMessage: config.commitMessage,
      gitTimeoutMs: config.gitTimeoutMs,
      logger,
    })
    this.vault = new NoteVault({
      vaultPath: config.vaultPath,
      maxNoteBytes: config.maxNoteBytes,
      onChange: (event) => this.sync.schedule(`vault:${event.action}`),
    })
  }

  start() {
    this.sync.start()
  }

  async dispose() {
    await this.sync.dispose()
  }

  listNotes({ query = '', limit = 50 } = {}) {
    return this.vault.listNotes({ query, limit })
  }

  getNote(path) {
    return this.vault.getNote(path)
  }

  createNote(input) {
    return this.vault.createNote(input)
  }

  updateNote(input) {
    return this.vault.updateNote(input)
  }

  deleteNote(input) {
    return this.vault.deleteNote(input)
  }

  status() {
    return this.sync.snapshot()
  }

  syncNow() {
    return this.sync.syncNow({ reason: 'manual', throwOnError: true })
  }
}
