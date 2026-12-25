import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createNoteResolver,
  parseFrontmatterProperties,
  renderRichNote,
  resolveImageSource,
  resolveVaultRelativePath,
  splitFrontmatter,
  toggleTaskAtLine,
} from '../src/client/rich.js'

const labels = {
  copyCode: '复制',
  copiedCode: '已复制',
  copyCodeAria: '复制代码',
  taskToggle: '切换任务完成状态',
  missingNote: '未找到笔记：{target}',
  calloutTitles: { note: '备注', tip: '提示', warning: '注意' },
}

const sample = `---
type: 设计理论
related_to:
  - "[[另一篇]]"
  - "[[缺失的笔记]]"
_organized: true
---

# 示例标题

**粗体**、==高亮==、~~删除~~、\`行内代码\`，见 [[另一篇|别名]] 与 [[找不到]]。

> [!WARNING] 小心
> 这是一段 **提醒**。

- [ ] 待办一
- [x] 待办二

| 名称 | 数值 |
| --- | ---: |
| 攻击 | 12 |

![示意图](attachments/pic.png)

\`\`\`js
const answer = 42
\`\`\`
`

test('rich renderer turns Markdown into readable HTML without showing raw syntax', () => {
  const note = renderRichNote(sample, {
    notePath: '示例标题.md',
    title: '示例标题',
    notes: [{ path: '另一篇.md', title: '另一篇' }],
    labels,
  })
  assert.equal(note.failed, false)
  assert.equal(note.hasFrontmatter, true)
  assert.match(note.html, /<strong>粗体<\/strong>/)
  assert.match(note.html, /<mark>高亮<\/mark>/)
  assert.match(note.html, /<s>删除<\/s>/)
  assert.match(note.html, /<code>行内代码<\/code>/)
  assert.match(note.html, /class="tn-wikilink"[^>]*data-tn-wikilink="另一篇\.md"/)
  assert.match(note.html, /class="tn-wikilink is-missing"[^>]*>找不到</)
  assert.match(note.html, /class="tn-callout tn-callout-warning"/)
  assert.match(note.html, /小心/)
  assert.match(note.html, /这是一段 <strong>提醒<\/strong>/)
  assert.match(note.html, /class="tn-task-checkbox"[^>]*type="checkbox"/)
  assert.match(note.html, /data-tn-task-line="15"/)
  assert.match(note.html, /<div class="tn-table-wrap"><table>/)
  assert.match(note.html, /<th>名称<\/th>/)
  assert.match(note.html, /src="\/api\/game-notes\/attachment\?path=attachments%2Fpic\.png"/)
  assert.match(note.html, /loading="lazy"/)
  assert.match(note.html, /class="tn-codeblock"/)
  assert.match(note.html, /hljs-keyword/)
  assert.match(note.html, /data-tn-copy-code/)
  assert.match(note.html, /aria-label="复制 js 代码"/)
  // The title H1 is shown by the editor chrome; it is not duplicated in the body.
  assert.doesNotMatch(note.html, /<h1>/)
  assert.doesNotMatch(note.html, /\*\*粗体\*\*/)
  assert.deepEqual(note.properties.map((entry) => entry.key), ['type', 'related_to', '_organized'])
  assert.deepEqual(note.properties[1].values, ['[[另一篇]]', '[[缺失的笔记]]'])
  const folded = renderRichNote('> [!NOTE]- 折叠标记\n> 仍按普通引用显示', { notePath: 'x.md', title: '' })
  assert.doesNotMatch(folded.html, /tn-callout/)
  assert.match(folded.html, /<blockquote>/)
})

test('renderer keeps a non-matching H1 and tolerates missing frontmatter', () => {
  const note = renderRichNote('# 另一个标题\n\n正文', { title: '示例标题', notePath: 'x.md' })
  assert.match(note.html, /<h1>另一个标题<\/h1>/)
  assert.equal(note.hasFrontmatter, false)
  assert.deepEqual(note.properties, [])
})

