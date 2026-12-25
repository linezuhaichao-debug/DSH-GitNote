import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { NotesEngine } from '../src/engine.js'
import { HTTP_HEADER, HTTP_PREFIX, createTolariaHttpHandler } from '../src/http.js'

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return `http://127.0.0.1:${address.port}`
}

test('authenticated HTTP API shares the same note operations as the tools', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tolaria-notes-http-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const engine = new NotesEngine(resolveConfig({ vaultPath: root, autoSync: false, watchVault: false, syncOnStart: false }))
  t.after(() => engine.dispose())
  const handler = createTolariaHttpHandler(engine)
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
