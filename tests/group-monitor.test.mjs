import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { createNativeGroups } from '../conductor-native.js'

function group(t, { prompt, rounds = [], agentId = 'cli', delivery, workerCwd } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-group-monitor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'rooms.json')
  const bots = [{ id: 'lead', nickname: 'Lead', provider: 'demo', model: 'demo' },
    { id: 'worker', nickname: 'Worker', provider: 'demo', model: 'demo' },
    { id: 'check', nickname: 'Check', modelName: 'CLI', kind: 'cli', connectionId: 'local' }]
  const rooms = ['a', 'b'].map(id => ({ id, title: 'Group', leadId: 'lead', projectEpoch: id, workerCwd: workerCwd || dir,
    members: bots.map(({ id }) => ({ id })), rounds: id === 'a' ? rounds : [] }))
  const directs = [{ id: 'private', direct: true, leadId: 'check', members: [{ id: 'check' }], workerCwd: dir, rounds: [] }]
  writeFileSync(file, JSON.stringify({ bots, rooms, directs, projects: {}, cliConnections: [{ id: 'local', agentId }] }))
  const agents = new Map(), launches = [], models = []
  const controller = {
    prompt,
    async create({ sessionId, cwd }) {
      const agent = { id: sessionId, session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} }, inject() {}, followup(message) {
          const emit = (type, data) => api.event(sessionId, { type, data })
          emit('user/message', message)
          models.push({ agent, emit, say: text => emit('assistant/message', { message: { content: [{ type: 'text', text }] } }),
            end: () => emit('turn/end', { reason: { kind: 'completed' } }) })
        } }
      agents.set(sessionId, agent)
      return { sessionId }
    },
    async resolveAgent(id) { return { agent: agents.get(id) } },
  }
  const options = { file, delivery, controller: () => controller,
    catalog: async () => ({ models: ['demo', 'new'].map(id => ({ id, provider: 'demo', name: id })) }),
    cli: { agents: [{ id: agentId }], timeouts: [30], run(input) {
      const run = Promise.withResolvers()
      launches.push({ ...run, ...input })
      return run.promise
    } } }
  const api = createNativeGroups(options)
  const send = async (id, text, sessionId = 'a', extra = []) => {
    const messages = [...extra, { id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }]
    for await (const _ of api.stream({ sessionId, messages, signal: AbortSignal.timeout(5000) })) {}
  }
  const view = async (roomId = 'a') => (await api.command('view', { roomId, headerOnly: true })).room
  return { api, controller, cli: options.cli, file, launches, models, send, view, restart: () => createNativeGroups(options) }
}

test('group progress is scoped to a room, target and attempt, never a shared CLI profile', async t => {
  const { api, file, launches, send, view } = group(t)
  const first = send('one', '@Check private-task')
  const second = send('one', '@Check another', 'b')
  const dm = send('one', 'private', 'private')
  await setImmediate()
  const [a, b, direct] = launches
  const poll = ifRevision => api.command('view', { roomId: 'a', headerOnly: true, ifRevision })
  const before = await poll('')
  assert.equal(before.room.monitor.rows[0].phase, 'starting')
  const nav = await api.command('navigation', { ifRevision: '' })
  assert.deepEqual(nav.rooms.find(r => r.id === 'a').monitor, { running: 1, waiting: 0, failed: 0, total: 1, done: 0 })
  const at = Date.now()
  a.onProgress({ at, bytes: 0 })
  assert.equal((await view()).monitor.rows[0].lastOutputAt, undefined)
  a.onProgress({ at, bytes: 12, text: 'private-output' })
  a.onProgress({ at: at - 100, bytes: 3 })
  const after = await poll(before.revision)
  const row = after.room.monitor.rows[0]
  assert.equal(row.phase, 'working')
  assert.equal(row.outputBytes, 12)
  assert.equal(row.lastOutputAt, at)
  assert.equal(after.room.latestRound.targets[0].startedAt, row.startedAt)
  assert.ok(Number.isFinite(row.startedAt))
  assert.doesNotMatch(JSON.stringify(after.room.monitor), /private|text|requestId|executable|cwd/)
  assert.equal((await view('b')).monitor.rows[0].lastOutputAt, undefined)
  assert.deepEqual(await poll(after.revision), { unchanged: true })
  assert.deepEqual(await api.command('navigation', { ifRevision: nav.revision }), { unchanged: true })
  a.resolve('done')
  await first
  const finished = await poll(after.revision)
  assert.equal(finished.room.monitor.done, 1)
  assert.ok(finished.room.monitor.rows[0].endedAt >= row.startedAt)
  a.onProgress({ at: at + 5000, bytes: 999 })
  assert.deepEqual(await poll(finished.revision), { unchanged: true })
  b.resolve('done')
  direct.resolve('done')
  await Promise.all([second, dm])
  assert.doesNotMatch(readFileSync(file, 'utf8'), /outputBytes|lastOutputAt|private-output|"monitor"/)
})

