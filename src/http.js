import { NoteError, errorPayload } from './errors.js'
import { cloneGitHubVault, inspectVaultSetup, parseGitHubRepoUrl, validateLocalVault } from './setup.js'

export const HTTP_PREFIX = '/api/game-notes'
export const HTTP_HEADER = 'x-dsh-tolaria-notes'
const MAX_BODY_BYTES = 8 * 1024 * 1024

function sendJson(res, status, payload) {
  if (res.headersSent) {
    try {
      res.end()
    } catch {
      // ignore
    }
    return
  }
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('content-length', String(body.byteLength))
  res.end(body)
}

function sendError(res, error, engine) {
  const status = engine?.status?.()
  sendJson(res, error?.httpStatus || 500, {
    ok: false,
    error: errorPayload(error, status),
    ...(status ? { status } : {}),
  })
}

async function readJson(req) {
  const contentType = String(req.headers?.['content-type'] || '').split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    throw new NoteError('invalid_input', 'content-type 必须是 application/json。', undefined, 415)
  }
  const declared = Number(req.headers?.['content-length'] || 0)
  if (declared > MAX_BODY_BYTES) throw new NoteError('too_large', '请求体过大。', undefined, 413)
  const chunks = []
  let size = 0
  try {
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buffer.byteLength
      if (size > MAX_BODY_BYTES) throw new NoteError('too_large', '请求体过大。', undefined, 413)
      chunks.push(buffer)
    }
  } catch (error) {
    if (error instanceof NoteError) throw error
    throw new NoteError('invalid_input', '请求体读取失败。', undefined, 400)
  }
  if (size === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new NoteError('invalid_input', '请求体必须是 JSON 对象。', undefined, 400)
    }
    return parsed
  } catch (error) {
    if (error instanceof NoteError) throw error
    throw new NoteError('invalid_input', '请求体不是合法的 JSON。', undefined, 400)
  }
}

function requireString(body, key) {
  if (typeof body[key] !== 'string' || body[key].length === 0) {
    throw new NoteError('invalid_input', `${key} 必须是非空字符串。`, undefined, 400)
  }
  return body[key]
}

