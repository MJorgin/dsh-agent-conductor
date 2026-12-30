import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

function setup(t, probe = () => ({ status: 'available' })) {
  const root = mkdtempSync(join(tmpdir(), 'commander-relink-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const file = join(root, 'groups.json')
  const old = { id: 'a', name: 'Studio', agentId: 'antigravity', executable: join(root, 'old'), timeoutMinutes: 120, model: 'custom', effort: 'high' }
  const state = { cliConnections: [old, { ...old, id: 'b' }], projects: {}, rooms: [], directs: [],
    bots: [{ id: 'blue', kind: 'cli', connectionId: old.id, nickname: 'Blue' }] }
  writeFileSync(file, JSON.stringify(state))
  const checks = []
  const { command } = createNativeGroups({ file, cli: {
    agents: [{ id: 'antigravity', name: 'Antigravity CLI' }], timeouts: [30, 60, 120],
    check: async c => { checks.push(c); return probe(c) },
    run: () => assert.fail('a location check must not send a task'),
  } })
  const request = { id: old.id, executable: join(root, 'new location', 'agy'), expectedExecutable: old.executable, confirmed: true }
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  const repair = (args, signal) => command('cli-relink', { ...request, ...args }, signal)
  return { checks, command, old, request, read, repair }
}

test('relink changes one program location after confirmation and retains all roles and settings', async t => {
  const { checks, read, old, request, repair } = setup(t)
  const before = read()
  await assert.rejects(repair({ confirmed: false }), /确认/)
  await assert.rejects(repair({ expectedExecutable: '' }), /变更/)
  await assert.rejects(repair({ executable: 'relative' }), /绝对路径/)
  assert.deepEqual(checks, [])
  const expected = { ...old, executable: request.executable }
  assert.deepEqual((await repair({ model: 'ignored' })).connection, expected)
  assert.deepEqual(checks, [expected])
  assert.deepEqual(read(), { ...before, cliConnections: [expected, before.cliConnections[1]] })
  await assert.rejects(repair(), /变更/)
})

test('relink never writes a missing program, a cancelled request or a stale selection', async t => {
  const pending = Promise.withResolvers()
  const { checks, read, old, request, repair, command } = setup(t, c =>
    c.executable.endsWith('missing') ? { status: 'missing' } : pending.promise)
  const before = read()
  await assert.rejects(repair({ executable: request.executable + '-missing' }), /没有找到/)
  const controller = new AbortController()
  const cancelled = repair({}, controller.signal)
  controller.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.deepEqual(read(), before)
  const stale = repair()
  const current = { ...old, executable: old.executable + '-other' }
  await command('cli-save', current)
  pending.resolve({ status: 'available' })
  await assert.rejects(stale, /变更/)
  assert.equal(checks.length, 3)
  assert.deepEqual(read().cliConnections[0], current)
})
