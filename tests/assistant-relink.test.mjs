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
    agents: [{ id: 'antigravity', name: 'Antigravity CLI' }, { id: 'codex', name: 'Codex' },
      { id: 'opencode', name: 'OpenCode' }], timeouts: [30, 60, 120],
    check: async c => { checks.push(c); return probe(c) },
    run: () => assert.fail('a location check must not send a task'),
  } })
  const request = { id: old.id, agentId: old.agentId, botId: 'blue', executable: join(root, 'new location', 'agy'),
    expectedExecutable: old.executable, confirmed: true }
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  const repair = (args, signal) => command('cli-relink', { ...request, ...args }, signal)
  return { checks, command, old, request, read, repair }
}

test('relink changes one program location after confirmation and retains all roles and settings', async t => {
  const { checks, read, old, request, repair } = setup(t)
  const before = read()
  await assert.rejects(repair({ confirmed: false }), /确认/)
  await assert.rejects(repair({ agentId: 'codex' }), /变更/)
  await assert.rejects(repair({ botId: null }), /变更/)
  await assert.rejects(repair({ botId: undefined }), /变更/)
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

test('relink still supports a saved connection without a Bot', async t => {
  const { repair, read, request } = setup(t)
  await repair({ id: 'b', botId: null })
  assert.equal(read().cliConnections[1].executable, request.executable)
})

test('rebinding before confirmation or during lookup cannot replace either automatic program', async t => {
  const pending = Promise.withResolvers()
  const { command, repair, read, request, checks } = setup(t, () => pending.promise)
  const save = async agentId => (await command('cli-save', { agentId, name: 'Studio' })).connection
  const a = await save('codex')
  const b = await save('opencode')
  const { bot } = await command('bot', { kind: 'cli', connectionId: a.id, nickname: 'Writer' })
  const { bot: reviewer } = await command('bot', { kind: 'cli', connectionId: b.id, nickname: 'Reviewer' })
  const selected = { id: a.id, agentId: a.agentId, botId: bot.id, expectedExecutable: '',
    executable: join(request.executable, 'codex') }
  const before = read().cliConnections
  const inFlight = repair(selected)
  await command('bot', { ...bot, connectionId: b.id })
  pending.resolve({ status: 'available' })
  await assert.rejects(inFlight, /变更/)
  await assert.rejects(repair(selected), /变更/)
  await assert.rejects(repair({ ...selected, id: b.id }), /变更/)
  assert.equal(checks.length, 1)
  assert.deepEqual(read().cliConnections, before)
  const { bots } = await command('list')
  const shared = bots.find(item => item.id === reviewer.id)
  assert.equal(shared.connectionId, b.id)
  assert.equal(shared.agentId, 'opencode')
})

test('a program probe rejects a mismatched selection and a connection changed during lookup', async t => {
  const pending = Promise.withResolvers()
  const { command, old, checks } = setup(t, () => pending.promise)
  const selected = { id: old.id, agentId: old.agentId, expectedExecutable: old.executable }
  const inFlight = command('cli-check', selected)
  await command('cli-save', { ...old, executable: '' })
  pending.resolve({ status: 'missing' })
  await assert.rejects(inFlight, /变更/)
  await assert.rejects(command('cli-check', selected), /变更/)
  assert.deepEqual(checks, [old])
})
