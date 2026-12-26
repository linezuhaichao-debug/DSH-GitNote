import MarkdownIt from 'markdown-it'
import markdownItMark from 'markdown-it-mark'
import hljs from 'highlight.js/lib/common'

/**
 * Rich, read-only rendering for GitNote notes.
 *
 * The renderer never rewrites the note: it turns the current Markdown buffer
 * into HTML for reading, while the source textarea stays the single editable
 * representation. All raw HTML is escaped (html: false), and every generated
 * attribute is escaped here. Links go through markdown-it's own protocol
 * validation.
 */

const ATTACHMENT_BASE = '/api/game-notes/attachment'

const CALLOUT_ALIASES = {
  note: 'note', abstract: 'abstract', summary: 'abstract', tldr: 'abstract',
  info: 'info', todo: 'todo', tip: 'tip', hint: 'tip', important: 'tip',
  success: 'success', check: 'success', done: 'success',
  question: 'question', help: 'question', faq: 'question',
  warning: 'warning', caution: 'warning', attention: 'warning',
  failure: 'failure', fail: 'failure', missing: 'failure',
  danger: 'danger', error: 'danger', bug: 'bug', example: 'example',
  quote: 'quote', cite: 'quote',
}

const CALLOUT_ICONS = {
  note: 'info', info: 'info', abstract: 'abstract', todo: 'todo', tip: 'tip',
  success: 'success', question: 'question', warning: 'warning', failure: 'danger',
  danger: 'danger', bug: 'bug', example: 'example', quote: 'quote',
}

const DEFAULT_CALLOUT_TITLES = {
  note: '备注', abstract: '摘要', info: '信息', todo: '待办', tip: '提示',
  success: '完成', question: '问题', warning: '注意', failure: '失败',
  danger: '危险', bug: '缺陷', example: '示例', quote: '引用',
}

const DEFAULT_LABELS = {
  copyCode: '复制',
  copiedCode: '已复制',
  copyFailed: '复制失败',
  copyCodeAria: '复制代码',
  copyCodeAriaLanguage: '复制 {language} 代码',
  taskToggle: '切换任务完成状态',
  imageZoom: '放大查看图片',
  missingNote: '未找到笔记：{target}',
  calloutTitles: DEFAULT_CALLOUT_TITLES,
}

const IMAGE_MIME = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,/i

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/\n/g, '&#10;').replace(/\r/g, '&#13;')
}

function iconSvg(name) {
  const body = {
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
    abstract: '<path d="M6 3.5h8l4 4v13H6zM14 3.5V8h4M9 12h6M9 15.5h4"/>',
    todo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
    tip: '<path d="M9 18h6M10 21h4M8.5 15.5a6 6 0 1 1 7 0c-.8.7-1.5 1.5-1.5 2.5h-4c0-1-.7-1.8-1.5-2.5Z"/>',
    success: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16.5 9"/>',
    question: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 4.2 1.8c-.9.7-1.8 1.2-1.8 2.5M12 17h.01"/>',
    warning: '<path d="M12 3 2.8 19.2a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L12 3Z"/><path d="M12 9v4.8M12 17h.01"/>',
    danger: '<path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2L8.2 3Z"/><path d="M12 8v5M12 16.5h.01"/>',
    bug: '<rect x="8" y="7" width="8" height="11" rx="4"/><path d="M9 4.5 10.5 7M15 4.5 13.5 7M4 11h4M16 11h4M4 16h4M16 16h4M12 7v11"/>',
    example: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    quote: '<path d="M10 7H5v6h5v-3c0 3-1.7 4.7-4 5M19 7h-5v6h5v-3c0 3-1.7 4.7-4 5"/>',
  }[name] || '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>'
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
}

/** Split a leading YAML frontmatter block without interpreting the YAML. */
export function splitFrontmatter(content) {
  const text = String(content ?? '').replace(/^\uFEFF/, '')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  if (lines[0]?.trim() !== '---') {
    return { has: false, raw: '', body: text, bodyStartLine: 0, eol, unterminated: false }
  }
  let end = -1
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i])) { end = i; break }
  }
  if (end === -1) {
    return { has: false, raw: '', body: text, bodyStartLine: 0, eol, unterminated: true }
  }
  return {
    has: true,
    raw: lines.slice(1, end).join('\n'),
    body: lines.slice(end + 1).join(eol),
    bodyStartLine: end + 1,
    eol,
    unterminated: false,
  }
}

function unquote(value) {
  const trimmed = String(value ?? '').trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1)
    }
  }
  return trimmed
}