test('a supervisor and parallel workers report separate progress and exact in-room approval and question ids', async t => {
  const { api, launches, send, view, models } = group(t)
  const response = send('work', 'coordinate')
  await setImmediate()
  const [lead] = models
  const work = api.delegate(lead.agent.id, [{ memberId: 'worker', goal: 'write' }, { memberId: 'check', goal: 'test' }])
  await setImmediate()
  const worker = models[1]
  worker.emit('assistant/live-chunk', { chunk: { type: 'reasoning-delta', text: 'private thought' } })
  worker.emit('assistant/live-chunk', { chunk: { type: 'text-delta', text: '你' } })
  assert.equal((await view()).monitor.rows[1].outputBytes, 3)
  worker.say('你')
  worker.emit('tool/call', { callId: 'op', name: 'test', arguments: 'hidden arguments' })
  const rows = async () => (await view()).monitor.rows
  let [boss, assistant, cli] = await rows()
  assert.equal(boss.phase, 'delegating')
  assert.equal(assistant.phase, 'tool')
  assert.equal(assistant.outputBytes, 3)
  assert.equal(cli.memberId, 'check')
  assert.equal(cli.roundKey, 'work')
  const gate = Promise.withResolvers()
  const approval = api.observeApproval({ agent: worker.agent, toolName: 'test', callId: 'op' }, () => gate.promise)
  const question = api.askGroupQuestion({ agent: lead.agent, questions: [{ id: 'q', question: 'hidden question' }] })
  const { approvals, questions } = await api.command('questions', { roomId: 'a' })
  const waiting = await view()
  assert.equal(waiting.monitor.waiting, 2)
  assert.equal(waiting.monitor.running, 1)
  assert.equal(waiting.monitor.rows[0].attentionId, questions[0].id)
  assert.equal(waiting.monitor.rows[0].waiting, 'question')
  assert.equal(waiting.monitor.rows[1].attentionId, approvals[0].id)
  assert.equal(waiting.latestRound.tasks[0].attentionId, approvals[0].id)
  assert.equal(waiting.monitor.rows[1].waiting, 'approval')
  assert.doesNotMatch(JSON.stringify(waiting.monitor), /hidden|你|write|test/)
  assert.equal((await view('b')).monitor, undefined)
  await api.command('answer-question', { roomId: 'a', questionId: questions[0].id, answers: [{ id: 'q', custom: 'go' }] })
  gate.resolve()
  await Promise.all([approval, question])
  worker.emit('tool/result', { callId: 'op' })
  worker.say('done')
  worker.end()
  launches[0].onProgress({ at: Date.now(), bytes: 10 })
  launches[0].reject(Object.assign(Error('timed out'), { partialOutput: 'partial output' }))
  await work
  const done = await api.command('view', { roomId: 'a' })
  assert.equal(done.room.monitor.rows[0].phase, 'summarizing')
  assert.equal(done.room.monitor.rows[1].outputBytes, 7)
  assert.equal(done.room.monitor.rows[2].timedOut, true)
  assert.equal(done.room.monitor.rows[2].hasPartial, true)
  assert.equal(done.room.work.find(task => task.id === cli.taskId).outputBytes, 10)
  lead.say('ready')
  lead.end()
  await response
  const final = await view()
  assert.equal(final.monitor.done, 2)
  assert.equal(final.monitor.failed, 1)
  assert.equal(final.monitor.running, 0)
  assert.equal(final.monitor.waiting, 0)
})

