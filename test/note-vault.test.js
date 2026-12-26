import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { NoteVault, extractTitle, normalizeNotePath, slugifyTitle } from '../src/note-vault.js'

async function tempVault(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-vault-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return { root, vault: new NoteVault({ vaultPath: root }) }
}

test('extractTitle: first H1 outside frontmatter and code fences', () => {
  const content = [
    '---',
    'type: Note',
    'status: Active',
    '---',
    '',
    '```md',
    '# 这不是标题',
    '```',
    '',
    '# 真正的标题',
    '',
    '正文',
  ].join('\n')
  assert.equal(extractTitle(content, 'fallback'), '真正的标题')
  assert.equal(extractTitle('# 唯一的标题\n\n正文'), '唯一的标题')
  assert.equal(extractTitle('没有标题的正文', '文件名'), '文件名')
})

test('path normalization is vault-relative and rejects traversal', () => {
  assert.equal(normalizeNotePath('notes\\spring'), 'notes/spring.md')
  assert.equal(normalizeNotePath('./ok.md'), 'ok.md')
  assert.equal(normalizeNotePath('已存在.MD'), '已存在.MD')
  assert.throws(() => normalizeNotePath('../outside.md'), (error) => error.code === 'invalid_path')
  assert.throws(() => normalizeNotePath('C:\\outside.md'), (error) => error.code === 'invalid_path')
  assert.throws(() => normalizeNotePath('/outside.md'), (error) => error.code === 'invalid_path')
  assert.throws(() => normalizeNotePath('bad:name.md'), (error) => error.code === 'invalid_path')
  assert.throws(() => normalizeNotePath('plain', { appendExtension: false }), (error) => error.code === 'invalid_path')
  assert.equal(slugifyTitle('如何用 AI 制作真正的像素风游戏？'), '如何用-ai-制作真正的像素风游戏')
  assert.equal(slugifyTitle('  3D 角色模型（提示词）  '), '3d-角色模型-提示词')
  assert.notEqual(slugifyTitle('   '), '')
})

test('create, list, search, read, update and delete a note', async (t) => {
  const { root, vault } = await tempVault(t)
  const events = []
  vault.onChange = (event) => events.push(event.action)

  const created = await vault.createNote({ content: '# 第一篇笔记！\n\n苹果 和 香蕉\n' })
  assert.equal(created.path, '第一篇笔记.md')
  assert.equal(created.title, '第一篇笔记！')
  assert.equal(created.changed, undefined)
  assert.equal(events.at(-1), 'create')
  assert.ok(created.revision.length === 64)

  const listed = await vault.listNotes()
  assert.equal(listed.total, 1)
  assert.equal(listed.matched, 1)
  assert.equal(listed.notes[0].path, created.path)
  assert.equal(listed.notes[0].content, undefined)
  assert.match(listed.notes[0].excerpt, /苹果/)

  const search = await vault.listNotes({ query: '苹果 香蕉' })
  assert.equal(search.matched, 1)
  assert.equal((await vault.listNotes({ query: '不存在词' })).matched, 0)

  const read = await vault.getNote(created.path)
  assert.equal(read.content, created.content)
  assert.equal(read.revision, created.revision)

  const next = await vault.updateNote({
    path: created.path,
    content: '# 第一篇笔记！\n\n新的正文\n',
    expectedRevision: read.revision,
  })
  assert.equal(next.changed, true)
  assert.notEqual(next.revision, read.revision)
  assert.equal(events.at(-1), 'update')

  await assert.rejects(
    vault.updateNote({ path: created.path, content: '旧 revision 的覆盖', expectedRevision: read.revision }),
    (error) => error.code === 'revision_conflict' && error.details.currentRevision === next.revision,
  )
  assert.equal((await vault.getNote(created.path)).content, next.content)

  await assert.rejects(
    vault.deleteNote({ path: created.path, expectedRevision: read.revision }),
    (error) => error.code === 'revision_conflict',
  )
  const deleted = await vault.deleteNote({ path: created.path, expectedRevision: next.revision })
  assert.equal(deleted.path, created.path)
  await assert.rejects(vault.getNote(created.path), (error) => error.code === 'not_found')
  assert.equal((await vault.listNotes()).total, 0)
  assert.deepEqual(events, ['create', 'update', 'delete'])
  await fs.access(root)
})