/**
 * A deliberately small, forgiving frontmatter reader for display. It never
 * writes YAML back, so unsupported nesting simply means "not shown".
 */
export function parseFrontmatterProperties(raw) {
  const entries = []
  const lines = String(raw ?? '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line || /^\s/.test(line) || line.startsWith('#')) continue
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line)
    if (!m) continue
    const key = m[1]
    let value = m[2].trim()
    const values = []
    if (value === '' || value === '|' || value === '>' || value.startsWith('#')) {
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j]
        if (next.trim() !== '' && !/^\s/.test(next)) break
        const item = /^\s*-\s+(.*)$/.exec(next)
        if (item) {
          const v = unquote(item[1])
          if (v) values.push(v)
        }
      }
    } else if (value.startsWith('[') && value.endsWith(']')) {
      for (const part of value.slice(1, -1).split(',')) {
        const v = unquote(part)
        if (v) values.push(v)
      }
    } else {
      value = unquote(value)
      if (value) values.push(value)
    }
    if (values.length) entries.push({ key, values })
  }
  return entries
}

function normalizeHeadingText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

/** Hide the title H1 from the body while keeping every line number intact. */
function blankLeadingTitle(body, title) {
  if (!title) return body
  const lines = body.split(/\r?\n/)
  let i = 0
  while (i < lines.length && lines[i].trim() === '') i++
  const m = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i] || '')
  if (!m) return body
  if (normalizeHeadingText(m[1]) !== normalizeHeadingText(title)) return body
  lines[i] = ''
  return lines.join(body.includes('\r\n') ? '\r\n' : '\n')
}

function normalizeLookupKey(value) {
  return String(value ?? '').normalize('NFC').trim().replace(/\.md$/i, '').toLowerCase()
}

/** Resolve [[wikilinks]] by title, file basename, or vault-relative path. */
export function createNoteResolver(notes = []) {
  const byKey = new Map()
  const add = (key, note) => {
    const normalized = normalizeLookupKey(key)
    if (!normalized || byKey.has(normalized)) return
    byKey.set(normalized, note)
  }
  for (const note of notes) {
    if (!note || typeof note.path !== 'string') continue
    add(note.title, note)
    add(note.path, note)
    add(note.path.split('/').pop(), note)
  }
  return (target) => {
    const raw = String(target ?? '')
    const withoutHeading = raw.split('#')[0]
    const keys = [withoutHeading, raw]
    for (const key of keys) {
      const hit = byKey.get(normalizeLookupKey(key))
      if (hit) return hit
    }
    return null
  }
}

/**
 * Turn a Markdown image source into either an external URL or a safe
 * vault-relative path. `..` is resolved lexically and may never leave the root.
 */
