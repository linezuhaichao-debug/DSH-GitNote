import assert from 'node:assert/strict'
import test from 'node:test'
import { watchHostPresence } from '../src/client/presence.js'

function nextStatus(statuses) {
  return async () => {
    const next = statuses.shift()
    if (next instanceof Error) throw next
    return next
  }
}

test('two consecutive 404 probes withdraw an orphaned client registration exactly once', async () => {
  const statuses = [404, 404, 404]
  let probes = 0
  let absent = 0
  const watcher = watchHostPresence({
    intervalMs: 1_000_000,
    probe: async () => { probes++; return nextStatus(statuses)() },
    onAbsent: () => { absent++ },
  })
  try {
    assert.equal(await watcher.check(), false)
    assert.equal(absent, 0)
    assert.equal(await watcher.check(), true)
    assert.equal(absent, 1)
    await watcher.check()
    assert.equal(absent, 1)
    assert.equal(probes, 2)
  } finally {
    watcher.stop()
  }
})

test('a successful probe resets the absence streak so plugin reloads are safe', async () => {
  const statuses = [404, 200, 404, 404]
  let absent = 0
  const watcher = watchHostPresence({
    intervalMs: 1_000_000,
    probe: nextStatus(statuses),
    onAbsent: () => { absent++ },
  })
  try {
    for (let i = 0; i < 3; i++) assert.equal(await watcher.check(), false)
    assert.equal(absent, 0)
    assert.equal(await watcher.check(), true)
    assert.equal(absent, 1)
  } finally {
    watcher.stop()
  }
})

test('network failures and non-404 statuses never remove the client UI', async () => {
  const statuses = [new Error('offline'), 500, 401, 403, 503, undefined, 404, 404]
  let absent = 0
  const watcher = watchHostPresence({
    intervalMs: 1_000_000,
    probe: nextStatus(statuses),
    onAbsent: () => { absent++ },
  })
  try {
    for (let i = 0; i < 6; i++) assert.equal(await watcher.check(), false)
    assert.equal(absent, 0)
    assert.equal(await watcher.check(), false)
    assert.equal(await watcher.check(), true)
    assert.equal(absent, 1)
  } finally {
    watcher.stop()
  }
})