test('listNotes filters by frontmatter type and returns stable type facets', async (t) => {
  const { vault } = await tempVault(t)
  await vault.createNote({ path: 'design-a.md', content: '---\ntype: 设计理论\n---\n\n# 设计 A\n\n苹果\n' })
  await vault.createNote({ path: 'design-b.md', content: '---\ntype: 设计理论\n---\n\n# 设计 B\n\n香蕉\n' })
  await vault.createNote({ path: 'tech.md', content: '---\ntype: 技术笔记\n---\n\n# 技术笔记\n\n苹果\n' })
  await vault.createNote({ path: 'untyped.md', content: '# 无类型\n\n苹果\n' })

  const all = await vault.listNotes()
  assert.equal(all.total, 4)
  assert.equal(all.matched, 4)
  assert.equal(all.type, null)
  assert.deepEqual(all.types, [
    { type: '设计理论', count: 2 },
    { type: '技术笔记', count: 1 },
    { type: null, count: 1 },
  ])
  assert.deepEqual(all.noteIndex.map((note) => note.path).sort(), ['design-a.md', 'design-b.md', 'tech.md', 'untyped.md'])
  assert.deepEqual(Object.keys(all.noteIndex[0]).sort(), ['path', 'title'])

  const design = await vault.listNotes({ type: '设计理论' })
  assert.equal(design.total, 4)
  assert.equal(design.matched, 2)
  assert.equal(design.type, '设计理论')
  assert.deepEqual(design.notes.map((note) => note.title).sort(), ['设计 A', '设计 B'])
  assert.deepEqual(design.types, all.types)
  assert.deepEqual(design.noteIndex, all.noteIndex)

  const designApple = await vault.listNotes({ type: '设计理论', query: '苹果' })
  assert.equal(designApple.matched, 1)
  assert.equal(designApple.notes[0].title, '设计 A')
  assert.equal(designApple.noteIndex.length, 4)

  const untyped = await vault.listNotes({ type: '' })
  assert.equal(untyped.type, '')
  assert.equal(untyped.matched, 1)
  assert.equal(untyped.notes[0].title, '无类型')

  const missingType = await vault.listNotes({ type: '不存在' })
  assert.equal(missingType.matched, 0)
  assert.equal(missingType.total, 4)
  assert.equal(missingType.notes.length, 0)
  assert.equal(missingType.types.length, 3)

  const page = await vault.listNotes({ type: '设计理论', limit: 1 })
  assert.equal(page.matched, 2)
  assert.equal(page.notes.length, 1)
  await assert.rejects(vault.listNotes({ type: 123 }), (error) => error.code === 'invalid_input')
})

test('generated names avoid collisions and respect GitNote/Windows conventions', async (t) => {
  const { vault } = await tempVault(t)
  const a = await vault.createNote({ content: '# Same title\n\nA\n' })
  const b = await vault.createNote({ content: '# Same title\n\nB\n' })
  assert.equal(a.path, 'same-title.md')
  assert.equal(b.path, 'same-title-2.md')
  assert.equal((await vault.listNotes()).total, 2)

  await assert.rejects(
    vault.createNote({ content: '# duplicate\n', path: 'same-title.md' }),
    (error) => error.code === 'already_exists' || error.code === 'invalid_path',
  )
  await assert.rejects(
    vault.createNote({ content: '# guidance\n', path: 'AGENTS.md' }),
    (error) => error.code === 'reserved',
  )
  await assert.rejects(
    vault.createNote({ content: '# outside\n', path: '../outside.md' }),
    (error) => error.code === 'invalid_path',
  )
})

test('notes in nested folders are managed; guidance, attachments and hidden files are not', async (t) => {
  const { root, vault } = await tempVault(t)
  await fs.mkdir(path.join(root, 'notes'))
  await fs.mkdir(path.join(root, 'attachments'))
  await fs.writeFile(path.join(root, 'notes', 'nested.md'), '# 嵌套笔记\n\n内容', 'utf8')
  await fs.writeFile(path.join(root, 'AGENTS.md'), '# 指引\n', 'utf8')
  await fs.writeFile(path.join(root, 'attachments', 'other.md'), '# 附件目录里的 md\n', 'utf8')
  await fs.writeFile(path.join(root, '.hidden.md'), '# 隐藏\n', 'utf8')
  await fs.writeFile(path.join(root, 'ignore.txt'), '不是笔记', 'utf8')

  const listed = await vault.listNotes()
  assert.deepEqual(listed.notes.map((n) => n.path), ['notes/nested.md'])
  assert.equal(listed.total, 1)
  const nested = await vault.getNote('notes/nested.md')
  assert.equal(nested.title, '嵌套笔记')
  await assert.rejects(vault.getNote('AGENTS.md'), (error) => error.code === 'reserved')

  const created = await vault.createNote({ content: '# 子目录新增\n\n正文', path: 'notes/new-note' })
  assert.equal(created.path, 'notes/new-note.md')
  await assert.rejects(
    vault.createNote({ content: '# 不存在目录\n', path: 'missing/new.md' }),
    (error) => error.code === 'invalid_path',
  )
})

test('updates that do not change bytes are no-ops', async (t) => {
  const { vault } = await tempVault(t)
  const created = await vault.createNote({ content: '# Same\n\n正文\n' })
  const same = await vault.updateNote({
    path: created.path,
    content: created.content,
    expectedRevision: created.revision,
  })
  assert.equal(same.changed, false)
  assert.equal(same.revision, created.revision)
})
