import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { NoteError } from './errors.js'

const IGNORED_DIRS = new Set(['.git', '.laputa', '.obsidian', '.dsh', 'node_modules', 'attachments'])
const RESERVED_ROOT_FILES = new Set(['agents.md', 'claude.md', 'gemini.md'])
const MAX_GENERATED_SLUG = 84
const ATTACHMENT_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
  ['.bmp', 'image/bmp'],
  ['.svg', 'image/svg+xml'],
])
const BLOCKED_ATTACHMENT_DIRS = new Set(['.git', '.laputa', '.obsidian', '.dsh', 'node_modules'])
const MAX_ATTACHMENT_BYTES = 64 * 1024 * 1024

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Hash exactly the UTF-8 bytes that a read would hand back. */
export function revisionOf(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

function lineArray(text) {
  return text.replace(/^\uFEFF/, '').split(/\r?\n/)
}

function frontmatterRange(lines) {
  if (lines[0]?.trim() !== '---') return { start: 0, end: 0, has: false }
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i])) return { start: 1, end: i, has: true }
  }
  return { start: 0, end: 0, has: false }
}

function toggleFence(state, line) {
  const m = /^\s*(`{3,}|~{3,})/.exec(line)
  if (!m) return state
  const marker = m[1]
  if (!state) return { char: marker[0], length: marker.length }
  if (state.char === marker[0] && marker.length >= state.length) return null
  return state
}

/** First ATX H1 outside YAML frontmatter and fenced code. */
export function extractTitle(content, fallback = 'Untitled') {
  const lines = lineArray(String(content ?? ''))
  const fm = frontmatterRange(lines)
  let fence = null
  for (let i = fm.has ? fm.end + 1 : 0; i < lines.length; i++) {
    fence = toggleFence(fence, lines[i])
    if (fence) continue
    const m = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i])
    if (m) {
      const title = m[1].trim()
      if (title) return title
    }
  }
  return fallback || 'Untitled'
}

function simpleFrontmatterFields(lines, fm) {
  const fields = {}
  if (!fm.has) return fields
  for (let i = fm.start; i < fm.end; i++) {
    const line = lines[i]
    if (!line || /^\s/.test(line)) continue
    const m = /^([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line)
    if (!m) continue
    let value = m[2]
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    fields[m[1]] = value
  }
  return fields
}

function makeExcerpt(content, fm) {
  const lines = lineArray(content)
  const parts = []
  let fence = null
  for (let i = fm.has ? fm.end + 1 : 0; i < lines.length; i++) {
    const line = lines[i]
    const nextFence = toggleFence(fence, line)
    if (fence || nextFence) {
      fence = nextFence
      continue
    }
    if (/^#\s+/.test(line)) continue
    parts.push(line)
  }
  let text = parts.join(' ')
  text = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<https?:\/\/[^>]+>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~>#]/g, '')
    .replace(/^\s*(?:[-+*]|\d+[.)])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(text).slice(0, 180).join('')
}

export function normalizeNotePath(input, { appendExtension = true } = {}) {
  if (typeof input !== 'string') throw new NoteError('invalid_path', '笔记路径必须是字符串。')
  let raw = input.trim()
  if (!raw) throw new NoteError('invalid_path', '笔记路径不能为空。')
  if (raw.includes('\0')) throw new NoteError('invalid_path', '笔记路径包含非法字符。')
  raw = raw.replace(/\\/g, '/')
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.endsWith('/')) {
    throw new NoteError('invalid_path', '笔记路径必须是知识库内的相对路径。')
  }
  const rawParts = raw.split('/').filter((part) => part !== '.')
  if (rawParts.length === 0 || rawParts.some((part) => part === '..' || part === '')) {
    throw new NoteError('invalid_path', '笔记路径不能包含 ".." 或空路径段。')
  }
  if (rawParts.some((part) => /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part))) {
    throw new NoteError('invalid_path', '笔记路径包含 Windows 不允许的字符或结尾。')
  }
  let normalized = rawParts.join('/')
  if (appendExtension && !normalized.toLowerCase().endsWith('.md')) normalized += '.md'
  if (!normalized.toLowerCase().endsWith('.md')) {
    throw new NoteError('invalid_path', '只能管理 Markdown（.md）笔记。')
  }
  return normalized
}

/** Validate a read-only image attachment path without appending `.md`. */
export function normalizeAttachmentPath(input) {
  if (typeof input !== 'string') throw new NoteError('invalid_path', '附件路径必须是字符串。')
  let raw = input.trim()
  if (!raw) throw new NoteError('invalid_path', '附件路径不能为空。')
  if (raw.includes('\0')) throw new NoteError('invalid_path', '附件路径包含非法字符。')
  raw = raw.replace(/\\/g, '/')
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.endsWith('/')) {
    throw new NoteError('invalid_path', '附件路径必须是知识库内的相对路径。')
  }
  const rawParts = raw.split('/').filter((part) => part !== '.')
  if (rawParts.length === 0 || rawParts.some((part) => part === '..' || part === '')) {
    throw new NoteError('invalid_path', '附件路径不能包含 ".." 或空路径段。')
  }
  if (rawParts.some((part) => /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part))) {
    throw new NoteError('invalid_path', '附件路径包含 Windows 不允许的字符或结尾。')
  }
  if (rawParts.some((part) => part.startsWith('.') || BLOCKED_ATTACHMENT_DIRS.has(part.toLowerCase()))) {
    throw new NoteError('reserved', '不能读取隐藏目录或系统目录中的附件。')
  }
  const rel = rawParts.join('/')
  const contentType = ATTACHMENT_TYPES.get(path.posix.extname(rel).toLowerCase())
  if (!contentType) throw new NoteError('unsupported_attachment', '只能读取常见图片附件。')
  return { rel, contentType }
}

function isManagedNotePath(rel) {
  if (typeof rel !== 'string' || !rel.toLowerCase().endsWith('.md')) return false
  const parts = rel.split('/')
  const basename = parts[parts.length - 1].toLowerCase()
  if (parts.length === 1 && RESERVED_ROOT_FILES.has(basename)) return false
  for (const part of parts) {
    const lower = part.toLowerCase()
    if (part.startsWith('.') || IGNORED_DIRS.has(lower)) return false
  }
  return true
}

function isInside(root, target) {
  const rel = path.relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function slugifyTitle(title) {
  let text = String(title ?? '').normalize('NFC').toLowerCase()
  text = text
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/_+/g, '_')
    .replace(/-+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
  text = Array.from(text).slice(0, MAX_GENERATED_SLUG).join('').replace(/[._-]+$/g, '')
  if (!text) text = `note-${Date.now().toString(36)}`
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(text)) text = `note-${text}`
  return text
}

function conflictError(currentRevision) {
  return new NoteError(
    'revision_conflict',
    '笔记已被其他程序修改。请重新读取最新内容，再带着新的 revision 重试。',
    { currentRevision },
    409,
  )
}

/**
 * A small file-first note store. Markdown files are the only source of truth:
 * there is no sidecar database and no cached copy that could diverge.
 */
export class NoteVault {
  constructor({ vaultPath, maxNoteBytes = 5 * 1024 * 1024, onChange = undefined }) {
    this.vaultPath = vaultPath ? path.resolve(vaultPath) : ''
    this.maxNoteBytes = maxNoteBytes
    this.onChange = onChange
  }

  get vaultName() {
    return path.basename(this.vaultPath)
  }

  async _rootReal() {
    if (!this.vaultPath) {
      throw new NoteError('vault_unavailable', '尚未配置云端笔记的知识库。请先在云端笔记页面选择一个 Git 仓库，或克隆 GitHub 仓库。', undefined, 503)
    }
    try {
      const stat = await fs.stat(this.vaultPath)
      if (!stat.isDirectory()) throw new Error('not a directory')
      return await fs.realpath(this.vaultPath)
    } catch (error) {
      throw new NoteError('vault_unavailable', `无法读取知识库目录：${this.vaultPath}。请在云端笔记页面重新选择 Git 仓库，或克隆 GitHub 仓库。`, undefined, 503)
    }
  }

  _abs(rel) {
    return path.join(this.vaultPath, ...rel.split('/'))
  }

  _notify(action, rel) {
    try {
      this.onChange?.({ action, path: rel, at: new Date().toISOString() })
    } catch {
      // Persistence must not fail because a watcher/scheduler callback failed.
    }
  }

  _relativeReal(rootReal, realPath) {
    return path.relative(rootReal, realPath).split(path.sep).join('/')
  }

  async _existing(relInput) {
    const requested = normalizeNotePath(relInput)
    if (!isManagedNotePath(requested)) {
      throw new NoteError('reserved', '该路径不是可管理的笔记（GitNote 指引文件、附件和隐藏文件不在笔记清单内）。')
    }
    const rootReal = await this._rootReal()
    const abs = this._abs(requested)
    let realPath
    try {
      realPath = await fs.realpath(abs)
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        throw new NoteError('not_found', `找不到笔记：${requested}`)
      }
      throw error
    }
    if (!isInside(rootReal, realPath)) throw new NoteError('invalid_path', '笔记路径超出了知识库目录。')
    const stat = await fs.stat(realPath)
    if (!stat.isFile()) throw new NoteError('not_found', `找不到笔记：${requested}`)
    const rel = this._relativeReal(rootReal, realPath)
    if (!isManagedNotePath(rel)) throw new NoteError('reserved', '该路径不是可管理的笔记。')
    return { rel, realPath, stat }
  }

  _metadata(rel, content, stat, includeContent) {
    const lines = lineArray(content)
    const fm = frontmatterRange(lines)
    const fields = simpleFrontmatterFields(lines, fm)
    const base = {
      path: rel,
      title: extractTitle(content, path.posix.basename(rel, path.posix.extname(rel))),
      excerpt: makeExcerpt(content, fm),
      type: fields.type || null,
      status: fields.status || null,
      revision: revisionOf(content),
      size: stat.size,
      createdAt: stat.birthtime.toISOString(),
      modifiedAt: stat.mtime.toISOString(),
    }
    return includeContent ? { ...base, content } : base
  }

  async getNote(relInput) {
    const { rel, realPath, stat } = await this._existing(relInput)
    if (stat.size > this.maxNoteBytes) {
      throw new NoteError('too_large', `笔记超过读取上限 ${this.maxNoteBytes} 字节：${rel}`)
    }
    let content
    try {
      content = await fs.readFile(realPath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') throw new NoteError('not_found', `找不到笔记：${rel}`)
      throw error
    }
    return this._metadata(rel, content, stat, true)
  }

  /**
   * Read an image referenced by a note. Attachments are served only for
   * display; they never enter the note list or any write path.
   */
  async getAttachment(relInput, { ifNoneMatch = '' } = {}) {
    const { rel } = normalizeAttachmentPath(relInput)
    const rootReal = await this._rootReal()
    const abs = this._abs(rel)
    let realPath
    try {
      realPath = await fs.realpath(abs)
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        throw new NoteError('not_found', `找不到附件：${rel}`)
      }
      throw error
    }
    if (!isInside(rootReal, realPath)) throw new NoteError('invalid_path', '附件路径超出了知识库目录。')
    const realRel = this._relativeReal(rootReal, realPath)
    if (realRel.split('/').some((part) => part.startsWith('.') || BLOCKED_ATTACHMENT_DIRS.has(part.toLowerCase()))) {
      throw new NoteError('reserved', '不能读取隐藏目录或系统目录中的附件。')
    }
    const contentType = ATTACHMENT_TYPES.get(path.posix.extname(realRel).toLowerCase())
    if (!contentType) throw new NoteError('unsupported_attachment', '只能读取常见图片附件。')
    const stat = await fs.stat(realPath)
    if (!stat.isFile()) throw new NoteError('not_found', `找不到附件：${rel}`)
    if (stat.size > MAX_ATTACHMENT_BYTES) {
      throw new NoteError('too_large', `附件超过读取上限 ${MAX_ATTACHMENT_BYTES} 字节：${rel}`)
    }
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
    const base = { path: realRel, contentType, size: stat.size, mtimeMs: stat.mtimeMs, etag }
    if (ifNoneMatch && ifNoneMatch === etag) return { ...base, notModified: true }
    const buffer = await fs.readFile(realPath)
    return { ...base, buffer }
  }

  async _collect(dirAbs, rootReal, out) {
    let entries
    try {
      entries = await fs.readdir(dirAbs, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const abs = path.join(dirAbs, entry.name)
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase()
        if (entry.name.startsWith('.') || IGNORED_DIRS.has(lower)) continue
        await this._collect(abs, rootReal, out)
      } else if (entry.isFile()) {
        if (!entry.name.toLowerCase().endsWith('.md')) continue
        const rel = path.relative(rootReal, abs).split(path.sep).join('/')
        if (isManagedNotePath(rel)) out.push({ rel, abs })
      }
    }
  }

  async listNotes({ query = '', type = undefined, limit = 50 } = {}) {
    if (type !== undefined && type !== null && typeof type !== 'string') {
      throw new NoteError('invalid_input', 'type 必须是字符串。')
    }
    const typeFilter = typeof type === 'string' ? type : undefined
    const rootReal = await this._rootReal()
    const found = []
    await this._collect(rootReal, rootReal, found)
    const all = []
    let skipped = 0
    for (const file of found) {
      try {
        const stat = await fs.stat(file.abs)
        if (stat.size > this.maxNoteBytes) {
          skipped++
          continue
        }
        const content = await fs.readFile(file.abs, 'utf8')
        all.push({ ...this._metadata(file.rel, content, stat, false), _searchText: `${file.rel}\n${content}`.toLowerCase() })
      } catch {
        // A note can disappear between readdir and read; it should not break the list.
      }
    }
    // Type facets describe the whole vault so the filter choices and their
    // counts stay stable while a search query changes.
    const typeCounts = new Map()
    for (const note of all) {
      const key = note.type ?? ''
      typeCounts.set(key, (typeCounts.get(key) || 0) + 1)
    }
    const types = [...typeCounts].map(([key, count]) => ({ type: key === '' ? null : key, count }))
    types.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      if (a.type === null) return 1
      if (b.type === null) return -1
      return a.type.localeCompare(b.type, 'zh-Hans-CN', { sensitivity: 'base' })
    })
    const byModifiedDesc = (a, b) => {
      if (b.modifiedAt !== a.modifiedAt) return b.modifiedAt.localeCompare(a.modifiedAt)
      return a.title.localeCompare(b.title, 'zh-Hans-CN', { sensitivity: 'base' })
    }
    // Wikilinks must keep resolving to notes outside the current filter page.
    const noteIndex = [...all].sort(byModifiedDesc).map(({ path: notePath, title }) => ({ path: notePath, title }))
    const terms = String(query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    // `type` omitted: no type filter. `type: ''`: notes without a type.
    // Any other string matches the frontmatter type exactly.
    const matched = all.filter((note) => {
      if (typeFilter !== undefined) {
        if (typeFilter === '') {
          if (note.type) return false
        } else if (note.type !== typeFilter) {
          return false
        }
      }
      return terms.length === 0 || terms.every((term) => note._searchText.includes(term))
    })
    matched.sort(byModifiedDesc)
    const n = Number(limit)
    const safeLimit = Number.isFinite(n) ? Math.min(1000, Math.max(1, Math.floor(n))) : 50
    return {
      vault: { name: this.vaultName, path: this.vaultPath },
      total: all.length,
      matched: matched.length,
      skipped,
      limit: safeLimit,
      query: String(query ?? ''),
      type: typeFilter === undefined ? null : typeFilter,
      types,
      noteIndex,
      notes: matched.slice(0, safeLimit).map(({ _searchText, ...summary }) => summary),
    }
  }

  async _newAbs(rel) {
    const rootReal = await this._rootReal()
    const parent = path.dirname(this._abs(rel))
    let parentReal
    try {
      parentReal = await fs.realpath(parent)
    } catch {
      throw new NoteError('invalid_path', '新笔记的父目录不存在（请先在知识库中创建目录）。')
    }
    if (!isInside(rootReal, parentReal)) throw new NoteError('invalid_path', '笔记路径超出了知识库目录。')
    const filename = rel.split('/').pop()
    return path.join(parentReal, filename)
  }

  async _createExclusive(abs, content) {
    let handle
    try {
      handle = await fs.open(abs, 'wx')
      await handle.writeFile(content, 'utf8')
    } finally {
      if (handle) await handle.close().catch(() => {})
    }
  }

  async createNote({ content, path: requestedPath = undefined }) {
    if (typeof content !== 'string') throw new NoteError('invalid_input', 'content 必须是字符串。')
    const bytes = Buffer.byteLength(content, 'utf8')
    if (bytes > this.maxNoteBytes) throw new NoteError('too_large', `笔记超过大小上限 ${this.maxNoteBytes} 字节。`)
    const rootReal = await this._rootReal()

    if (requestedPath !== undefined && requestedPath !== null && requestedPath !== '') {
      const rel = normalizeNotePath(requestedPath)
      if (!isManagedNotePath(rel)) throw new NoteError('reserved', '不能在该路径创建笔记。')
      const abs = await this._newAbs(rel)
      try {
        await this._createExclusive(abs, content)
      } catch (error) {
        if (error?.code === 'EEXIST') throw new NoteError('already_exists', `笔记已存在：${rel}`)
        throw error
      }
      const stat = await fs.stat(abs)
      const canonical = this._relativeReal(rootReal, abs)
      this._notify('create', canonical)
      return this._metadata(canonical, content, stat, true)
    }

    const title = extractTitle(content, '未命名笔记')
    const base = slugifyTitle(title)
    for (let i = 1; i <= 9999; i++) {
      const rel = `${i === 1 ? base : `${base}-${i}`}.md`
      const abs = path.join(rootReal, ...rel.split('/'))
      try {
        await this._createExclusive(abs, content)
        const stat = await fs.stat(abs)
        this._notify('create', rel)
        return this._metadata(rel, content, stat, true)
      } catch (error) {
        if (error?.code === 'EEXIST') continue
        throw error
      }
    }
    throw new NoteError('already_exists', '无法为这篇笔记找到可用的文件名。')
  }

  async _atomicWrite(abs, content) {
    const dir = path.dirname(abs)
    const base = path.basename(abs)
    const tmp = path.join(dir, `.${base}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
    let handle
    try {
      handle = await fs.open(tmp, 'wx')
      await handle.writeFile(content, 'utf8')
      await handle.close()
      handle = undefined
      let lastError
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          await fs.rename(tmp, abs)
          return
        } catch (error) {
          lastError = error
          if (!['EPERM', 'EBUSY', 'EACCES', 'EEXIST'].includes(error?.code)) break
          await delay(35 * (attempt + 1))
        }
      }
      throw lastError
    } finally {
      if (handle) await handle.close().catch(() => {})
      await fs.unlink(tmp).catch(() => {})
    }
  }

  async updateNote({ path: relInput, content, expectedRevision }) {
    if (typeof content !== 'string') throw new NoteError('invalid_input', 'content 必须是字符串。')
    if (typeof expectedRevision !== 'string' || !expectedRevision) {
      throw new NoteError('invalid_input', 'expectedRevision 必填：先读取笔记，再用返回的 revision 更新。')
    }
    if (Buffer.byteLength(content, 'utf8') > this.maxNoteBytes) {
      throw new NoteError('too_large', `笔记超过大小上限 ${this.maxNoteBytes} 字节。`)
    }
    const { rel, realPath } = await this._existing(relInput)
    const before = await fs.readFile(realPath, 'utf8')
    const beforeRev = revisionOf(before)
    if (beforeRev !== expectedRevision) throw conflictError(beforeRev)
    if (before === content) {
      const stat = await fs.stat(realPath)
      return { ...this._metadata(rel, content, stat, true), changed: false }
    }
    await this._atomicWrite(realPath, content)
    const stat = await fs.stat(realPath)
    this._notify('update', rel)
    return { ...this._metadata(rel, content, stat, true), changed: true }
  }

  async deleteNote({ path: relInput, expectedRevision }) {
    if (typeof expectedRevision !== 'string' || !expectedRevision) {
      throw new NoteError('invalid_input', 'expectedRevision 必填：先读取笔记，再用返回的 revision 删除。')
    }
    const { rel, realPath } = await this._existing(relInput)
    const before = await fs.readFile(realPath, 'utf8')
    const beforeRev = revisionOf(before)
    if (beforeRev !== expectedRevision) throw conflictError(beforeRev)
    const title = extractTitle(before, path.posix.basename(rel, path.posix.extname(rel)))
    try {
      await fs.unlink(realPath)
    } catch (error) {
      if (error?.code === 'ENOENT') throw new NoteError('not_found', `找不到笔记：${rel}`)
      throw error
    }
    this._notify('delete', rel)
    return { path: rel, title, deletedAt: new Date().toISOString() }
  }
}