/** The Node-style handler used by DSH's authenticated Web server. */
export function createTolariaHttpHandler(engine, {
  logger = undefined,
  saveVaultPath = undefined,
  cloneGitHub = cloneGitHubVault,
  inspectSetup = inspectVaultSetup,
} = {}) {
  async function persistVaultPath(vaultPath) {
    if (typeof saveVaultPath !== 'function') {
      throw new NoteError('setup_unavailable', '当前 DSH 环境无法保存知识库位置。', undefined, 503)
    }
    try {
      await saveVaultPath(vaultPath)
    } catch (error) {
      if (error instanceof NoteError) throw error
      throw new NoteError('setup_save_failed', `无法保存知识库位置：${error?.message || error}`, undefined, 409)
    }
  }

  return async function handleTolariaRequest(req, res, peer) {
    try {
      if (peer?.principal?.kind !== 'owner') {
        sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: '只允许已登录的本机 owner 操作笔记。' } })
        return
      }
      const url = new URL(req.url || '/', 'http://tolaria-notes.invalid')
      const suffix = url.pathname.startsWith(HTTP_PREFIX) ? url.pathname.slice(HTTP_PREFIX.length) : ''
      const method = String(req.method || 'GET').toUpperCase()
      // Images are loaded by plain <img> tags, which cannot add the custom
      // header. This one read-only route still requires the owner principal
      // above; every mutating or JSON route keeps the CSRF-style header check.
      const isAttachmentRead = method === 'GET' && suffix === '/attachment'
      if (req.headers?.[HTTP_HEADER] !== '1' && !isAttachmentRead) {
        sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: '缺少本插件请求标记。' } })
        return
      }

      if (method === 'GET' && suffix === '/setup') {
        const setup = await inspectSetup(engine.config)
        sendJson(res, 200, { ok: true, setup })
        return
      }
      if (method === 'POST' && suffix === '/setup/local') {
        const body = await readJson(req)
        if (typeof body.path !== 'string' || !body.path.trim()) {
          throw new NoteError('invalid_input', 'path 必须是仓库目录的绝对路径。', undefined, 400)
        }
        const validated = await validateLocalVault(body.path, engine.config)
        await persistVaultPath(validated.vaultPath)
        sendJson(res, 200, { ok: true, vaultPath: validated.vaultPath })
        return
      }
      if (method === 'POST' && suffix === '/setup/clone') {
        const body = await readJson(req)
        if (typeof body.url !== 'string') {
          throw new NoteError('invalid_input', 'url 必须是 GitHub 仓库链接。', undefined, 400)
        }
        if (body.parentDir !== undefined && body.parentDir !== null && typeof body.parentDir !== 'string') {
          throw new NoteError('invalid_input', 'parentDir 必须是文件夹路径。', undefined, 400)
        }
        const repository = parseGitHubRepoUrl(body.url)
        const cloned = await cloneGitHub({
          url: repository.webUrl,
          parentDir: typeof body.parentDir === 'string' && body.parentDir.trim() ? body.parentDir : undefined,
          gitBinary: engine.config.gitBinary,
          timeoutMs: Math.max(180000, Number(engine.config.gitTimeoutMs) || 0),
        })
        try {
          await persistVaultPath(cloned.vaultPath)
        } catch (error) {
          if (error && typeof error === 'object') {
            error.message = `${error.message || error}（仓库已克隆到 ${cloned.vaultPath}，也可以直接选择该文件夹。）`
          }
          throw error
        }
        sendJson(res, 200, { ok: true, vaultPath: cloned.vaultPath, repository: cloned.webUrl || null })
        return
      }

      if (method === 'GET' && suffix === '/status') {
        sendJson(res, 200, { ok: true, status: engine.status() })
        return
      }
      if (method === 'GET' && suffix === '/notes') {
        const limitRaw = url.searchParams.get('limit')
        const limit = limitRaw === null ? 500 : Number(limitRaw)
        if (!Number.isFinite(limit)) throw new NoteError('invalid_input', 'limit 必须是数字。', undefined, 400)
        // A present-but-empty `type` selects notes with no frontmatter type.
        const type = url.searchParams.has('type') ? url.searchParams.get('type') : undefined
        const list = await engine.listNotes({ query: url.searchParams.get('query') || '', type, limit })
        sendJson(res, 200, { ok: true, ...list })
        return
      }
      if (method === 'GET' && suffix === '/note') {
        const notePath = url.searchParams.get('path')
        if (!notePath) throw new NoteError('invalid_input', 'path 必填。', undefined, 400)
        const note = await engine.getNote(notePath)
        sendJson(res, 200, { ok: true, note })
        return
      }
      if (isAttachmentRead) {
        const attachmentPath = url.searchParams.get('path')
        if (!attachmentPath) throw new NoteError('invalid_input', 'path 必填。', undefined, 400)
        const attachment = await engine.getAttachment(attachmentPath, {
          ifNoneMatch: req.headers?.['if-none-match'] || '',
        })
        res.setHeader('etag', attachment.etag)
        res.setHeader('cache-control', 'private, no-cache')
        res.setHeader('x-content-type-options', 'nosniff')
        if (attachment.contentType === 'image/svg+xml') {
          res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
        }
        if (attachment.notModified) {
          res.statusCode = 304
          res.end()
          return
        }
        res.statusCode = 200
        res.setHeader('content-type', attachment.contentType)
        res.setHeader('content-length', String(attachment.size))
        res.end(attachment.buffer)
        return
      }

      if (method === 'POST' && suffix === '/sync') {
        await readJson(req)
        const status = await engine.syncNow()
        sendJson(res, 200, { ok: true, status })
        return
      }
      if (method === 'POST' && suffix === '/create') {
        const body = await readJson(req)
        const content = typeof body.content === 'string' ? body.content : ''
        if (typeof body.content !== 'string') throw new NoteError('invalid_input', 'content 必须是字符串。', undefined, 400)
        if (body.path !== undefined && body.path !== null && typeof body.path !== 'string') {
          throw new NoteError('invalid_input', 'path 必须是字符串。', undefined, 400)
        }
        const note = await engine.createNote({ content, path: body.path ?? undefined })
        sendJson(res, 200, { ok: true, note, status: engine.status() })
        return
      }
      if (method === 'POST' && suffix === '/update') {
        const body = await readJson(req)
        if (typeof body.content !== 'string') throw new NoteError('invalid_input', 'content 必须是字符串。', undefined, 400)
        const note = await engine.updateNote({
          path: requireString(body, 'path'),
          content: body.content,
          expectedRevision: requireString(body, 'expectedRevision'),
        })
        sendJson(res, 200, { ok: true, note, changed: note.changed, status: engine.status() })
        return
      }
      if (method === 'POST' && suffix === '/delete') {
        const body = await readJson(req)
        const deletion = await engine.deleteNote({
          path: requireString(body, 'path'),
          expectedRevision: requireString(body, 'expectedRevision'),
        })
        sendJson(res, 200, { ok: true, deletion, status: engine.status() })
        return
      }

      if (method === 'GET' || method === 'POST') {
        sendJson(res, 404, { ok: false, error: { code: 'not_found', message: '未知的云端笔记接口。' } })
        return
      }
      res.setHeader('allow', 'GET, POST')
      sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '不支持的 HTTP 方法。' } })
    } catch (error) {
      logger?.warn?.(`[tolaria-notes] HTTP 请求失败：${error?.message || error}`)
      sendError(res, error, engine)
    }
  }
}

export function registerTolariaRoutes(ctx, engine, { logger = undefined, ...options } = {}) {
  return ctx.webServer.register({
    kind: 'prefix',
    path: HTTP_PREFIX,
    auth: 'required',
    handler: createTolariaHttpHandler(engine, { logger, ...options }),
  })
}
