import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups, displayName } from '../conductor-native.js'

function fixture(t, { seats = 1, check, cliConnections = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'conductor-add-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'groups.json')
  const bots = Array.from({ length: 8 }, (_, i) => ({ id: 'bot' + i, nickname: 'member' + i, modelName: 'Model' }))
  const room = { id: 'team', title: 'Review', leadId: 'bot0', projectEpoch: 'current', workerCwd: root,
    members: bots.slice(0, seats).map(({ id }) => ({ id })), rounds: [{ key: 'old', projectEpoch: 'current', targets: [] }] }
  writeFileSync(file, JSON.stringify({ bots, rooms: [room], projects: {}, cliConnections, directs: [] }))
  const checks = []
  const config = { file, workspaceRegistry: () => ({ get: () => ({ path: root }) }), cli: {
    agents: [{ id: 'codex', name: 'Codex' }, { id: 'opencode', name: 'OpenCode' }, { id: 'antigravity', name: 'Antigravity CLI' }],
    timeouts: [30, 60, 120],
    async check(c) {
      checks.push({ ...c })
      return check ? check(c) : { status: 'available', authentication: 'unknown' }
    },
    run() { assert.fail('Adding an assistant cannot run a task') },
    probeModels() { assert.fail('Adding an assistant cannot run discovery') },
  } }
  const { command } = createNativeGroups(config)
  const add = (options, signal) => command('assistant-add', { agentId: 'codex', ...options }, signal)
  return { root, file, command, checks, add, room, load: () => JSON.parse(readFileSync(file)), reopen: () => createNativeGroups(config) }
}

const group = { roomId: 'team', expectedEpoch: 'current' }

test('one tap creates one reusable connection, one assistant and optional membership, even on concurrent clicks', async t => {
  const { add, room, checks, load, reopen } = fixture(t)
  const [a, b] = await Promise.all([add(group), add(group)])
  assert.equal(a.bot.id, b.bot.id)
  assert.equal(a.connection.id, b.connection.id)
  assert.equal(a.bot.connectionId, a.connection.id)
  assert.equal(displayName(a.bot), 'Codex')
  assert.equal(a.bot.kind, 'cli')
  assert.equal(a.connection.timeoutMinutes, 30)
  assert.equal(a.connection.model, '')
  assert.equal(a.connection.executable, '')
  assert.equal(a.room.leadId, room.leadId)
  assert.deepEqual(a.room.members.map(m => m.id), [room.leadId, a.bot.id])
  const saved = load()
  assert.equal(saved.cliConnections.length, 1)
  assert.equal(saved.bots.length, 9)
  assert.equal(saved.rooms[0].activity.length, 1)
  assert.deepEqual(saved.rooms[0].rounds, room.rounds)
  assert.deepEqual(saved.directs, [])
  assert.ok(checks.length > 0)
  const restored = await reopen().command('assistant-add', { agentId: 'codex', ...group, role: 'do not overwrite' })
  assert.equal(restored.bot.id, a.bot.id)
  assert.deepEqual(load(), saved)
})

test('saved custom path, model, effort and timeout survive a quick add and distinct named roles', async t => {
  const { command, add, checks, root, load } = fixture(t)
  const agentId = 'antigravity'
  const { connection } = await command('cli-save', { agentId, name: 'Studio', executable: join(root, 'agy'),
    model: 'saved', effort: 'high', timeoutMinutes: 120 })
  const { bot } = await add({ agentId, nickname: 'Editor', preference: 'First', avatar: 4, cliModel: 'custom', reasoningEffort: 'medium' })
  assert.deepEqual(checks[0], connection)
  assert.equal(bot.connectionId, connection.id)
  assert.equal(bot.cliModel, 'custom')
  assert.equal(bot.reasoningEffort, 'medium')
  assert.equal(bot.preference, 'First')
  assert.equal(bot.avatar, 4)
  const linked = await add({ agentId, connectionId: connection.id, ...group })
  assert.equal(linked.bot.id, bot.id)
  assert.equal(checks.length, 1)
  const alternate = { agentId, connectionId: connection.id, another: true }
  await assert.rejects(add({ ...alternate, nickname: 'editor' }), /同名/)
  const reviewer = await add({ ...alternate, nickname: 'Review', role: 'Tests' })
  assert.notEqual(reviewer.bot.id, bot.id)
  assert.equal(reviewer.bot.connectionId, connection.id)
  assert.equal(reviewer.bot.role, 'Tests')
  assert.deepEqual(load().cliConnections, [connection])
  await assert.rejects(add({ agentId, connectionId: connection.id }), /多位助手/)
  assert.equal(load().bots.length, 10)
})

test('other tools are always addable and multiple connections never choose a credential context implicitly', async t => {
  const { command, add, root, checks, load } = fixture(t)
  const save = name => command('cli-save', { agentId: 'codex', name, executable: join(root, name) })
  const { connection: custom } = await save('custom')
  await save('second')
  await assert.rejects(add({}), /多个连接/)
  await assert.rejects(add({ agentId: 'opencode', connectionId: custom.id }), /有效的 CLI|连接已变更/)
  await assert.rejects(add({ connectionId: 'missing' }), /不存在/)
  await assert.rejects(add({ connectionId: custom.id, executable: join(root, 'other') }), /连接已变更/)
  assert.equal(checks.length, 0)
  const selected = await add({ connectionId: custom.id })
  assert.equal(selected.connection.id, custom.id)
  assert.equal((await add({ executable: custom.executable })).bot.id, selected.bot.id)
  const other = await add({ agentId: 'opencode', executable: join(root, 'OpenCode') })
  assert.equal(other.connection.executable, join(root, 'OpenCode'))
  assert.equal(other.bot.modelName, 'OpenCode')
  assert.equal(load().cliConnections.length, 3)
})

test('failed or unsupported probes leave no orphan connection, do not leak paths and never claim login', async t => {
  let status
  const { add, checks, load, root, command } = fixture(t, { check(c) {
    if (status === 'throws') throw Error('private path ' + c.executable)
    return { status }
  } })
  const before = load()
  const executable = join(root, 'not-a-program')
  await assert.rejects(add({ executable: 'relative' }), /绝对路径/)
  await assert.rejects(add({ agentId: 'not-an-agent' }), /有效的 CLI/)
  assert.equal(checks.length, 0)
  for (const [s, re] of [['missing', /没有找到/], ['unsupported', /不支持/], ['unknown', /无法检查/], ['throws', /无法检查/]]) {
    status = s
    await assert.rejects(add({ executable }), err => re.test(err.message) && !err.message.includes(root))
  }
  status = 'available'
  await assert.rejects(add({ avatarImage: 'invalid' }), /头像/)
  await assert.rejects(add({ nickname: 'all' }), /昵称/)
  assert.deepEqual(load(), before)
  assert.equal((await command('list')).connections.length, 0)
})

test('an invalid, stale or full group cannot create partial records', async t => {
  const { add, load, checks } = fixture(t, { seats: 8 })
  const before = load()
  await assert.rejects(add({ roomId: 'unknown' }), /群不存在/)
  await assert.rejects(add({ roomId: group.roomId, expectedEpoch: 'old' }), /项目关联已变更/)
  await assert.rejects(add(group), /最多八只/)
  assert.equal(checks.length, 0)
  assert.deepEqual(load(), before)
})

test('capacity, project and connection are rechecked after the async program lookup', async t => {
  for (const race of ['fill', 'switch', 'rebind', 'cancel']) {
    const ready = Promise.withResolvers()
    const wait = Promise.withResolvers()
    const { add, load, root, command } = fixture(t, { seats: 7, check() { ready.resolve(); return wait.promise } })
    const { connection } = await command('cli-save', { agentId: 'codex' })
    const abort = new AbortController()
    const job = add({ ...group, connectionId: connection.id }, abort.signal)
    await Promise.race([ready.promise, job])
    if (race === 'fill') await command('members', { ...group, ids: ['bot7'] })
    if (race === 'switch') await command('project', { ...group, workspaceId: 'new' })
    if (race === 'rebind') await command('cli-save', { ...connection, executable: join(root, 'new') })
    if (race === 'cancel') abort.abort()
    const current = load()
    wait.resolve({ status: 'available' })
    await assert.rejects(job, /最多八只|项目关联已变更|连接已变更|aborted/)
    assert.deepEqual(load(), current)
    assert.equal((await command('list')).bots.length, current.bots.length)
  }
})

test('a legacy connection gaining a model during the lookup needs confirmation again', async t => {
  const legacy = { id: 'legacy', agentId: 'codex', name: 'Codex', executable: '', timeoutMinutes: 30 }
  const wait = Promise.withResolvers()
  const { command, add, load } = fixture(t, { cliConnections: [legacy], check: () => wait.promise })
  const job = add({ connectionId: legacy.id })
  await command('cli-save', { ...legacy, model: 'new' })
  const current = load()
  wait.resolve({ status: 'available' })
  await assert.rejects(job, /连接已变更/)
  assert.deepEqual(load(), current)
})

test('a failed disk write never exposes a phantom connection, Bot or member', async t => {
  const { add, file, command } = fixture(t)
  const before = structuredClone(await command('list'))
  renameSync(file, file + '.old')
  mkdirSync(file)
  await assert.rejects(add(group), /EISDIR|ENOTDIR|EEXIST|EPERM|ENOTEMPTY/)
  assert.deepEqual(await command('list'), before)
})

test('different saved connections for the same tool have distinct default names without renaming old profiles', async t => {
  const { command, add, load } = fixture(t)
  const save = async name => (await command('cli-save', { agentId: 'codex', name })).connection
  const one = await save('Codex')
  const two = await save('Office')
  const three = await save('Office')
  const first = await add({ connectionId: one.id })
  const second = await add({ connectionId: two.id })
  const third = await add({ connectionId: three.id })
  assert.equal(first.bot.nickname, '')
  assert.equal(second.bot.nickname, 'Office')
  assert.equal(new Set([first, second, third].map(item => displayName(item.bot))).size, 3)
  assert.equal(load().bots.find(b => b.id === first.bot.id).nickname, '')
  assert.equal((await add({ connectionId: two.id })).bot.id, second.bot.id)
})