test('overlapping rounds, failed retry submission, restarts and epoch changes do not revive stale work', async t => {
  const gate = Promise.withResolvers()
  const { api, launches, send, view, models, restart } = group(t, { prompt: () => gate.promise })
  const earlier = send('first', '@Check test')
  await setImmediate()
  const later = send('second', '@Worker other')
  await setImmediate()
  assert.deepEqual((await view()).monitor.rows.map(row => row.roundKey), ['second', 'first'])
  launches[0].resolve('ok')
  await earlier
  models[0].emit('turn/end', { reason: { kind: 'aborted', error: { message: 'timeout' } } })
  await later
  const failed = (await view()).monitor
  assert.equal(failed.total, 1)
  assert.equal(failed.failed, 1)
  const id = failed.rows[0].attentionId
  assert.ok(id)
  assert.equal(id, (await api.command('view', { roomId: 'a' })).room.deliveries[0].attentionId)
  const retry = () => api.command('retry', { roomId: 'a', expectedDeliveryIds: [id] })
  const once = retry()
  await assert.rejects(retry(), /重试|投递状态/)
  gate.reject(Error('host offline'))
  await assert.rejects(once, /host offline/)
  await assert.rejects(retry(), /host offline/)
  const restarted = restart()
  assert.equal((await restarted.command('view', { roomId: 'a' })).room.monitor.running, 0)
  await api.command('project', { roomId: 'a', workspaceId: '' })
  assert.equal((await view()).monitor, undefined)
})

test('only the latest assignment attempt is counted, and pending reviews remain actionable', async t => {
  const tasks = [
    { id: 'initial', memberId: 'check', status: 'failed', error: 'timeout' },
    { id: 'replacement', memberId: 'check', parentTaskId: 'initial', manualRetry: true, status: 'done', reply: 'ok' },
    { id: 'skipped', memberId: 'worker', status: 'failed', skipped: true },
    { id: 'review', memberId: 'worker', status: 'done', reply: 'private result', autoReview: true, reviewStatus: 'suggested' },
  ]
  const { view, api } = group(t, { rounds: [{ key: 'job', projectEpoch: 'a', coordinatorId: 'lead',
    targets: [{ id: 'lead', reply: 'summary', tasks }] }] })
  const { monitor } = await view()
  assert.deepEqual(monitor.rows.map(r => r.taskId), [undefined, 'replacement', 'skipped', 'review'])
  assert.equal(monitor.rows.at(-1).reviewStatus, 'suggested')
  assert.equal(monitor.rows[1].supplemented, true)
  assert.equal(monitor.rows[2].skipped, true)
  assert.doesNotMatch(JSON.stringify(monitor), /private result|summary/)
  const nav = (await api.command('navigation')).rooms.find(r => r.id === 'a')
  assert.deepEqual(nav.monitor, { total: 3, waiting: 1, running: 0, failed: 0, done: 2 })
})

test('a retry clears previous timing and old callbacks cannot attach to the next run', async t => {
  const { launches, send, view } = group(t)
  const text = '@Check test'
  const earlier = send('first', text)
  await setImmediate()
  launches[0].onProgress({ bytes: 20, at: Date.now() })
  launches[0].reject(Error('timeout'))
  await earlier
  assert.equal((await view()).monitor.rows[0].outputBytes, 20)
  const retry = send('retry', '重试失败投递 first', 'a', [
    { id: 'first', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] },
  ])
  await setImmediate()
  launches[0].onProgress({ bytes: 40, at: Date.now() })
  const row = (await view()).monitor.rows[0]
  assert.equal(row.outputBytes, undefined)
  assert.equal(row.attentionId, undefined)
  assert.equal(row.status, 'running')
  launches[1].onProgress({ bytes: 5, at: Date.now() })
  launches[1].resolve('ok')
  await retry
  assert.equal((await view()).monitor.rows[0].outputBytes, 5)
})

test('an incomplete receipt after restart never invents live progress or a retry entitlement', async t => {
  const { view, api, launches } = group(t, { rounds: [
    { key: 'old', projectEpoch: 'previous', targets: [{ id: 'lead', reply: 'old result' }] },
    { key: 'missing', projectEpoch: 'a', targets: [{ id: 'check' }] },
  ] })
  const { monitor } = await view()
  assert.equal(monitor.running, 0)
  assert.equal(monitor.rows.length, 1)
  assert.equal(monitor.rows[0].status, 'interrupted')
  assert.equal(monitor.rows[0].needsCheck, true)
  assert.equal(monitor.rows[0].attentionId, undefined)
  await assert.rejects(api.command('retry', { roomId: 'a' }), /没有待重试/)
  assert.equal(launches.length, 0)
})

