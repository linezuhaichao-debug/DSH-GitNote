import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { NotesEngine } from '../src/engine.js'
import { HTTP_HEADER, HTTP_PREFIX, createGitNoteHttpHandler } from '../src/http.js'

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return `http://127.0.0.1:${address.port}`
}

test('authenticated HTTP API shares the same note operations as the tools', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-http-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const engine = new NotesEngine(resolveConfig({ vaultPath: root, autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const handler = createGitNoteHttpHandler(engine)
  const ownerServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'owner' } }))
  const guestServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'guest' } }))
  t.after(() => new Promise((resolve) => ownerServer.close(resolve)))
  t.after(() => new Promise((resolve) => guestServer.close(resolve)))
  const base = await listen(ownerServer)
  const guestBase = await listen(guestServer)
  const h = { [HTTP_HEADER]: '1' }
  const jsonHeaders = { ...h, 'content-type': 'application/json' }

  const noHeader = await fetch(`${base}${HTTP_PREFIX}/status`)
  assert.equal(noHeader.status, 403)
  const guest = await fetch(`${guestBase}${HTTP_PREFIX}/status`, { headers: h })
  assert.equal(guest.status, 403)
  const status = await fetch(`${base}${HTTP_PREFIX}/status`, { headers: h })
  assert.equal(status.status, 200)
  assert.equal((await status.json()).ok, true)

  const createdResponse = await fetch(`${base}${HTTP_PREFIX}/create`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ content: '# 网页笔记\n\n第一版\n' }),
  })
  assert.equal(createdResponse.status, 200)
  const created = await createdResponse.json()
  assert.equal(created.note.path, '网页笔记.md')
  assert.equal(created.status.enabled, false)

  const list = await (await fetch(`${base}${HTTP_PREFIX}/notes?query=${encodeURIComponent('第一版')}`, { headers: h })).json()
  assert.equal(list.matched, 1)
  assert.equal(list.notes[0].path, created.note.path)
  const one = await (await fetch(`${base}${HTTP_PREFIX}/note?path=${encodeURIComponent(created.note.path)}`, { headers: h })).json()
  assert.equal(one.note.content, '# 网页笔记\n\n第一版\n')

  const updatedResponse = await fetch(`${base}${HTTP_PREFIX}/update`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ path: one.note.path, content: '# 网页笔记\n\n第二版\n', expectedRevision: one.note.revision }),
  })
  const updated = await updatedResponse.json()
  assert.equal(updatedResponse.status, 200)
  assert.equal(updated.changed, true)
  assert.notEqual(updated.note.revision, one.note.revision)

  const conflictResponse = await fetch(`${base}${HTTP_PREFIX}/update`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ path: one.note.path, content: '冲突', expectedRevision: one.note.revision }),
  })
  assert.equal(conflictResponse.status, 409)
  const conflict = await conflictResponse.json()
  assert.equal(conflict.error.code, 'revision_conflict')
  assert.equal(conflict.error.details.currentRevision, updated.note.revision)

  const missingHeader = await fetch(`${base}${HTTP_PREFIX}/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: '# 不应成功' }),
  })
  assert.equal(missingHeader.status, 403)
  const traversal = await fetch(`${base}${HTTP_PREFIX}/note?path=${encodeURIComponent('../outside.md')}`, { headers: h })
  assert.equal(traversal.status, 400)

  const deletedResponse = await fetch(`${base}${HTTP_PREFIX}/delete`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ path: updated.note.path, expectedRevision: updated.note.revision }),
  })
  assert.equal(deletedResponse.status, 200)
  assert.equal((await deletedResponse.json()).deletion.path, updated.note.path)
  assert.equal((await engine.listNotes()).total, 0)
})

test('HTTP /notes supports type filters and returns type facets', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-http-types-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const engine = new NotesEngine(resolveConfig({ vaultPath: root, autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const handler = createGitNoteHttpHandler(engine)
  const ownerServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'owner' } }))
  t.after(() => new Promise((resolve) => ownerServer.close(resolve)))
  const base = await listen(ownerServer)
  const headers = { [HTTP_HEADER]: '1' }
  const listUrl = `${base}${HTTP_PREFIX}/notes`

  await engine.createNote({ path: 'a.md', content: '---\ntype: 设计理论\n---\n\n# A\n' })
  await engine.createNote({ path: 'b.md', content: '---\ntype: 设计理论\n---\n\n# B\n' })
  await engine.createNote({ path: 'c.md', content: '# C\n' })

  const all = await (await fetch(listUrl, { headers })).json()
  assert.equal(all.total, 3)
  assert.equal(all.matched, 3)
  assert.equal(all.type, null)
  assert.deepEqual(all.types, [{ type: '设计理论', count: 2 }, { type: null, count: 1 }])

  const typed = await (await fetch(`${listUrl}?type=${encodeURIComponent('设计理论')}`, { headers })).json()
  assert.equal(typed.type, '设计理论')
  assert.equal(typed.matched, 2)
  assert.deepEqual(typed.notes.map((note) => note.path).sort(), ['a.md', 'b.md'])
  assert.deepEqual(typed.types, all.types)
  assert.deepEqual(typed.noteIndex, all.noteIndex)
  assert.ok(typed.noteIndex.some((note) => note.path === 'c.md'), 'noteIndex keeps notes outside the filtered page')

  const untyped = await (await fetch(`${listUrl}?type=`, { headers })).json()
  assert.equal(untyped.type, '')
  assert.equal(untyped.matched, 1)
  assert.equal(untyped.notes[0].path, 'c.md')

  const combined = await (await fetch(
    `${listUrl}?type=${encodeURIComponent('设计理论')}&query=${encodeURIComponent('B')}`,
    { headers },
  )).json()
  assert.equal(combined.matched, 1)
  assert.equal(combined.notes[0].path, 'b.md')

  const noHeader = await fetch(`${listUrl}?type=${encodeURIComponent('设计理论')}`)
  assert.equal(noHeader.status, 403)
})

test('attachment endpoint serves owner-only images with type and ETag checks', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-gitnote-notes-attachment-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'attachments'), { recursive: true })
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02])
  await fs.writeFile(path.join(root, 'attachments', '图 片.png'), bytes)
  await fs.writeFile(path.join(root, 'attachments', 'note.txt'), 'not an image', 'utf8')
  await fs.mkdir(path.join(root, '.hidden'), { recursive: true })
  await fs.writeFile(path.join(root, '.hidden', 'secret.png'), bytes)
  const engine = new NotesEngine(resolveConfig({ vaultPath: root, autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const handler = createGitNoteHttpHandler(engine)
  const ownerServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'owner' } }))
  const guestServer = http.createServer((req, res) => void handler(req, res, { principal: { kind: 'guest' } }))
  t.after(() => new Promise((resolve) => ownerServer.close(resolve)))
  t.after(() => new Promise((resolve) => guestServer.close(resolve)))
  const base = await listen(ownerServer)
  const guestBase = await listen(guestServer)
  const attachmentUrl = (name) => `${base}${HTTP_PREFIX}/attachment?path=${encodeURIComponent(name)}`

  const image = await fetch(attachmentUrl('attachments/图 片.png'))
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff')
  assert.match(image.headers.get('cache-control'), /private/)
  const etag = image.headers.get('etag')
  assert.ok(etag)
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes)

  const notModified = await fetch(attachmentUrl('attachments/图 片.png'), { headers: { 'if-none-match': etag } })
  assert.equal(notModified.status, 304)
  assert.equal((await notModified.arrayBuffer()).byteLength, 0)

  const guest = await fetch(`${guestBase}${HTTP_PREFIX}/attachment?path=${encodeURIComponent('attachments/图 片.png')}`)
  assert.equal(guest.status, 403)
  const traversal = await fetch(attachmentUrl('../outside.png'))
  assert.equal(traversal.status, 400)
  const absolute = await fetch(attachmentUrl('C:/outside.png'))
  assert.equal(absolute.status, 400)
  const notImage = await fetch(attachmentUrl('attachments/note.txt'))
  assert.equal(notImage.status, 415)
  const hidden = await fetch(attachmentUrl('.hidden/secret.png'))
  assert.equal(hidden.status, 400)
  const missing = await fetch(attachmentUrl('attachments/missing.png'))
  assert.equal(missing.status, 404)
})
