import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

async function fixture(t, cli) {
  const dir = mkdtempSync(join(tmpdir(), 'commander-workspace-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'groups.json')
  const project = mkdtempSync(join(dir, 'project A-'))
  const other = mkdtempSync(join(dir, 'project B-'))
  const roots = new Map([['env', project], ['missing', join(dir, 'removed')]])
  const registry = {
    get(id) {
      if (id === 'legacy') return { path: other }
      if (id === 'broken') return { defaultEnvironmentId: 'unknown', path: other }
      if (id === 'removed') return { defaultEnvironmentId: 'missing' }
      if (id === 'current') return { defaultEnvironmentId: 'env' }
    },
    environments: { mainDirectory(id) {
      if (!roots.has(id)) throw Error('unavailable')
      return roots.get(id)
    } },
  }
  const requests = []
  const native = createNativeGroups({
    file, cli, workspaceRegistry: () => registry, teamWorkspace: async () => 'team',
    controller: () => ({
      async create(request) { requests.push(request); return { sessionId: request.sessionId } },
      async rename() {}, async resolveAgent() { return { agent: { model: { select() {} } } } },
    }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
  })
  const { bot } = await native.command('bot', { provider: 'p', model: 'm', nickname: '主管' })
  const create = workspaceId => native.command('create', { title: '群', leadId: bot.id, workspaceId })
  const link = workspaceId => native.command('project', { roomId: saved().id, workspaceId })
  const saved = () => JSON.parse(readFileSync(file, 'utf8')).rooms[0]
  return { native, create, link, saved, project, other, roots, requests }
}

test('0.4 workspace main directory is separate from the team session and can be relinked', async t => {
  const { create, link, saved, project, other, roots, requests } = await fixture(t)
  await create('current')
  assert.equal(requests[0].workspaceId, 'team')
  assert.equal(requests[0].cwd, undefined)
  assert.equal(saved().workerCwd, project)
  roots.set('env', other)
  await link('current')
  assert.equal(saved().workerCwd, other)
  await link('')
  assert.equal(statSync(saved().workerCwd).isDirectory(), true)
  assert.notEqual(saved().workerCwd, other)
})

test('legacy paths work and a missing or unusable workspace never falls back to another directory', async t => {
  const { create, link, saved, other, requests } = await fixture(t)
  for (const id of ['absent', 'broken', 'removed']) await assert.rejects(create(id), /工作区/)
  assert.equal(requests.length, 0)
  await create('legacy')
  const room = saved()
  assert.equal(room.workerCwd, other)
  for (const id of ['absent', 'broken', 'removed']) {
    await assert.rejects(link(id), /工作区/)
    assert.deepEqual(saved(), room)
  }
  await link('current')
  assert.notEqual(saved().workerCwd, other)
})

test('a main directory change during CLI discovery stops the pending dispatch', async t => {
  let launched = false
  const { native, create, roots, other } = await fixture(t, {
    agents: [{ id: 'antigravity', name: 'Antigravity', bin: 'agy' }],
    timeouts: [30],
    async probeModels() { roots.set('env', other); return { models: [] } },
    async run() { launched = true; return 'unexpected' },
  })
  const { connection } = await native.command('cli-save', { agentId: 'antigravity', model: 'sample', effort: 'high', timeoutMinutes: 30 })
  const { bot } = await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '审稿' })
  const { room } = await create('current')
  await native.command('members', { roomId: room.id, ids: [bot.id] })
  const messages = [{ id: 'probe', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '@审稿 请检查' }] }]
  let text = ''
  for await (const part of native.stream({ sessionId: room.id, messages, signal: AbortSignal.timeout(2000) }, () => {})) {
    if (part.type === 'text-delta') text += part.text
  }
  assert.match(text, /重新保存关联/)
  assert.equal(launched, false)
})