function failedRound(t, overrides = {}) {
  const prompts = []
  const rounds = [{ key: 'original', projectEpoch: 'a', text: '@Worker @Check test', targets: [
    { id: 'worker', name: 'Worker', error: 'timeout' },
    { id: 'check', name: 'Check', error: 'timeout', partial: 'old output' },
    { id: 'lead', name: 'Lead', reply: 'already done' },
  ] }]
  const f = group(t, { rounds, prompt: request => prompts.push(request), ...overrides })
  const request = async () => {
    const { room } = await f.api.command('view', { roomId: 'a' })
    return { roomId: 'a', expectedEpoch: 'a',
      expectedDeliveryIds: room.deliveries.filter(item => item.error).map(item => item.attentionId) }
  }
  const play = async (prompt, api = f.api, request = prompt.requestId, room = 'a') => {
    const user = (rpcId, content) => ({ role: 'user', source: { kind: 'user', rpcId }, content })
    const messages = [user('original', [{ type: 'text', text: rounds[0].text }]), user(request, prompt.content)]
    const chunks = []
    for await (const part of api.stream({ sessionId: room, messages, signal: AbortSignal.timeout(3000) })) {
      if (part.type === 'text-delta') chunks.push(part.text)
    }
    return chunks.join('\n')
  }
  return { ...f, prompts, play, request }
}

test('retry one failed mention without rerunning siblings, then retry the remaining failed delivery', async t => {
  const { api, request, prompts, play, models, launches, view } = failedRound(t)
  const before = await request()
  const [worker, cli] = before.expectedDeliveryIds
  const single = { ...before, onlyDeliveryId: cli }
  for (const change of [{ onlyDeliveryId: '' }, { onlyDeliveryId: 'other' }, { expectedEpoch: undefined },
    { expectedDeliveryIds: undefined }, { expectedDeliveryIds: [cli] }, { expectedDeliveryIds: [cli, worker] }]) {
    await assert.rejects(api.command('retry', { ...single, ...change }), /变更/)
  }
  assert.equal(prompts.length, 0)
  await api.command('retry', single)
  assert.match(prompts[0].content[0].text, /仅重试.*Check/)
  const running = play(prompts[0])
  await setImmediate()
  assert.equal(models.length, 0)
  assert.equal(launches.length, 1)
  assert.match(launches[0].task, /@Worker @Check test/)
  const during = (await view()).monitor
  assert.deepEqual(during.rows.map(row => row.status), ['failed', 'running', 'done'])
  assert.equal(during.rows[0].attentionId, undefined)
  assert.equal(during.failed, 1)
  assert.equal((await api.command('navigation')).rooms.find(room => room.id === 'a').monitor.failed, 1)
  launches[0].resolve('ok')
  assert.doesNotMatch(await running, /already done|Worker/)
  assert.deepEqual((await request()).expectedDeliveryIds, [worker])
  await assert.rejects(api.command('retry', single), /变更/)
  assert.match(await play(prompts[0]), /变更/)
  assert.equal(launches.length, 1)
  assert.equal(models.length, 0)
  await api.command('retry', await request())
  assert.equal(prompts[1].content[0].text, '重试已确认的失败投递 · 1 项')
  const remaining = play(prompts[1])
  await setImmediate()
  models[0].say('worker done')
  models[0].end()
  await remaining
  assert.equal(launches.length, 1)
  assert.equal((await view()).monitor.done, 3)
})