test('raw HTML is escaped and unsafe link protocols are not emitted as hrefs', () => {
  const note = renderRichNote('<script>alert(1)</script>\n\n[bad](javascript:alert(1))\n\n[ok](https://example.com)', {
    notePath: 'x.md',
    title: '',
  })
  assert.doesNotMatch(note.html, /<script>/)
  assert.match(note.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(note.html, /href="javascript:/)
  assert.match(note.html, /href="https:\/\/example\.com"/)
  assert.match(note.html, /target="_blank"/)
  assert.match(note.html, /rel="noopener noreferrer"/)
})

test('image sources resolve relative to the note and reject vault escapes', () => {
  assert.equal(resolveVaultRelativePath('根目录.md', 'attachments/a.png'), 'attachments/a.png')
  assert.equal(resolveVaultRelativePath('notes/sub/note.md', '../attachments/a.png'), 'notes/attachments/a.png')
  assert.equal(resolveVaultRelativePath('notes/sub/note.md', 'attachments/a.png'), 'attachments/a.png')
  assert.equal(resolveVaultRelativePath('根目录.md', '/attachments/a%20b.png'), 'attachments/a b.png')
  assert.equal(resolveVaultRelativePath('根目录.md', '../outside.png'), '')
  assert.equal(resolveImageSource('attachments/a.png', '根目录.md'), '/api/game-notes/attachment?path=attachments%2Fa.png')
  assert.equal(resolveImageSource('https://example.com/a.png', '根目录.md'), 'https://example.com/a.png')
  assert.equal(resolveImageSource('javascript:alert(1)', '根目录.md'), '')
  assert.equal(resolveImageSource('data:image/png;base64,AAAA', '根目录.md'), 'data:image/png;base64,AAAA')
  const note = renderRichNote('![坏图](../outside.png)', { notePath: '根目录.md', title: '' })
  assert.match(note.html, /class="tn-image-missing"/)
  assert.doesNotMatch(note.html, /<img/)
})

test('wikilinks resolve by title, basename and path; missing targets stay non-clickable', () => {
  const notes = [
    { path: 'folder/目标文件.md', title: '目标标题' },
    { path: '另一篇.md', title: '另一篇' },
  ]
  const resolve = createNoteResolver(notes)
  assert.equal(resolve('目标标题').path, 'folder/目标文件.md')
  assert.equal(resolve('目标文件').path, 'folder/目标文件.md')
  assert.equal(resolve('folder/目标文件').path, 'folder/目标文件.md')
  assert.equal(resolve('目标标题#小节').path, 'folder/目标文件.md')
  assert.equal(resolve('不存在'), null)
  const note = renderRichNote('[[目标标题|看这里]]', { notePath: 'x.md', title: '', resolveWikilink: resolve })
  assert.match(note.html, /data-tn-wikilink="folder\/目标文件\.md"/)
  assert.match(note.html, />看这里</)
})

test('frontmatter parsing is display-only and forgiving', () => {
  const parsed = parseFrontmatterProperties('type: 设计理论\ntags: [a, b]\nrelated_to:\n  - "[[x]]"\n  - [[y]]\n_icon: code\nempty:\n')
  assert.deepEqual(parsed, [
    { key: 'type', values: ['设计理论'] },
    { key: 'tags', values: ['a', 'b'] },
    { key: 'related_to', values: ['[[x]]', '[[y]]'] },
    { key: '_icon', values: ['code'] },
  ])
  const fm = splitFrontmatter('---\na: b\n---\nbody\n')
  assert.equal(fm.has, true)
  assert.equal(fm.bodyStartLine, 3)
  assert.equal(fm.body, 'body\n')
  assert.equal(splitFrontmatter('---\nno close\n').unterminated, true)
})

test('task checkbox toggles exactly its own source line and preserves line endings', () => {
  const content = '---\ntype: x\n---\n\n# 标题\n\n- [ ] 一\n- [x] 二\n\n```md\n- [ ] 代码里的不是任务\n```\n'
  const note = renderRichNote(content, { notePath: 'x.md', title: '标题' })
  const lines = [...note.html.matchAll(/data-tn-task-line="(\d+)"/g)].map((m) => Number(m[1]))
  assert.deepEqual(lines, [6, 7])
  const toggled = toggleTaskAtLine(content, lines[0])
  assert.match(toggled, /- \[x\] 一\n- \[x\] 二/)
  assert.match(toggled, /- \[ \] 代码里的不是任务/)
  assert.equal(toggleTaskAtLine(content, 0), null)
  const crlf = '# t\r\n\r\n- [ ] a\r\n'
  const changed = toggleTaskAtLine(crlf, 2)
  assert.equal(changed, '# t\r\n\r\n- [x] a\r\n')
  const second = renderRichNote(toggled, { notePath: 'x.md', title: '标题' })
  assert.match(second.html, /checked data-tn-task-line="6"/)
  assert.match(second.html, /data-tn-task-line="7"/)

  // Tasks inside callouts/blockquotes keep their `> ` prefix when toggled.
  const quoted = '> [!TODO]\n> - [ ] 引用里的任务\n> - [x] 另一个任务\n'
  const quotedNote = renderRichNote(quoted, { notePath: 'x.md', title: '' })
  assert.match(quotedNote.html, /class="tn-callout tn-callout-todo"/)
  const quotedLines = [...quotedNote.html.matchAll(/data-tn-task-line="(\d+)"/g)].map((m) => Number(m[1]))
  assert.deepEqual(quotedLines, [1, 2])
  const quotedToggle = toggleTaskAtLine(quoted, quotedLines[0])
  assert.equal(quotedToggle, '> [!TODO]\n> - [x] 引用里的任务\n> - [x] 另一个任务\n')
  assert.equal(toggleTaskAtLine(quoted, 0), null)

  // Mixed line endings in a file are preserved byte-for-byte outside the marker.
  const mixed = '# t\r\n\r\n- [ ] a\n- [x] b\r\n'
  assert.equal(toggleTaskAtLine(mixed, 2), '# t\r\n\r\n- [x] a\n- [x] b\r\n')

  // markdown-it accepts the list marker on one line and the task marker on
  // the next; those rendered checkboxes must stay actionable too.
  for (const [source, expected] of [
    ['-\n  [ ] a\n', '-\n  [x] a\n'],
    ['1.\n   [ ] a\n', '1.\n   [x] a\n'],
    ['> -\n>   [ ] a\n', '> -\n>   [x] a\n'],
  ]) {
    const rendered = renderRichNote(source, { notePath: 'x.md', title: '' })
    const line = Number(/data-tn-task-line="(\d+)"/.exec(rendered.html)?.[1])
    assert.ok(Number.isInteger(line), `task should render for ${JSON.stringify(source)}`)
    assert.equal(toggleTaskAtLine(source, line), expected)
  }
})
