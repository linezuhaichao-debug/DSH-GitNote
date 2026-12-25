import { resolveConfig } from './src/config.js'
import { NotesEngine } from './src/engine.js'
import { registerTolariaRoutes } from './src/http.js'
import { registerTools } from './src/tools.js'

export const inject = ['tools', 'webServer']

/**
 * Host half of Game notes. It owns the file-first note store, the automatic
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
  // Register every resource through ctx.effect. Cordis then owns cleanup on
  // reload/unload even if a later registration throws part-way through apply.
  ctx.effect(() => () => engine.dispose(), 'tolaria-notes: engine')
  ctx.effect(() => registerTolariaRoutes(ctx, engine, { logger }), 'tolaria-notes: HTTP routes')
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