test('a queued batch cannot grow to include a second recipient who failed after the click', async t => {
  const prompts = []
  const { api, send, launches, models, view } = group(t, { prompt: req => prompts.push(req) })
  const original = '@Worker @Check test'
  const inFlight = send('original', original)
  await setImmediate()
  launches[0].reject(Error('timeout'))
  await setImmediate()
  const receipt = (await view()).monitor.rows.find(row => row.memberId === 'check')
  assert.ok(receipt.attentionId)
  await api.command('retry', { roomId: 'a', expectedEpoch: 'a', expectedDeliveryIds: [receipt.attentionId] })
  models[0].emit('turn/end', { reason: { kind: 'aborted', error: { message: 'timeout' } } })
  await inFlight
  assert.equal((await view()).monitor.failed, 2)
  const [queued] = prompts
  const messages = [{ id: 'original', content: [{ type: 'text', text: original }] },
    { id: queued.requestId, content: queued.content }].map(item => ({ ...item, role: 'user', source: { kind: 'user' } }))
  for (let attempt = 0; attempt < 2; attempt++) {
    let result = ''
    for await (const part of api.stream({ sessionId: 'a', messages, signal: AbortSignal.timeout(1000) })) {
      if (part.type === 'text-delta') result += part.text
    }
    assert.match(result, /变更/)
  }
  assert.equal(models.length, 1)
  assert.equal(launches.length, 1)
})

test('a queued one-off retry cannot be replayed, edited to retry everyone, or cross room and project boundaries', async t => {
  const { api, request, prompts, play, models, launches, restart } = failedRound(t)
  const before = await request()
  const single = { ...before, onlyDeliveryId: before.expectedDeliveryIds[1] }
  await api.command('retry', single)
  assert.match(await play(prompts[0], restart()), /变更/)
  assert.match(await play(prompts[0], api, 'stale-id'), /变更/)
  assert.match(await play(prompts[0], api, prompts[0].requestId, 'b'), /变更/)
  assert.match(await play({ ...prompts[0], content: [{ type: 'text', text: '重试失败投递 original' }] }), /变更/)
  await api.command('retry', single)
  await api.command('project', { roomId: 'a', workspaceId: '' })
  assert.match(await play(prompts[1]), /项目|变更/)
  assert.equal(models.length + launches.length, 0)
})

test('a selected timeout gets a fresh receipt and all other failed receipts are retained', async t => {
  const { api, request, prompts, play, models, launches, view } = failedRound(t)
  const before = await request()
  await api.command('retry', { ...before, onlyDeliveryId: before.expectedDeliveryIds[1] })
  const running = play(prompts[0])
  await setImmediate()
  launches[0].reject(Object.assign(Error('timed out'), { partialOutput: 'partial' }))
  await running
  assert.equal(models.length, 0)
  const after = await request()
  assert.equal(after.expectedDeliveryIds[0], before.expectedDeliveryIds[0])
  assert.notEqual(after.expectedDeliveryIds[1], before.expectedDeliveryIds[1])
  const row = (await view()).monitor.rows[1]
  assert.equal(row.timedOut, true)
  assert.equal(row.hasPartial, true)
  assert.equal(row.attentionId, after.expectedDeliveryIds[1])
})

test('changing a CLI program after confirming a single retry blocks dispatch', async t => {
  const { api, request, prompts, play, models, launches } = failedRound(t)
  const before = await request()
  await api.command('retry', { ...before, onlyDeliveryId: before.expectedDeliveryIds[1] })
  await api.command('cli-save', { id: 'local', agentId: 'cli', name: 'Changed', executable: join(tmpdir(), 'new-program') })
  assert.match(await play(prompts[0]), /变更/)
  assert.equal(launches.length + models.length, 0)
})

for (const change of ['none', 'model', 'remove', 'remove and rejoin', 'model during batch']) {
  test('a retry waiting for an existing member session rechecks its recipient: ' + change, async t => {
    const { api, controller, request, prompts, play, models, launches, send, view } = failedRound(t, { rounds: [] })
    const first = send('original', '@Worker @Check test')
    await setImmediate()
    const [{ agent, emit, end }] = models
    emit('turn/end', { reason: { kind: 'aborted' } })
    launches[0].reject(Error('timeout'))
    await first

    const before = await request()
    const worker = (await view()).monitor.rows.find(row => row.memberId === 'worker')
    const batch = change === 'model during batch'
    await api.command('retry', batch ? before : { ...before, onlyDeliveryId: worker.attentionId })
    const entered = Promise.withResolvers(), gate = Promise.withResolvers()
    controller.resolveAgent = async id => {
      assert.equal(id, agent.id)
      entered.resolve()
      await gate.promise
      return { agent }
    }
    const calls = []
    agent.model.select = ({ model }) => calls.push(model)
    agent.inject = () => calls.push('inject')
    agent.followup = message => { calls.push('followup'); emit('user/message', message); end() }
    const running = play(prompts[0])
    await entered.promise
    if (change.startsWith('model')) await api.command('bot', { id: 'worker', provider: 'demo', model: 'new', nickname: 'Worker' })
    if (change.startsWith('remove')) await api.command('remove', { roomId: 'a', id: 'worker' })
    if (change === 'remove and rejoin') await api.command('member', { roomId: 'a', id: 'worker' })
    if (batch) launches[1].resolve('other worker done')
    gate.resolve()
    const result = await running
    assert.deepEqual(calls, change === 'none' ? ['demo', 'inject', 'followup'] : [])
    if (change !== 'none') assert.match(result, /变更/)
    assert.equal(launches.length, batch ? 2 : 1)
    if (batch) assert.match(result, /other worker done/)
    assert.equal((await view()).latestRound.targets.find(row => row.id === 'worker').status,
      change === 'none' ? 'done' : 'failed')
  })
}

