import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

const AGENTS = [
  { id: 'antigravity', name: 'Antigravity CLI' },
  { id: 'claude-code', name: 'Claude Code' },
  { id: 'codex', name: 'Codex CLI' },
]

function createHarness(t, { onLead, onMember, onCli, probeModels } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-antigravity-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessions = new Map()
  let native
  const controller = () => ({
    async create({ sessionId, cwd }) {
      const agent = {
        session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} },
        inject(message) { this.instructions = message.content[0].text },
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          emit('user/message', message)
          void (async () => {
            const reply = native.canDelegate(sessionId)
              ? await onLead({ sessionId, native, instructions: this.instructions })
              : await onMember({ sessionId, instructions: this.instructions, message })
            emit('assistant/message', { message: { content: [{ type: 'text', text: reply }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          })().catch(error => emit('turn/end', { reason: { kind: 'error', error: { message: error.message } } }))
        },
      }
      sessions.set(sessionId, agent)
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: sessions.get(id) } },
  })
  native = createNativeGroups({
    file: join(dir, 'groups.json'),
    controller,
    cli: {
      agents: AGENTS,
      timeouts: [30, 60, 120],
      check: async () => ({ status: 'available' }),
      run: async req => (onCli ? onCli(req) : 'CLI 默认完成'),
      ...(probeModels ? { probeModels } : {}),
    },
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
  })
  return { native, dir }
}

async function sendGroupMessage(native, roomId, text, id = 'msg-1') {
  const chunks = []
  for await (const chunk of native.stream({
    sessionId: roomId,
    signal: AbortSignal.timeout(5000),
    messages: [{ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }],
  }, () => { throw Error('default model called') })) {
    if (chunk.type === 'text-delta') chunks.push(chunk.text)
  }
  return chunks
}

test('Antigravity cli-save persists model and valid effort, clear/invalid effort falls back, and non-target CLIs stay untouched', async t => {
  const { native } = createHarness(t)

  const { connection } = await native.command('cli-save', {
    agentId: 'antigravity', name: 'Antigravity 默认', model: '  gemini-4-neon  ', effort: 'xhigh',
  })
  assert.equal(connection.agentId, 'antigravity')
  assert.equal(connection.model, 'gemini-4-neon')
  assert.equal(connection.effort, 'xhigh')

  const updated = (await native.command('cli-save', {
    id: connection.id, agentId: 'antigravity', name: 'Antigravity 主连接', model: ' gemini-4-carbon ', effort: 'low',
  })).connection
  assert.equal(updated.id, connection.id)
  assert.equal(updated.name, 'Antigravity 主连接')
  assert.equal(updated.model, 'gemini-4-carbon')
  assert.equal(updated.effort, 'low')

  for (const effort of ['turbo', 'HIGH', ' high ', '', undefined]) {
    const saved = (await native.command('cli-save', {
      id: connection.id, agentId: 'antigravity', name: 'Antigravity 主连接', model: 'gemini-4-neon', effort,
    })).connection
    assert.equal(saved.model, 'gemini-4-neon')
    assert.equal(saved.effort, '', `invalid effort ${JSON.stringify(effort)} should be cleared`)
  }

  // Every accepted level is stored verbatim.
  for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) {
    const saved = (await native.command('cli-save', {
      id: connection.id, agentId: 'antigravity', name: 'Antigravity 主连接', model: '', effort,
    })).connection
    assert.equal(saved.model, '')
    assert.equal(saved.effort, effort)
  }

  // Non-target CLI connections never keep model/effort overrides.
  const claude = (await native.command('cli-save', {
    agentId: 'claude-code', name: 'Claude', model: 'gemini-4-neon', effort: 'high',
  })).connection
  assert.equal(claude.model, '')
  assert.equal(claude.effort, '')
  const codex = (await native.command('cli-save', {
    agentId: 'codex', name: 'Codex', model: 'gpt-5-codex', effort: 'high',
  })).connection
  assert.equal(codex.model, 'gpt-5-codex')
  assert.equal(codex.effort, '')

  // A Bot accepts reasoningEffort only for an Antigravity CLI connection.
  const invalidBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '校验鱼', cliModel: ' gemini-4-neon ', reasoningEffort: 'extreme',
  })).bot
  assert.equal(invalidBot.cliModel, 'gemini-4-neon')
  assert.equal(invalidBot.reasoningEffort, undefined)
  const claudeBot = (await native.command('bot', {
    kind: 'cli', connectionId: claude.id, nickname: '克劳德', cliModel: 'ignored', reasoningEffort: 'high',
  })).bot
  assert.equal(claudeBot.cliModel, undefined)
  assert.equal(claudeBot.reasoningEffort, undefined)
  // Model-Bot reasoningEffort keeps using the catalog's allowed reasoning ids.
  const modelBot = (await native.command('bot', {
    model: 'm', provider: 'p', nickname: '模型鱼', reasoningEffort: 'high',
  })).bot
  assert.equal(modelBot.reasoningEffort, undefined)
})