export function resolveVaultRelativePath(notePath, rawSrc) {
  let src = String(rawSrc ?? '').trim()
  if (src.startsWith('<') && src.endsWith('>')) src = src.slice(1, -1).trim()
  if (!src || src.startsWith('#')) return ''
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(src) || src.startsWith('//')) return ''
  src = src.split(/[?#]/, 1)[0].replace(/\\/g, '/')
  try { src = decodeURIComponent(src) } catch { /* keep the literal path */ }
  src = src.replace(/\\/g, '/')
  const parts = []
  const base = String(notePath ?? '').replace(/\\/g, '/').split('/').slice(0, -1)
  // GitNote keeps generated attachments in the vault-root `attachments/`
  // folder, even when the note lives in a subfolder.
  const rootAttachment = /^(?:\.\/)?attachments\//i.test(src)
  if (!src.startsWith('/') && !rootAttachment) for (const part of base) if (part) parts.push(part)
  for (const part of src.replace(/^\/+/, '').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return ''
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return parts.join('/')
}

/** Convert an image src to something the browser may load for this note. */
export function resolveImageSource(rawSrc, notePath, attachmentBase = ATTACHMENT_BASE) {
  let src = String(rawSrc ?? '').trim()
  if (src.startsWith('<') && src.endsWith('>')) src = src.slice(1, -1).trim()
  if (!src) return ''
  if (IMAGE_MIME.test(src)) return src
  if (/^https?:\/\//i.test(src)) return src
  if (src.startsWith('//')) return `https:${src}`
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(src)) return ''
  const rel = resolveVaultRelativePath(notePath, src)
  if (!rel) return ''
  return `${attachmentBase}?path=${encodeURIComponent(rel)}`
}

/**
 * Toggle one Markdown task marker by its original (0-based) source line.
 * Blockquote/callout prefixes (`> - [ ]`) are supported, and every untouched
 * line keeps its own original line ending, even in a mixed-EOL file.
 */
export function toggleTaskAtLine(content, lineIndex) {
  if (!Number.isInteger(lineIndex) || lineIndex < 0) return null
  const text = String(content ?? '')
  const lineRe = /([^\r\n]*)(\r\n|\n|\r|$)/g
  let match
  let currentLine = 0
  while ((match = lineRe.exec(text))) {
    if (match[0] === '') break
    if (currentLine === lineIndex) {
      const lineText = match[1]
      // The renderer may put a task marker on the line after a bare list
      // marker (`-` / `1.`), so the list marker is optional here. The line
      // was already identified as a task paragraph by markdown-it.
      const marker = /^((?:\s*>\s*)*\s*(?:(?:[-+*]|\d+[.)])\s+)?\[)([ xX])(\])/.exec(lineText)
      if (!marker) return null
      const toggledLine = `${marker[1]}${marker[2] === ' ' ? 'x' : ' '}${marker[3]}${lineText.slice(marker[0].length)}`
      return text.slice(0, match.index) + toggledLine + text.slice(match.index + lineText.length)
    }
    currentLine++
    if (match[2] === '') break
  }
  return null
}

function parseWikilink(inner) {
  const pipe = inner.indexOf('|')
  const targetPart = (pipe === -1 ? inner : inner.slice(0, pipe)).trim()
  const aliasPart = (pipe === -1 ? '' : inner.slice(pipe + 1)).trim()
  const hash = targetPart.indexOf('#')
  const target = (hash === -1 ? targetPart : targetPart.slice(0, hash)).trim()
  const heading = hash === -1 ? '' : targetPart.slice(hash + 1).trim()
  return { target, heading, alias: aliasPart || targetPart }
}

function addClass(token, className) {
  const current = token.attrGet('class') || ''
  if (!current.split(/\s+/).includes(className)) token.attrJoin('class', className)
}

function wikilinkPlugin(md) {
  md.inline.ruler.before('link', 'wikilink', (state, silent) => {
    const start = state.pos
    if (state.src.charCodeAt(start) !== 0x5B || state.src.charCodeAt(start + 1) !== 0x5B) return false
    const end = state.src.indexOf(']]', start + 2)
    if (end === -1) return false
    const inner = state.src.slice(start + 2, end)
    if (!inner.trim() || inner.includes('\n')) return false
    if (!silent) {
      const token = state.push('wikilink', '', 0)
      token.meta = parseWikilink(inner)
      token.content = inner
    }
    state.pos = end + 2
    return true
  })

  md.renderer.rules.wikilink = (tokens, idx, _options, env) => {
    const meta = tokens[idx].meta
    const labels = env.labels || DEFAULT_LABELS
    const resolved = typeof env.resolveWikilink === 'function' ? env.resolveWikilink(meta.target) : null
    const text = escapeHtml(meta.alias)
    if (!resolved) {
      const message = String(labels.missingNote || DEFAULT_LABELS.missingNote).replace('{target}', meta.target)
      return `<span class="tn-wikilink is-missing" title="${escapeAttr(message)}">${text}</span>`
    }
    const title = meta.heading ? `打开笔记：${resolved.title || meta.target} · ${meta.heading}` : `打开笔记：${resolved.title || meta.target}`
    const headingAttr = meta.heading ? ` data-tn-heading="${escapeAttr(meta.heading)}"` : ''
    return `<a class="tn-wikilink" href="#" data-tn-wikilink="${escapeAttr(resolved.path)}"${headingAttr} title="${escapeAttr(title)}">${text}</a>`
  }
}

function calloutAndTaskPlugin(md) {
  md.core.ruler.after('inline', 'tn_callouts_and_tasks', (state) => {
    const tokens = state.tokens
    const env = state.env || {}
    const labels = env.labels || DEFAULT_LABELS

    for (let i = 0; i < tokens.length; i++) {
      const open = tokens[i]
      if (open.type !== 'blockquote_open') continue
      const paragraphOpen = tokens[i + 1]
      const inline = tokens[i + 2]
      if (!paragraphOpen || paragraphOpen.type !== 'paragraph_open' || !inline || inline.type !== 'inline') continue
      const newline = inline.content.indexOf('\n')
      const firstLine = newline === -1 ? inline.content : inline.content.slice(0, newline)
      // GitNote leaves Obsidian's fold markers (`[!NOTE]-`) as ordinary
      // blockquotes; callouts stay expanded, so only the plain marker matches.
      const match = /^\[!([A-Za-z][\w-]*)\](?:[ \t]+(.*))?$/.exec(firstLine)
      if (!match) continue
      const canonical = CALLOUT_ALIASES[match[1].toLowerCase()] || 'note'
      const titleText = (match[2] || '').trim()
      const titles = labels.calloutTitles || DEFAULT_CALLOUT_TITLES
      const title = titleText || titles[canonical] || DEFAULT_CALLOUT_TITLES[canonical] || canonical

      let depth = 0
      let closeIdx = -1
      for (let j = i; j < tokens.length; j++) {
        if (tokens[j].type === 'blockquote_open') depth++
        else if (tokens[j].type === 'blockquote_close') {
          depth--
          if (depth === 0) { closeIdx = j; break }
        }
      }
      if (closeIdx === -1) continue

      const rest = newline === -1 ? '' : inline.content.slice(newline + 1)
      inline.content = rest
      inline.children = []
      if (rest) md.inline.parse(rest, md, state.env, inline.children)

      open.type = 'callout_open'
      open.tag = 'div'
      open.meta = { type: canonical, title }
      tokens[closeIdx].type = 'callout_close'
      tokens[closeIdx].tag = 'div'

      const titleToken = new state.Token('callout_title', '', 0)
      titleToken.meta = { type: canonical, title }

      if (!rest) {
        // Remove the now-empty paragraph so it does not add vertical gaps.
        tokens.splice(i + 1, 3)
        closeIdx -= 3
        tokens.splice(i + 1, 0, titleToken)
        closeIdx += 1
      } else {
        tokens.splice(i + 1, 0, titleToken)
        closeIdx += 1
      }
      i = closeIdx
    }

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') continue
      if (token.type !== 'list_item_open') continue
      const paragraphOpen = tokens[i + 1]
      const inline = tokens[i + 2]
      if (!paragraphOpen || paragraphOpen.type !== 'paragraph_open' || !inline || inline.type !== 'inline') continue
      const first = inline.children?.[0]
      if (!first || first.type !== 'text') continue
      const match = /^\[([ xX])\](?:\s+|$)/.exec(first.content)
      if (!match) continue
      const checked = match[1].toLowerCase() === 'x'
      first.content = first.content.slice(match[0].length)
      if (!first.content) inline.children.shift()
      const checkbox = new state.Token('task_checkbox', 'input', 0)
      checkbox.meta = {
        checked,
        line: typeof inline.map?.[0] === 'number' ? env.bodyStartLine + inline.map[0] : null,
      }
      inline.children.unshift(checkbox)
      addClass(token, 'tn-task-item')
      for (let j = i - 1; j >= 0; j--) {
        if (tokens[j].type === 'bullet_list_open' || tokens[j].type === 'ordered_list_open') {
          addClass(tokens[j], 'tn-task-list')
          break
        }
      }
    }

    // Images inside a Markdown link must not become nested interactive
    // buttons; the link itself owns the click and keyboard activation.
    for (const token of tokens) {
      if (token.type !== 'inline' || !Array.isArray(token.children)) continue
      let linkDepth = 0
      for (const child of token.children) {
        if (child.type === 'link_open') linkDepth++
        else if (child.type === 'link_close') linkDepth = Math.max(0, linkDepth - 1)
        else if (child.type === 'image') child.meta = { ...(child.meta || {}), tnInLink: linkDepth > 0 }
      }
    }
  })

  md.renderer.rules.callout_open = (tokens, idx) => {
    const meta = tokens[idx].meta || {}
    const type = meta.type || 'note'
    return `<div class="tn-callout tn-callout-${escapeAttr(type)}"><div class="tn-callout-head"><span class="tn-callout-icon">${iconSvg(CALLOUT_ICONS[type] || 'info')}</span><span class="tn-callout-title">${escapeHtml(meta.title || '')}</span></div>`
  }
  md.renderer.rules.callout_close = () => '</div>'
  md.renderer.rules.callout_title = () => ''

  md.renderer.rules.task_checkbox = (tokens, idx, options, env, self) => {
    const meta = tokens[idx].meta || {}
    const labels = env.labels || DEFAULT_LABELS
    const lineAttr = meta.line === null || meta.line === undefined ? '' : ` data-tn-task-line="${Number(meta.line)}"`
    let taskText = ''
    try {
      taskText = self && typeof self.renderInlineAsText === 'function'
        ? self.renderInlineAsText(tokens.slice(idx + 1), options, env)
        : ''
    } catch { /* fall through to the generic label */ }
    if (!taskText) taskText = tokens.slice(idx + 1).map((token) => token.content || '').join('')
    taskText = taskText.replace(/\s+/g, ' ').trim().slice(0, 160)
    const ariaLabel = taskText || labels.taskToggle || DEFAULT_LABELS.taskToggle
    return `<input class="tn-task-checkbox" type="checkbox"${meta.checked ? ' checked' : ''}${lineAttr} aria-label="${escapeAttr(ariaLabel)}">`
  }
}