test('a group retry checks the CLI binding again after executable lookup and before spawn', async t => {
  const { api, cli, request, prompts, play } = failedRound(t)
  const entered = Promise.withResolvers(), gate = Promise.withResolvers()
  let spawned = false
  cli.run = async ({ checkGrant }) => {
    entered.resolve()
    await gate.promise
    checkGrant()
    spawned = true
    return 'done'
  }
  const before = await request()
  await api.command('retry', { ...before, onlyDeliveryId: before.expectedDeliveryIds[1] })
  const running = play(prompts[0])
  await entered.promise
  await api.command('cli-save', { id: 'local', agentId: 'cli', name: 'Changed', executable: join(tmpdir(), 'new-program') })
  gate.resolve()
  assert.match(await running, /变更/)
  assert.equal(spawned, false)
})

test('a silent retry keeps old partial output only in the originating attempt’s detail history', async t => {
  const { api, request, prompts, play, launches, view, restart } = failedRound(t)
  const before = await request()
  await api.command('retry', { ...before, onlyDeliveryId: before.expectedDeliveryIds[1] })
  const running = play(prompts[0])
  await setImmediate()
  launches[0].reject(Error('empty failure'))
  const result = await running
  assert.match(result, /empty failure/)
  assert.doesNotMatch(result, /old output/)
  const header = await view()
  assert.doesNotMatch(JSON.stringify(header), /old output|partialHistory/)
  assert.equal(header.monitor.rows[1].hasPartial, false)
  assert.equal(header.monitor.rows[1].outputBytes, undefined)
  for (const instance of [api, restart()]) {
    const { room } = await instance.command('view', { roomId: 'a' })
    const failed = room.deliveries[1]
    assert.equal(failed.error, 'empty failure')
    assert.notEqual(failed.attentionId, before.expectedDeliveryIds[1])
    assert.equal(failed.partial, undefined)
    assert.deepEqual(failed.partialHistory, [{ attempt: 1, error: 'timeout', partial: 'old output' }])
  }
})

test('partial history keeps the last three outputs with attempt numbers even across silent retries', async t => {
  const { api, request, prompts, play, launches, restart } = failedRound(t)
  for (let attempt = 2; attempt <= 6; attempt++) {
    const data = await request()
    await api.command('retry', { ...data, onlyDeliveryId: data.expectedDeliveryIds[1] })
    const running = play(prompts.at(-1))
    await setImmediate()
    if (attempt === 6) launches.at(-1).resolve('complete')
    else launches.at(-1).reject(Object.assign(Error('failure ' + attempt),
      attempt === 4 ? {} : { partialOutput: 'partial ' + attempt }))
    const result = await running
    if (attempt === 4 || attempt === 6) assert.doesNotMatch(result, /partial/)
  }
  const { room } = await restart().command('view', { roomId: 'a' })
  const done = room.deliveries[1]
  assert.equal(done.delivered, true)
  assert.equal(done.partial, undefined)
  assert.deepEqual(done.partialHistory, [2, 3, 5].map(attempt => ({
    attempt, error: 'failure ' + attempt, partial: 'partial ' + attempt,
  })))
})