test('Antigravity Bot model/effort overrides merge with the connection defaults, stay isolated per Bot, and clearing falls back', async t => {
  const seen = []
  let overrideBotId
  let defaultBotId
  const { native } = createHarness(t, {
    onCli: ({ connection, task }) => {
      seen.push({ model: connection.model, effort: connection.effort, task })
      return `model=${connection.model || 'default'};effort=${connection.effort || 'default'}`
    },
    onLead: async ({ sessionId, native }) => {
      const results = JSON.parse(await native.delegate(sessionId, [
        { memberId: overrideBotId, goal: '深度架构评审' },
        { memberId: defaultBotId, goal: '快速语法检查' },
      ]))
      return results.map(result => result.reply).join(' / ')
    },
  })

  const { connection } = await native.command('cli-save', {
    agentId: 'antigravity', name: 'Antigravity 默认', model: 'gemini-4-carbon', effort: 'high',
  })
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const overrideBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '霓虹鱼', cliModel: ' gemini-4-neon ', reasoningEffort: 'xhigh',
  })).bot
  const defaultBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '继承鱼',
  })).bot
  assert.equal(overrideBot.cliModel, 'gemini-4-neon')
  assert.equal(overrideBot.reasoningEffort, 'xhigh')
  assert.equal(defaultBot.cliModel, undefined)
  assert.equal(defaultBot.reasoningEffort, undefined)
  overrideBotId = overrideBot.id
  defaultBotId = defaultBot.id
  const { room } = await native.command('create', {
    title: 'Antigravity 模型群', leadId: lead.id, memberIds: [overrideBot.id, defaultBot.id],
  })

  const original = (await native.command('list')).connections.find(item => item.id === connection.id)
  const byGoal = goal => seen.find(entry => entry.task.includes(goal))

  // Round 1: A uses its own model + effort; B inherits both connection defaults.
  let chunks = await sendGroupMessage(native, room.id, '第一轮派工', 'agy-r1')
  assert.equal(seen.length, 2)
  const a1 = byGoal('深度架构评审')
  const b1 = byGoal('快速语法检查')
  assert.deepEqual({ model: a1.model, effort: a1.effort }, { model: 'gemini-4-neon', effort: 'xhigh' })
  assert.deepEqual({ model: b1.model, effort: b1.effort }, { model: 'gemini-4-carbon', effort: 'high' })
  assert.match(chunks.at(-1), /model=gemini-4-neon;effort=xhigh/)
  assert.match(chunks.at(-1), /model=gemini-4-carbon;effort=high/)
  const afterRound1 = (await native.command('list')).connections.find(item => item.id === connection.id)
  assert.deepEqual({ model: afterRound1.model, effort: afterRound1.effort }, { model: 'gemini-4-carbon', effort: 'high' })
  assert.equal(original.id, afterRound1.id)

  // Round 2: clearing only cliModel falls back to the connection model while keeping the Bot-level effort.
  const partial = (await native.command('bot', {
    id: overrideBot.id, kind: 'cli', connectionId: connection.id, nickname: '霓虹鱼', cliModel: '   ', reasoningEffort: 'xhigh',
  })).bot
  assert.equal(partial.cliModel, undefined)
  assert.equal(partial.reasoningEffort, 'xhigh')
  seen.length = 0
  await sendGroupMessage(native, room.id, '第二轮派工', 'agy-r2')
  const a2 = byGoal('深度架构评审')
  const b2 = byGoal('快速语法检查')
  assert.deepEqual({ model: a2.model, effort: a2.effort }, { model: 'gemini-4-carbon', effort: 'xhigh' })
  assert.deepEqual({ model: b2.model, effort: b2.effort }, { model: 'gemini-4-carbon', effort: 'high' })

  // Round 3: clearing both overrides makes A inherit the untouched connection defaults.
  const cleared = (await native.command('bot', {
    id: overrideBot.id, kind: 'cli', connectionId: connection.id, nickname: '霓虹鱼', cliModel: '', reasoningEffort: '',
  })).bot
  assert.equal(cleared.cliModel, undefined)
  assert.equal(cleared.reasoningEffort, undefined)
  seen.length = 0
  chunks = await sendGroupMessage(native, room.id, '第三轮派工', 'agy-r3')
  const a3 = byGoal('深度架构评审')
  const b3 = byGoal('快速语法检查')
  assert.deepEqual({ model: a3.model, effort: a3.effort }, { model: 'gemini-4-carbon', effort: 'high' })
  assert.deepEqual({ model: b3.model, effort: b3.effort }, { model: 'gemini-4-carbon', effort: 'high' })
  assert.equal(chunks.at(-1).match(/model=gemini-4-carbon;effort=high/g)?.length, 2)
  const afterRound3 = (await native.command('list')).connections.find(item => item.id === connection.id)
  assert.deepEqual({ model: afterRound3.model, effort: afterRound3.effort }, { model: 'gemini-4-carbon', effort: 'high' })
})