function createMarkdownRenderer() {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
    breaks: false,
  })
  md.use(markdownItMark)
  md.use(wikilinkPlugin)
  md.use(calloutAndTaskPlugin)

  const defaultImage = md.renderer.rules.image
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const raw = token.attrGet('src') || ''
    const alt = self.renderInlineAsText(token.children || [], options, env)
    const resolved = resolveImageSource(raw, env.notePath || '', env.attachmentBase || ATTACHMENT_BASE)
    if (!resolved) {
      return `<span class="tn-image-missing">${escapeHtml(alt || raw)}</span>`
    }
    token.attrSet('src', resolved)
    token.attrSet('loading', 'lazy')
    token.attrSet('decoding', 'async')
    token.attrSet('referrerpolicy', 'no-referrer')
    token.attrJoin('class', 'tn-rich-img')
    if (!token.meta?.tnInLink) {
      const labels = env.labels || DEFAULT_LABELS
      const zoom = labels.imageZoom || DEFAULT_LABELS.imageZoom
      token.attrSet('tabindex', '0')
      token.attrSet('role', 'button')
      token.attrSet('aria-label', alt ? `${zoom}：${alt}` : zoom)
    }
    return defaultImage(tokens, idx, options, env, self)
  }

  const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = tokens[idx].attrGet('href') || ''
    if (/^https?:\/\//i.test(href)) {
      tokens[idx].attrSet('target', '_blank')
      tokens[idx].attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  md.renderer.rules.table_open = () => '<div class="tn-table-wrap"><table>'
  md.renderer.rules.table_close = () => '</table></div>'

  md.renderer.rules.fence = (tokens, idx, _options, env) => {
    const token = tokens[idx]
    const info = String(token.info || '').trim()
    const language = info.split(/\s+/, 1)[0].toLowerCase()
    const labels = env.labels || DEFAULT_LABELS
    let code
    if (language && hljs.getLanguage(language)) {
      try {
        code = hljs.highlight(token.content, { language, ignoreIllegals: true }).value
      } catch {
        code = escapeHtml(token.content)
      }
    } else {
      code = escapeHtml(token.content)
    }
    const langLabel = language ? escapeHtml(language) : 'text'
    const copyLabel = escapeHtml(labels.copyCode || DEFAULT_LABELS.copyCode)
    const copyAriaTemplate = labels.copyCodeAriaLanguage || DEFAULT_LABELS.copyCodeAriaLanguage || labels.copyCodeAria || DEFAULT_LABELS.copyCodeAria
    const copyAria = escapeAttr(String(copyAriaTemplate).replace('{language}', language || 'text'))
    return `<div class="tn-codeblock"><div class="tn-codeblock-head"><span class="tn-codeblock-lang">${langLabel}</span><button type="button" class="tn-copy-code" data-tn-copy-code aria-label="${copyAria}">${copyLabel}</button></div><pre><code class="hljs${language ? ` language-${escapeAttr(language)}` : ''}">${code}</code></pre></div>`
  }

  return md
}