for (const single of [true, false]) {
  test('a rejected replacement cannot revoke an accepted ' + (single ? 'single' : 'batch') + ' retry', async t => {
    const { api, controller, request, prompts, play, launches, models } = failedRound(t)
    const data = await request()
    if (single) data.onlyDeliveryId = data.expectedDeliveryIds[1]
    await api.command('retry', data)
    controller.prompt = async request => { prompts.push(request); throw Error('host offline') }
    await assert.rejects(api.command('retry', data), /host offline/)
    assert.match(await play(prompts[1]), /变更/)
    const running = play(prompts[0])
    await setImmediate()
    assert.equal(launches.length, 1)
    assert.equal(models.length, single ? 0 : 1)
    launches[0].resolve('done')
    models[0]?.end()
    assert.doesNotMatch(await running, /变更/)
    assert.match(await play(prompts[0]), /变更/)
  })
}

test('an accepted batch supersedes an overlapping queued single retry, once', async t => {
  const { api, request, prompts, play, launches, models } = failedRound(t)
  const data = await request()
  await api.command('retry', { ...data, onlyDeliveryId: data.expectedDeliveryIds[1] })
  await api.command('retry', data)
  assert.match(await play(prompts[0]), /变更/)
  const running = play(prompts[1])
  await setImmediate()
  assert.equal(launches.length, 1)
  assert.equal(models.length, 1)
  launches[0].resolve('done')
  models[0].end()
  assert.doesNotMatch(await running, /变更/)
  assert.match(await play(prompts[1]), /变更/)
})

const folderRequired = () => Object.assign(Error('Codex could not verify Git repository'), { code: 'CODEX_GIT_REQUIRED' })
const folders = async (api, roomId = 'a') => (await api.command('questions', { roomId })).codexFolders
const decide = (api, entry, changes) => api.command('codex-folder-decision', {
  roomId: entry.roomId, requestId: entry.id, cwd: entry.cwd, expectedEpoch: entry.projectEpoch,
  decision: 'allow-once', ...changes,
})

test('Codex asks only after explicit refusal and retries one live mention without persisting the grant', async t => {
  const { api, launches, send, view, restart, file } = group(t, { agentId: 'codex' })
  const response = send('one', '@Check check this folder')
  await setImmediate()
  const [first] = launches
  assert.equal(first.confirmedCodexCwd, undefined)
  first.reject(folderRequired())
  await setImmediate()
  const [entry] = await folders(api)
  assert.equal(entry.task, '@Check check this folder')
  assert.equal(entry.botId, 'check')
  const nav = (await api.command('navigation')).rooms.find(r => r.id === 'a')
  assert.equal(nav.attention, 'approval')
  assert.equal(nav.attentionId, entry.id)
  assert.equal(nav.monitor.waiting, 1)
  assert.equal((await view()).monitor.rows[0].attentionId, entry.id)
  assert.ok(!JSON.stringify(nav).includes(entry.cwd))
  assert.ok(!readFileSync(file, 'utf8').includes(entry.id))
  assert.deepEqual(await folders(api, 'b'), [])
  for (const change of [{ roomId: 'b', expectedEpoch: 'b' }, { decision: true }, { cwd: '.' },
    { requestId: 'other' }, { expectedEpoch: undefined }]) {
    await assert.rejects(decide(api, entry, change))
  }
  await assert.rejects(api.command('answer-question', { roomId: 'a', questionId: entry.id, answers: [] }))
  assert.equal(launches.length, 1)
  await decide(api, entry)
  await assert.rejects(decide(api, entry))
  await setImmediate()
  assert.equal(launches.length, 2)
  const retry = launches[1]
  assert.equal(retry.task, first.task)
  assert.equal(retry.confirmedCodexCwd, first.cwd)
  assert.deepEqual(retry.connection, first.connection)
  assert.equal(retry.cwd, first.cwd)
  retry.checkGrant()
  retry.resolve('complete')
  await response
  assert.equal((await view()).monitor.done, 1)
  assert.deepEqual(await folders(api), [])
  const second = send('two', '@Check repeat')
  await setImmediate()
  assert.equal(launches[2].confirmedCodexCwd, undefined)
  launches[2].reject(Error('Codex could not verify Git repository'))
  await second
  assert.equal(launches.length, 3)
  await assert.rejects(decide(restart(), entry))
})

