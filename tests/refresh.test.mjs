import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-poll-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'db.json')
  const bots = [{ id: 'lead', nickname: 'Lead', model: 'gpt', modelName: 'GPT', preference: 'private preference' },
    { id: 'worker', nickname: 'Worker', modelName: 'Model' }]
  const room = { id: 'one', title: 'One', leadId: 'lead', workerCwd: dir, projectEpoch: 'p',
    members: bots.map(({ id }) => ({ id })), rules: 'private rules',
    suggestions: [{ id: 's', projectEpoch: 'p', rule: 'private suggestion' }],
    rounds: [
      { key: 'old', projectEpoch: 'previous', targets: [{ id: 'lead', tasks: [{ id: 'old', reply: 'private archive' }] }] },
      { key: 'current', projectEpoch: 'p', coordinatorId: 'lead', targets: [{ id: 'lead', reply: 'Final', deliveryId: 'delivery',
        tasks: [{ id: 'work', status: 'done', memberId: 'worker', reply: 'abc'.repeat(200) + 'private tail' }] }] },
    ], ...extra }
  writeFileSync(file, JSON.stringify({ bots, projects: {}, rooms: [room, { ...room, id: 'two' }] }))
  const restart = () => createNativeGroups({ file, catalog: async () => ({ models: [{ provider: 'm', id: 'claude', name: 'Claude' }] }),
    workspaceRegistry: () => new Map([['space', { path: workspace }]]), legacy: { getGroup: () => ({ group: { title: legacy } }) } })
  let workspace = dir, legacy = 'old title'
  const { command } = restart()
  return { command, restart, move() { workspace = tmpdir(); legacy = 'changed' } }
}

test('conditional reads are opt-in, scoped by request, and reset on restart or mutation', async t => {
  const { command, restart } = fixture(t)
  const roomId = 'one'
  for (const action of ['navigation', 'view', 'review-view', 'questions']) {
    const original = await command(action, { roomId })
    const { revision, ...result } = await command(action, { roomId, ifRevision: '' })
    assert.deepEqual(result, original)
    assert.equal(typeof revision, 'string')
    const request = { roomId, ifRevision: revision }
    assert.deepEqual(await command(action, request), { unchanged: true })
    assert.equal((await restart().command(action, request)).unchanged, undefined)
    assert.equal((await command(action, { ...request, roomId: 'two' })).unchanged, undefined)
    await assert.rejects(command(action, { ...request, expectedEpoch: 'old' }), /项目关联已变更/)
    await command('member', { ...request, id: 'worker', role: action })
    assert.notEqual((await command(action, request)).revision, revision)
    assert.equal((await command('view', { roomId })).room.members[1].role, action)
  }
})

test('a header preserves current progress and receipt links but omits long and archived content', async t => {
  const { command } = fixture(t)
  const data = { roomId: 'one', headerOnly: true, ifRevision: '' }
  const { room, revision } = await command('view', data)
  const full = await command('view', { ...data, ifRevision: revision, headerOnly: false })
  assert.deepEqual(room.latestRound, full.room.latestRound)
  assert.deepEqual(room.recentDeliveries, full.room.recentDeliveries)
  assert.deepEqual(room.visibleTaskIds, full.room.work.map(item => item.id))
  assert.equal(room.hasSuggestions, true)
  assert.doesNotMatch(JSON.stringify(room), /private|archivedWork|resolvedCwd/)
  assert.match(full.room.work[0].reply, /private tail/)
  assert.deepEqual(await command('view', { ...data, ifRevision: revision }), { unchanged: true })
  assert.ok((await command('questions', { roomId: 'one', ifRevision: revision })).questions)
  await command('review-confirm', { ...data, roundKey: 'current', deliveryId: 'delivery', version: 1 })
  const approved = await command('view', { ...data, ifRevision: revision })
  assert.equal(approved.room.recentDeliveries[0].confirmed, true)
  await command('project', { roomId: 'one', workspaceId: '' })
  const next = await command('view', { ...data, ifRevision: approved.revision })
  assert.notEqual(next.room.projectEpoch, room.projectEpoch)
  assert.equal(next.room.latestRound, undefined)
  assert.deepEqual(next.room.recentDeliveries, [])
})

test('a moved workspace and an external legacy log remain live without a local write', async t => {
  for (const legacyId of [undefined, 'legacy']) {
    const { command, move } = fixture(t, { workspaceId: 'space', legacyId })
    const opts = { roomId: 'one', ifRevision: '' }
    const first = await command('view', opts)
    move()
    const next = await command('view', { ...opts, ifRevision: first.revision || '' })
    assert.notEqual(first.room.resolvedCwd, next.room.resolvedCwd)
    if (legacyId) {
      assert.equal(next.revision, undefined)
      assert.equal(next.room.archive.title, 'changed')
    }
  }
})

test('editing a shared Bot refreshes artwork and summary in every room', async t => {
  const { command } = fixture(t)
  const first = await command('navigation', { ifRevision: '' })
  assert.equal(first.rooms[0].members[0].portrait, 'gpt')
  await command('bot', { id: 'lead', nickname: 'New', provider: 'm', model: 'claude' })
  const next = await command('navigation', { ifRevision: first.revision })
  for (const room of next.rooms) {
    assert.equal(room.members[0].portrait, 'claude')
    assert.equal(room.members[0].nickname, 'New')
  }
})

test('late and unchanged polls cannot replace a newer room or its token', async () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    .replace('function apply(ctx) {', 'window.poll = { useNativeData, roomChanges }; function apply(ctx) {')
  let factory, cleanup
  const window = { __ModuleLoader__: { load: spec => { factory = spec.factory } } }
  const calls = [], writes = []
  function fetch(url, options) {
    const deferred = Promise.withResolvers()
    calls.push({ url, data: JSON.parse(options.body), reply: value => deferred.resolve({ ok: true, json: async () => value }) })
    return deferred.promise
  }
  new Function('window', 'fetch', 'setInterval', 'clearInterval', source)(window, fetch, () => 1, () => {})
  factory(() => ({
    useState: value => [value, next => writes.push(next)],
    useRef: current => ({ current }),
    useEffect: fn => { cleanup = fn() },
  }))
  const { useNativeData, roomChanges } = window.poll
  useNativeData('one', true, 'header')
  const [load] = roomChanges
  const newer = load()
  calls[1].reply({ room: { title: 'new' }, revision: 'r2' })
  await newer
  calls[0].reply({ room: { title: 'old' }, revision: 'r1' })
  await new Promise(resolve => setImmediate(resolve))
  const idle = load()
  assert.equal(calls[2].url, '/conductor/native/view')
  assert.deepEqual(calls[2].data, { roomId: 'one', headerOnly: true, ifRevision: 'r2' })
  calls[2].reply({ unchanged: true })
  await idle
  assert.deepEqual(writes, [{ room: { title: 'new' }, revision: 'r2' }])
  cleanup()
  assert.equal(roomChanges.size, 0)
  useNativeData('two', true, 'header')
  assert.equal(calls[3].data.ifRevision, '')
  cleanup()
  calls[3].reply({ room: { title: 'unmounted' } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(writes.length, 1)
})
