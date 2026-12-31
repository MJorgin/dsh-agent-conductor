import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AGENTS, apply, buildArgv } from '../index.js'
import { createNativeGroups } from '../conductor-native.js'

const agent = id => AGENTS.find(item => item.id === id)

test('buildArgv adds the narrow workspace-write flag only when requested', () => {
  const codex = agent('codex')
  const claude = agent('claude-code')
  const antigravity = agent('antigravity')
  assert.deepEqual(buildArgv(codex, 'task'), ['codex', 'exec', 'task'])
  assert.deepEqual(buildArgv(codex, 'task', {}, { workspaceWrite: true }),
    ['codex', 'exec', '--sandbox', 'workspace-write', 'task'])
  assert.deepEqual(buildArgv(codex, '-task', { CONDUCTOR_CODEX_MODEL: 'm' }, { workspaceWrite: true }),
    ['codex', 'exec', '--sandbox', 'workspace-write', '-m', 'm', '--', '-task'])
  assert.deepEqual(buildArgv(claude, 'task'), ['claude', '-p', 'task', '--output-format', 'text'])
  assert.deepEqual(buildArgv(claude, 'task', {}, { workspaceWrite: true }),
    ['claude', '-p', 'task', '--output-format', 'text', '--permission-mode', 'acceptEdits'])
  assert.deepEqual(buildArgv(antigravity, 'task', {}, { workspaceWrite: true }), ['agy', '-p', 'task'])
})

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-write-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const roots = { w1: join(dir, 'one'), w2: join(dir, 'two') }
  mkdirSync(roots.w1)
  mkdirSync(roots.w2)
  const runs = []
  const agents = new Map()
  let native
  const controller = () => ({
    async create({ sessionId }) {
      agents.set(sessionId, {
        session: { header: { cwd: dir }, snapshotEvents: () => [] },
        model: { select() {} },
        inject() {},
        followup() { assert.fail('CLI member must not use a model followup') },
      })
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const config = {
    file: join(dir, 'groups.json'),
    controller,
    workspaceRegistry: () => ({
      get: id => ({ defaultEnvironmentId: id }),
      environments: { mainDirectory: id => roots[id] },
    }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
    cli: {
      agents: [{ id: 'codex', name: 'Codex' }],
      timeouts: [30],
      async check() { return { status: 'available' } },
      async run(input) { runs.push(input); return 'done' },
    },
  }
  native = createNativeGroups(config)
  return { dir, roots, runs, native, config }
}

test('workspace writes are opt-in per group, reset on project switch, and passed to CLI runs', async t => {
  const { dir, runs, native } = fixture(t)
  const { connection } = await native.command('cli-save', { agentId: 'codex', executable: join(dir, 'codex.exe') })
  const { bot: lead } = await native.command('bot', { provider: 'p', model: 'm', nickname: '主管' })
  const { bot: worker } = await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '工人' })
  const { room } = await native.command('create', { title: '测试', leadId: lead.id, memberIds: [worker.id] })
  const cmd = (action, data = {}) => native.command(action, { roomId: room.id, ...data })
  const view = async () => (await cmd('view')).room
  const send = async (key, text) => {
    const messages = [{ id: key, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }]
    for await (const _ of native.stream({ sessionId: room.id, messages, signal: AbortSignal.timeout(2000) })) {}
  }

  await assert.rejects(cmd('workspace-write', { allow: true }), /请先为本群关联工作区/)
  assert.equal((await view()).cliWriteAccess, false)

  await native.command('project', { roomId: room.id, workspaceId: 'w1' })
  assert.equal((await view()).cliWriteAccess, false)
  await cmd('workspace-write', { allow: true })
  assert.equal((await view()).cliWriteAccess, true)
  await send('a', '@工人 写文件')
  assert.equal(runs.at(-1).workspaceWrite, true)

  await cmd('workspace-write', { allow: false })
  assert.equal((await view()).cliWriteAccess, false)
  await send('b', '@工人 再写文件')
  assert.equal(runs.at(-1).workspaceWrite, false)

  await cmd('workspace-write', { allow: true })
  await assert.rejects(native.command('workspace-write', { roomId: room.id, allow: true, expectedEpoch: 'stale' }), /刷新/)
  await native.command('project', { roomId: room.id, workspaceId: 'w2' })
  assert.equal((await view()).cliWriteAccess, false)
})

test('conductor_dispatch dryRun shows the opt-in workspace write flags', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-write-dispatch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  let dispatchTool
  try {
    apply({
      tools: { register(tool) { if (tool.name === 'conductor_dispatch') dispatchTool = tool } },
      get() { return null },
    })
    assert.ok(dispatchTool)
    const preview = async (agentId, extra = {}) => {
      const output = await dispatchTool.execute({ agent: agentId, task: 'task', dryRun: true, ...extra }, {})
      const match = output.match(/^\s*Arguments\s*:\s*(.+)$/m)
      assert.ok(match, 'dry-run output should include the Arguments line')
      return JSON.parse(match[1])
    }
    assert.deepEqual(await preview('claude-code', { workspaceWrite: true }),
      ['claude', '-p', 'task', '--output-format', 'text', '--permission-mode', 'acceptEdits'])
    assert.deepEqual(await preview('claude-code'), ['claude', '-p', 'task', '--output-format', 'text'])
    assert.deepEqual(await preview('codex', { workspaceWrite: true }),
      ['codex', 'exec', '--sandbox', 'workspace-write', 'task'])
    const output = await dispatchTool.execute({ agent: 'claude-code', task: 'task', dryRun: true, workspaceWrite: true }, {})
    assert.match(output, /Workspace write\s*:\s*allowed/)
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
  }
})