test('delegated Codex folder confirmation resumes the same goal, keeps location out of model replies and expires on abort', async t => {
  const { api, send, launches, view, models } = group(t, { agentId: 'codex' })
  const response = send('work', 'let the supervisor plan')
  await setImmediate()
  const [lead] = models
  const run = goal => api.delegate(lead.agent.id, [{ memberId: 'check', goal }])
  const first = run('verify')
  await setImmediate()
  launches[0].reject(folderRequired())
  await setImmediate()
  const [entry] = await folders(api)
  assert.equal(entry.task, 'verify')
  assert.equal((await view()).latestRound.tasks[0].attentionId, entry.id)
  await decide(api, entry)
  await setImmediate()
  assert.equal(launches[1].confirmedCodexCwd, launches[0].cwd)
  launches[1].resolve('good')
  const result = await first
  assert.ok(!result.includes(entry.cwd))
  assert.equal(JSON.parse(result)[0].status, 'done')
  const stop = new AbortController()
  const next = api.delegate(lead.agent.id, [{ memberId: 'check', goal: 'another' }], stop.signal)
  await setImmediate()
  assert.equal(launches[2].confirmedCodexCwd, undefined)
  launches[2].reject(folderRequired())
  await setImmediate()
  const [aborted] = await folders(api)
  stop.abort()
  assert.equal(JSON.parse(await next)[0].status, 'failed')
  await assert.rejects(decide(api, aborted))
  assert.equal(launches.length, 3)
  lead.end()
  await response
})

test('direct chat shows its own one-shot Codex request and cancellation never starts another process', async t => {
  const { api, launches, send } = group(t, { agentId: 'codex' })
  const response = send('one', 'verify this', 'private')
  await setImmediate()
  launches[0].reject(folderRequired())
  await setImmediate()
  const [entry] = await folders(api, 'private')
  assert.ok(entry.direct)
  assert.equal((await api.command('navigation')).directs[0].hasApproval, true)
  assert.deepEqual(await folders(api), [])
  await decide(api, entry, { decision: 'cancel' })
  await response
  assert.equal(launches.length, 1)
  assert.ok(!(await api.command('navigation')).directs[0].hasApproval)
  await assert.rejects(decide(api, entry))
})

test('Codex checks binding after confirmation and again at launch, unrelated CLIs never get the exception', async t => {
  for (const action of ['change', 'change-at-launch', 'other-cli', 'rejected-again', 'timeout']) {
    const { api, launches, send, view } = group(t, {
      agentId: action === 'other-cli' ? 'cli' : 'codex', delivery: action === 'timeout' ? { approvalMs: 20 } : undefined,
    })
    const response = send('one', '@Check verify')
    await setImmediate()
    launches[0].reject(folderRequired())
    const change = () => api.command('cli-save', { id: 'local', agentId: 'codex', name: 'Changed', executable: join(tmpdir(), 'changed') })
    if (action !== 'other-cli' && action !== 'timeout') {
      await setImmediate()
      const [entry] = await folders(api)
      if (action === 'change') await change()
      await decide(api, entry)
      await setImmediate()
      if (action === 'change-at-launch') {
        await change()
        assert.throws(launches[1].checkGrant, /变更/)
        launches[1].reject(Error('cancelled'))
      } else if (action === 'rejected-again') launches[1].reject(folderRequired())
    }
    await response
    assert.equal(launches.length, ['change-at-launch', 'rejected-again'].includes(action) ? 2 : 1)
    assert.equal((await view()).monitor.failed, 1)
    assert.deepEqual(await folders(api), [])
  }
})

test('a replacement directory at the same path invalidates Codex confirmation', async t => {
  const root = mkdtempSync(join(tmpdir(), 'codex-folder-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const workerCwd = join(root, 'example project')
  mkdirSync(workerCwd)
  const { api, send, launches, view } = group(t, { agentId: 'codex', workerCwd })
  const response = send('example', '@Check verify')
  await setImmediate()
  launches[0].reject(folderRequired())
  await setImmediate()
  const [entry] = await folders(api)
  renameSync(workerCwd, join(root, 'old'))
  mkdirSync(workerCwd)
  await decide(api, entry)
  await response
  assert.equal((await view()).monitor.failed, 1)
  assert.equal(launches.length, 1)
  assert.deepEqual(await folders(api), [])
})