const md = createMarkdownRenderer()

/**
 * Render a note's current Markdown buffer for the rich reading view.
 * Returns plain data so it can be unit-tested outside the browser.
 */
export function renderRichNote(content, options = {}) {
  const text = String(content ?? '')
  const fm = splitFrontmatter(text)
  const properties = fm.has ? parseFrontmatterProperties(fm.raw) : []
  const labels = { ...DEFAULT_LABELS, ...(options.labels || {}) }
  if (!labels.calloutTitles) labels.calloutTitles = DEFAULT_CALLOUT_TITLES
  const env = {
    ...options,
    labels,
    notePath: options.notePath || '',
    attachmentBase: options.attachmentBase || ATTACHMENT_BASE,
    bodyStartLine: fm.bodyStartLine,
    resolveWikilink: options.resolveWikilink || createNoteResolver(options.notes || []),
  }
  const body = blankLeadingTitle(fm.body, options.title || '')
  let html = ''
  let failed = false
  try {
    html = md.render(body, env)
  } catch {
    failed = true
    html = `<pre class="tn-rich-fallback">${escapeHtml(body)}</pre>`
  }
  return {
    html,
    properties,
    hasFrontmatter: fm.has,
    frontmatterUnterminated: fm.unterminated,
    failed,
  }
}

export const richMarkdownInternals = {
  escapeHtml,
  escapeAttr,
  DEFAULT_LABELS,
  CALLOUT_ALIASES,
}
