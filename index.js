import { resolveConfig } from './src/config.js'
import { NotesEngine } from './src/engine.js'
import { NoteError } from './src/errors.js'
import { registerTolariaRoutes } from './src/http.js'
import { registerTools } from './src/tools.js'

export const inject = ['tools', 'webServer']

/**
 * Host half of Cloud notes. It owns the file-first note store, the automatic
 * Git synchroniser, the authenticated UI endpoints and the agent tools.
 */
export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  const logger = {
    info: (message) => ctx.logger?.info?.(message),
    warn: (message) => ctx.logger?.warn?.(message),
    error: (message) => ctx.logger?.error?.(message),
  }
  const engine = new NotesEngine(config, { logger })
  // Persist the first-run choice through DSH's own config editor. Never edit
  // the profile file by hand: the editor preserves the user's other rows and
  // rejects values overridden by a higher layer. A successful edit restarts
  // this plugin with the chosen vaultPath in `rawConfig`.
  const saveVaultPath = async (vaultPath) => {
    const entry = ctx.fiber?.entry
    const editor = ctx.get?.('configEditor')
    if (!entry || typeof editor?.edit !== 'function') {
      throw new NoteError('setup_unavailable', '当前 DSH 配置不支持保存知识库位置。', undefined, 503)
    }
    try {
      await editor.edit(entry, (current) => {
        const base = current && typeof current === 'object' && !Array.isArray(current) ? current : {}
        return { ...base, vaultPath }
      })
    } catch (error) {
      if (error instanceof NoteError) throw error
      throw new NoteError('setup_save_failed', `无法保存知识库位置：${error?.message || error}`, undefined, 409)
    }
  }
  // Register every resource through ctx.effect. Cordis then owns cleanup on
  // reload/unload even if a later registration throws part-way through apply.
  ctx.effect(() => () => engine.dispose(), 'tolaria-notes: engine')
  ctx.effect(() => registerTolariaRoutes(ctx, engine, { logger, saveVaultPath }), 'tolaria-notes: HTTP routes')
  ctx.effect(() => {
    const disposers = registerTools(ctx, engine)
    return () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch (error) {
          logger.warn(`[tolaria-notes] 工具清理失败：${error?.message || error}`)
        }
      }
    }
  }, 'tolaria-notes: agent tools')
  engine.start()
}