test('conductor_dispatch dryRun renders the exact agy argv for model/effort combinations', async t => {
  const { apply } = await import('../index.js')
  const dir = mkdtempSync(join(tmpdir(), 'conductor-antigravity-dispatch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  let dispatchTool
  try {
    apply({
      tools: { register(tool) { if (tool.name === 'conductor_dispatch') dispatchTool = tool } },
      get() { return null },
    })
    assert.ok(dispatchTool, 'conductor_dispatch should be registered')
    const task = '分析性能瓶颈'
    const preview = async connection => {
      const output = await dispatchTool.execute({ agent: 'antigravity', task, dryRun: true }, {}, connection === undefined ? undefined : { connection })
      assert.match(output, /Target agent\s*:\s*Antigravity CLI/)
      const match = output.match(/^\s*Arguments\s*:\s*(.+)$/m)
      assert.ok(match, 'dry-run output should include the Arguments line')
      return JSON.parse(match[1])
    }

    assert.deepEqual(
      await preview({ agentId: 'antigravity', model: 'gemini-4-neon', effort: 'high' }),
      ['agy', '--model', 'gemini-4-neon', '--effort', 'high', '-p', task],
    )
    assert.deepEqual(
      await preview({ agentId: 'antigravity', model: 'gemini-4-neon-high', effort: '' }),
      ['agy', '--model', 'gemini-4-neon-high', '-p', task],
    )
    assert.deepEqual(
      await preview({ agentId: 'antigravity', model: '', effort: '' }),
      ['agy', '-p', task],
    )
    assert.deepEqual(
      await preview({ agentId: 'antigravity', model: '  gemini-4-neon  ', effort: '  high  ' }),
      ['agy', '--model', 'gemini-4-neon', '--effort', 'high', '-p', task],
    )
    assert.deepEqual(
      await preview({ agentId: 'antigravity', model: 'gemini-4-carbon', effort: 'ultra' }),
      ['agy', '--model', 'gemini-4-carbon', '-p', task],
    )
    assert.deepEqual(
      await preview({ agentId: 'antigravity' }),
      ['agy', '-p', task],
    )
    assert.deepEqual(await preview(undefined), ['agy', '-p', task])
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
  }
})

test('Gemini CLI connections and Bots exercise end-to-end model/alias override and argv generation', async t => {
  const seen = []
  let overrideBotId
  let defaultBotId
  const dir = mkdtempSync(join(tmpdir(), 'conductor-gemini-e2e-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessions = new Map()
  let native
  const controller = () => ({
    async create({ sessionId, cwd }) {
      const agent = {
        session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} },
        inject(message) { this.instructions = message.content[0].text },
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          emit('user/message', message)
          void (async () => {
            const results = JSON.parse(await native.delegate(sessionId, [
              { memberId: overrideBotId, goal: '深度架构评审' },
              { memberId: defaultBotId, goal: '快速语法检查' },
            ]))
            emit('assistant/message', { message: { content: [{ type: 'text', text: results.map(r => r.reply).join(' / ') }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          })().catch(error => emit('turn/end', { reason: { kind: 'error', error: { message: error.message } } }))
        },
      }
      sessions.set(sessionId, agent)
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: sessions.get(id) } },
  })
  native = createNativeGroups({
    file: join(dir, 'groups.json'),
    controller,
    cli: {
      agents: [
        { id: 'gemini', name: 'Gemini CLI' },
        { id: 'claude-code', name: 'Claude Code' },
      ],
      timeouts: [30, 60, 120],
      check: async () => ({ status: 'available' }),
      run: async ({ connection, task }) => {
        seen.push({ task, model: connection.model })
        return 'model=' + (connection.model || 'default')
      },
    },
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
  })

  // Non-target CLI ignores model and cliModel
  const { connection: claudeConn } = await native.command('cli-save', { agentId: 'claude-code', name: 'Claude', model: 'ignored' })
  assert.equal(claudeConn.model, '')
  const { bot: claudeBot } = await native.command('bot', { kind: 'cli', connectionId: claudeConn.id, nickname: '克劳德', cliModel: 'ignored' })
  assert.equal(claudeBot.cliModel, undefined)

  const { connection } = await native.command('cli-save', { agentId: 'gemini', name: 'Gemini 默认', model: 'gemini-2.5-flash' })
  assert.equal(connection.model, 'gemini-2.5-flash')
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const overrideBot = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '深思鱼', cliModel: 'pro-high-thinking' })).bot
  const defaultBot = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '快查鱼' })).bot
  overrideBotId = overrideBot.id
  defaultBotId = defaultBot.id
  const { room } = await native.command('create', { title: 'Gemini 群', leadId: lead.id, memberIds: [overrideBot.id, defaultBot.id] })

  // Round 1: override Bot gets pro-high-thinking, default Bot inherits gemini-2.5-flash
  const r1 = await sendGroupMessage(native, room.id, '第一轮派工', 'g-r1')
  assert.match(r1.at(-1), /model=pro-high-thinking/)
  assert.match(r1.at(-1), /model=gemini-2\.5-flash/)
  assert.equal((await native.command('list')).connections.find(c => c.id === connection.id).model, 'gemini-2.5-flash')

  // Round 2: clearing cliModel with whitespace falls back to updated connection default
  await native.command('cli-save', { id: connection.id, agentId: 'gemini', name: 'Gemini 默认', model: 'flash-lite-default' })
  const updatedOverride = (await native.command('bot', { id: overrideBot.id, kind: 'cli', connectionId: connection.id, nickname: '深思鱼', cliModel: '   ' })).bot
  assert.equal(updatedOverride.cliModel, undefined)
  const r2 = await sendGroupMessage(native, room.id, '第二轮派工', 'g-r2')
  assert.equal(r2.at(-1).match(/model=flash-lite-default/g)?.length, 2)

  // Verify index.js conductor_dispatch dryRun builds exact gemini -m <model> -p <task> argv
  const { apply } = await import('../index.js')
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  let dispatchTool
  try {
    apply({
      tools: { register(tool) { if (tool.name === 'conductor_dispatch') dispatchTool = tool } },
      get() { return null },
    })
    assert.ok(dispatchTool, 'conductor_dispatch should be registered')
    const withModel = await dispatchTool.execute({ agent: 'gemini', task: '分析性能瓶颈', dryRun: true }, {}, { connection: { agentId: 'gemini', model: 'pro-high-thinking' } })
    assert.match(withModel, /gemini.*-m.*pro-high-thinking.*-p.*分析性能瓶颈/s)
    const withoutModel = await dispatchTool.execute({ agent: 'gemini', task: '分析性能瓶颈', dryRun: true }, {}, { connection: { agentId: 'gemini', model: '' } })
    assert.ok(!withoutModel.includes('"-m"'))
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
  }
})

