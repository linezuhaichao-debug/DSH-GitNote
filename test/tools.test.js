import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { NotesEngine } from '../src/engine.js'
import { registerTools } from '../src/tools.js'

test('registers the six agent tools and drives the shared note operations', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-tools-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const engine = new NotesEngine(resolveConfig({ vaultPath: root, autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const definitions = new Map()
  const ctx = {
    tools: {
      register(definition) {
        assert.equal(definitions.has(definition.name), false)
        definitions.set(definition.name, definition)
        return () => definitions.delete(definition.name)
      },
    },
  }
  const disposers = registerTools(ctx, engine)
  assert.deepEqual([...definitions.keys()].sort(), [
    'tolaria_create', 'tolaria_delete', 'tolaria_list', 'tolaria_read', 'tolaria_sync', 'tolaria_update',
  ])
  for (const name of ['tolaria_list', 'tolaria_read', 'tolaria_create', 'tolaria_update', 'tolaria_delete', 'tolaria_sync']) {
    const definition = definitions.get(name)
    assert.equal(typeof definition.execute, 'function')
    assert.equal(typeof definition.output.render, 'function')
    assert.equal(definition.parameters.type, 'object')
  }
  assert.ok(definitions.get('tolaria_read').guidance.text.includes('tolaria_update'))

  const list = definitions.get('tolaria_list')
  const read = definitions.get('tolaria_read')
  const create = definitions.get('tolaria_create')
  const update = definitions.get('tolaria_update')
  const remove = definitions.get('tolaria_delete')

  assert.match(list.output.render({}, await list.execute({ query: '', limit: 20 }))[0].text, /共 0 篇/)
  const created = await create.execute({ content: '# 工具新增\n\n正文 A\n' })
  assert.equal(created.note.path, '工具新增.md')
  assert.equal(created.syncScheduled, false)
  assert.match(create.output.render({}, created)[0].text, /已创建/)

  const listed = await list.execute({ query: '正文' })
  assert.equal(listed.matched, 1)
  const typed = await create.execute({ content: '---\ntype: 设计理论\n---\n\n# 分类笔记\n\n正文 C\n' })
  const byType = await list.execute({ type: '设计理论' })
  assert.equal(byType.matched, 1)
  assert.equal(byType.notes[0].path, typed.note.path)
  assert.deepEqual(byType.types, [{ type: '设计理论', count: 1 }, { type: null, count: 1 }])
  assert.equal(byType.noteIndex.length, 2)
  const untyped = await list.execute({ type: '' })
  assert.equal(untyped.matched, 1)
  assert.equal(untyped.notes[0].path, created.note.path)
  await assert.rejects(list.execute({ type: 123 }), /type 必须是字符串/)
  await remove.execute({ path: typed.note.path, expectedRevision: typed.note.revision })
  const loaded = await read.execute({ path: created.note.path })
  assert.equal(loaded.revision, created.note.revision)
  assert.match(read.output.render({}, loaded)[0].text, /revision：/)

  const updated = await update.execute({
    path: created.note.path,
    content: '# 工具新增\n\n正文 B\n',
    expectedRevision: loaded.revision,
  })
  assert.equal(updated.changed, true)
  await assert.rejects(
    update.execute({ path: created.note.path, content: '覆盖', expectedRevision: loaded.revision }),
    (error) => error.code === 'revision_conflict',
  )
  await assert.rejects(update.execute({ path: created.note.path, content: 'x' }), /expectedRevision/)

  const deleted = await remove.execute({ path: created.note.path, expectedRevision: updated.note.revision })
  assert.equal(deleted.path, created.note.path)
  assert.match(remove.output.render({}, deleted)[0].text, /已删除/)
  assert.equal((await engine.listNotes()).total, 0)

  for (const dispose of disposers.reverse()) dispose()
  assert.equal(definitions.size, 0)
})