test('Antigravity one-way override validates inherited effort against final model without blocking offline or manual values', async t => {
  const { EventEmitter } = await import('node:events')
  const { apply } = await import('../index.js')
  const seen = []
  const probeCalls = []
  let probeResponse = {
    ok: true,
    supported: true,
    source: 'cache',
    models: [
      { id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'medium', 'high', 'xhigh'] },
      { id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['low', 'medium', 'high'] },
      { id: 'gemini-pro-orchestrator-neon', label: 'gemini-pro-orchestrator-neon', efforts: [] },
    ],
  }
  const customExe = join(tmpdir(), 'custom-agy-compat-test.exe')
  let dispatchTool
  const prevHome = process.env.DSH_HOME
  const dispatchDir = mkdtempSync(join(tmpdir(), 'conductor-agy-compat-dispatch-'))
  process.env.DSH_HOME = dispatchDir
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(dispatchDir, { recursive: true, force: true })
  })
  apply({
    tools: { register(tool) { if (tool.name === 'conductor_dispatch') dispatchTool = tool } },
    get() { return null },
  })
  const previewArgv = async (connection, task = '只回复 OK') => {
    const output = await dispatchTool.execute({ agent: 'antigravity', task, dryRun: true }, {}, { connection })
    const match = output.match(/^\s*Arguments\s*:\s*(.+)$/m)
    assert.ok(match, 'dry-run output should include the Arguments line')
    return JSON.parse(match[1])
  }

  let targets = []
  const { native } = createHarness(t, {
    probeModels: async options => {
      probeCalls.push(options)
      if (probeResponse instanceof Error) throw probeResponse
      return probeResponse
    },
    onCli: async ({ connection, task }) => {
      seen.push({ model: connection.model, effort: connection.effort, task, argv: await previewArgv(connection) })
      return `model=${connection.model || 'default'};effort=${connection.effort || 'none'}`
    },
    onLead: async ({ sessionId, native }) => {
      const results = JSON.parse(await native.delegate(sessionId, targets))
      return results.map(result => result.reply).join(' / ')
    },
  })

  // Connection default: gemini-4-neon + xhigh
  const { connection } = await native.command('cli-save', {
    agentId: 'antigravity', name: 'Antigravity 兼容测试', executable: customExe, model: 'gemini-4-neon', effort: 'xhigh',
  })
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  // (a) Override model only (effort empty): Carbon does not support xhigh.
  const modelOnlyBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '仅改模型', cliModel: 'gemini-4-carbon', reasoningEffort: '',
  })).bot
  // (a) Override model only to unknown/offline custom model.
  const customModelBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '自定义模型', cliModel: 'my-offline-custom-model', reasoningEffort: '',
  })).bot
  // (a) Override model only to known model with empty efforts list.
  const noEffortsBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '无强度列表', cliModel: 'gemini-pro-orchestrator-neon', reasoningEffort: '',
  })).bot
  // (b) Override effort only (model empty): inherits gemini-4-neon.
  const effortOnlyBot = (await native.command('bot', {
    kind: 'cli', connectionId: connection.id, nickname: '仅改强度', cliModel: '', reasoningEffort: 'medium',
  })).bot
  const { room } = await native.command('create', {
    title: '单向继承校验群', leadId: lead.id,
    memberIds: [modelOnlyBot.id, customModelBot.id, noEffortsBot.id, effortOnlyBot.id],
  })
  const byGoal = goal => seen.find(entry => entry.task.includes(goal))

  // Round 1: (a) drops incompatible inherited xhigh for Carbon; unknown/empty-effort models keep xhigh; (b) keeps inherited model + Bot effort without probing.
  targets = [
    { memberId: modelOnlyBot.id, goal: '方向A-碳模型不兼容' },
    { memberId: customModelBot.id, goal: '方向A-离线自定义模型' },
    { memberId: noEffortsBot.id, goal: '方向A-空强度列表' },
    { memberId: effortOnlyBot.id, goal: '方向B-仅改强度' },
  ]
  await sendGroupMessage(native, room.id, '校验一轮', 'compat-r1')
  const aCarbon = byGoal('方向A-碳模型不兼容')
  const aCustom = byGoal('方向A-离线自定义模型')
  const aEmpty = byGoal('方向A-空强度列表')
  const bEffort = byGoal('方向B-仅改强度')
  assert.deepEqual({ model: aCarbon.model, effort: aCarbon.effort }, { model: 'gemini-4-carbon', effort: '' })
  assert.deepEqual(aCarbon.argv, [customExe, '--model', 'gemini-4-carbon', '-p', '只回复 OK'])
  assert.deepEqual({ model: aCustom.model, effort: aCustom.effort }, { model: 'my-offline-custom-model', effort: 'xhigh' })
  assert.deepEqual(aCustom.argv, [customExe, '--model', 'my-offline-custom-model', '--effort', 'xhigh', '-p', '只回复 OK'])
  assert.deepEqual({ model: aEmpty.model, effort: aEmpty.effort }, { model: 'gemini-pro-orchestrator-neon', effort: 'xhigh' })
  assert.deepEqual({ model: bEffort.model, effort: bEffort.effort }, { model: 'gemini-4-neon', effort: 'medium' })
  assert.deepEqual(bEffort.argv, [customExe, '--model', 'gemini-4-neon', '--effort', 'medium', '-p', '只回复 OK'])
  // probeModels called only for the 3 inherited-effort calls, never for Bot-overridden effort (b).
  assert.equal(probeCalls.length, 3)
  assert.deepEqual(probeCalls[0], { agentId: 'antigravity', executable: customExe, refresh: false })

  // Round 2: Compatible inherited effort (high) on Carbon is preserved.
  await native.command('cli-save', {
    id: connection.id, agentId: 'antigravity', name: 'Antigravity 兼容测试', executable: customExe, model: 'gemini-4-neon', effort: 'high',
  })
  seen.length = 0
  probeCalls.length = 0
  targets = [{ memberId: modelOnlyBot.id, goal: '方向A-碳模型兼容high' }]
  await sendGroupMessage(native, room.id, '校验二轮', 'compat-r2')
  const aHigh = byGoal('方向A-碳模型兼容high')
  assert.deepEqual({ model: aHigh.model, effort: aHigh.effort }, { model: 'gemini-4-carbon', effort: 'high' })
  assert.deepEqual(aHigh.argv, [customExe, '--model', 'gemini-4-carbon', '--effort', 'high', '-p', '只回复 OK'])

  // Round 3: Offline discovery failure and thrown discovery error never block dispatch.
  await native.command('cli-save', {
    id: connection.id, agentId: 'antigravity', name: 'Antigravity 兼容测试', executable: customExe, model: 'gemini-4-neon', effort: 'xhigh',
  })
  for (const [index, failure] of [
    { ok: false, supported: true, error: 'offline', models: [] },
    new Error('probe boom'),
  ].entries()) {
    probeResponse = failure
    seen.length = 0
    targets = [{ memberId: modelOnlyBot.id, goal: `方向A-离线容错-${index}` }]
    await sendGroupMessage(native, room.id, `离线容错-${index}`, `compat-offline-${index}`)
    const fallback = byGoal(`方向A-离线容错-${index}`)
    assert.deepEqual({ model: fallback.model, effort: fallback.effort }, { model: 'gemini-4-carbon', effort: 'xhigh' })
  }

  // Round 4: (b) Explicit Bot effort override on an incompatible inherited connection model is NOT blocked or discarded.
  probeResponse = {
    ok: true,
    supported: true,
    source: 'cache',
    models: [{ id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['low', 'medium', 'high'] }],
  }
  await native.command('cli-save', {
    id: connection.id, agentId: 'antigravity', name: 'Antigravity 兼容测试', executable: customExe, model: 'gemini-4-carbon', effort: 'high',
  })
  await native.command('bot', {
    id: effortOnlyBot.id, kind: 'cli', connectionId: connection.id, nickname: '仅改强度', cliModel: '', reasoningEffort: 'xhigh',
  })
  seen.length = 0
  probeCalls.length = 0
  targets = [{ memberId: effortOnlyBot.id, goal: '方向B-显式覆盖不阻断' }]
  await sendGroupMessage(native, room.id, '校验四轮', 'compat-r4')
  const bExplicit = byGoal('方向B-显式覆盖不阻断')
  assert.deepEqual({ model: bExplicit.model, effort: bExplicit.effort }, { model: 'gemini-4-carbon', effort: 'xhigh' })
  assert.deepEqual(bExplicit.argv, [customExe, '--model', 'gemini-4-carbon', '--effort', 'xhigh', '-p', '只回复 OK'])
  assert.equal(probeCalls.length, 0)

  // Round 5: Full index.js apply() -> native -> probeCliModels -> subprocess.spawn argv verification.
  const e2eDir = mkdtempSync(join(tmpdir(), 'conductor-agy-compat-e2e-'))
  const prevE2eHome = process.env.DSH_HOME
  process.env.DSH_HOME = e2eDir
  const e2eExe = join(e2eDir, 'agy-e2e.exe')
  const spawned = []
  let route
  const makeStream = () => { const s = new EventEmitter(); s.setEncoding = () => {}; return s }
  const host = {
    async resolveExecutable(cmd) { return cmd },
    spawn(options) {
      spawned.push(options.argv)
      const child = new EventEmitter()
      child.stdout = makeStream()
      child.stderr = makeStream()
      child.stdin = { end() {} }
      child.terminate = () => {}
      const isModels = options.argv[1] === 'models'
      child.done = new Promise(resolve => setImmediate(() => {
        child.stdout.emit('data', isModels
          ? 'gemini-4-neon-xhigh\ngemini-4-neon-medium\ngemini-4-carbon-high\ngemini-4-carbon-low\n'
          : 'OK\n')
        resolve({ exitCode: 0 })
      }))
      return child
    },
  }
  const sessions = new Map()
  const controller = {
    async create({ sessionId, cwd }) {
      const agent = {
        session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} },
        inject() {},
        followup(message) {
          eventBus.get('session/event')?.({ id: sessionId }, { type: 'user/message', data: message })
          void (async () => {
            eventBus.get('session/event')?.({ id: sessionId }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'ok' }] } } })
            eventBus.get('session/event')?.({ id: sessionId }, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
          })()
        },
      }
      sessions.set(sessionId, agent)
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: sessions.get(id) } },
  }
  const eventBus = new Map()
  try {
    apply({
      tools: { register() {} },
      effect(fn) { fn() },
      on(name, fn) { eventBus.set(name, fn); return () => eventBus.delete(name) },
      get(key) {
        if (key === 'subprocess') return host
        if (key === 'sessionController') return controller
        if (key === 'modelController') {
          return { catalog: async () => ({ groups: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'Model' }] }], default: null, failures: [] }) }
        }
        return undefined
      },
      inject(_deps, cb) {
        cb({
          connection: { admit: () => ({ peer: { principal: { kind: 'owner' } } }) },
          effect(fn) { fn() },
          webServer: { register(value) { route = value; return () => {} } },
        })
      },
    })
    const post = async (url, body) => {
      const res = { writeHead(status) { this.status = status }, end(data) { this.data = data } }
      await route.handler({
        method: 'POST', url, headers: { host: '127.0.0.1:56109' },
        async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) },
      }, res, { principal: { kind: 'owner' } })
      return JSON.parse(res.data)
    }
    const savedConn = (await post('/conductor/native/cli-save', {
      agentId: 'antigravity', name: 'E2E', executable: e2eExe, model: 'gemini-4-neon', effort: 'xhigh',
    })).connection
    const e2eLead = (await post('/conductor/native/bot', {
      model: 'm', provider: 'p', nickname: 'E2E主管',
    })).bot
    const botA = (await post('/conductor/native/bot', {
      kind: 'cli', connectionId: savedConn.id, nickname: 'A模型覆盖', cliModel: 'gemini-4-carbon', reasoningEffort: '',
    })).bot
    const botB = (await post('/conductor/native/bot', {
      kind: 'cli', connectionId: savedConn.id, nickname: 'B强度覆盖', cliModel: '', reasoningEffort: 'medium',
    })).bot
    const createRes = await post('/conductor/native/create', {
      title: 'E2E群', leadId: e2eLead.id, memberIds: [botA.id, botB.id],
    })
    const e2eRoom = createRes.room
    assert.ok(e2eRoom, JSON.stringify(createRes))

    const relay = eventBus.get('llm/stream')
    const runMsg = async (id, text) => {
      for await (const _chunk of relay({
        sessionId: e2eRoom.id,
        signal: AbortSignal.timeout(5000),
        messages: [{ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }],
      }, () => { throw Error('unexpected fallback') })) { /* drain */ }
    }
    // (a) Dispatch to botA: probes once, caches, drops incompatible inherited xhigh -> no --effort in spawned argv.
    await runMsg('e2e-a', `@${botA.nickname} 只回复 OK`)
    const modelsCalls = spawned.filter(argv => argv[1] === 'models')
    const runA = spawned.find(argv => argv[1] !== 'models')
    assert.equal(modelsCalls.length, 1)
    assert.deepEqual(modelsCalls[0], [e2eExe, 'models'])
    assert.equal(runA[0], e2eExe)
    assert.equal(runA.includes('--effort'), false)
    assert.equal(runA.includes('--model'), true)
    assert.equal(runA[runA.indexOf('--model') + 1], 'gemini-4-carbon')

    // (b) Dispatch to botB: inherits gemini-4-neon, applies Bot effort medium, does not re-probe.
    spawned.length = 0
    await runMsg('e2e-b', `@${botB.nickname} 只回复 OK`)
    assert.equal(spawned.filter(argv => argv[1] === 'models').length, 0)
    const runB = spawned[0]
    assert.equal(runB[0], e2eExe)
    assert.equal(runB[runB.indexOf('--model') + 1], 'gemini-4-neon')
    assert.equal(runB[runB.indexOf('--effort') + 1], 'medium')
  } finally {
    if (prevE2eHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevE2eHome
    rmSync(e2eDir, { recursive: true, force: true })
  }
})
