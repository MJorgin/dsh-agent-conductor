import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

const reply = (emit, text) => {
  emit('assistant/message', { message: { content: [{ type: 'text', text }] } })
  emit('turn/end', { reason: { kind: 'completed' } })
}

async function harness(t, { delivery, behaviour, modelInfo }) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-delivery-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessions = new Map()
  let native
  const file = join(dir, 'groups.json')
  const controller = () => ({
    async create({ sessionId, cwd }) {
      const history = []
      const agent = {
        id: sessionId,
        session: { header: { cwd }, snapshotEvents: () => history },
        model: { select(selection) { this.current = selection.model } },
        status: 'idle',
        cancelled: false,
        cancel() { this.cancelled = true },
        inject() {},
        followup(message) {
          const emit = (type, data) => {
            const ev = { type, data, time: Date.now() }
            history.push(ev)
            native.event(sessionId, ev)
          }
          emit('user/message', message)
          behaviour({ emit, agent, sessionId, native, message })
        },
      }
      sessions.set(sessionId, agent)
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: sessions.get(id) } },
  })
  native = createNativeGroups({
    file,
    controller,
    modelInfo,
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' },
      { id: 'vision', provider: 'p', name: 'Vision' }] }),
    delivery,
  })
  const lead = (await native.command('bot', { provider: 'p', model: 'm', nickname: '主管' })).bot
  const { room } = await native.command('create', { title: '投递', leadId: lead.id })
  const send = async (messages, signal = AbortSignal.timeout(3000)) => {
    const chunks = []
    for await (const chunk of native.stream({ sessionId: room.id, signal, messages }, () => {
      throw Error('default model called')
    })) {
      if (chunk.type === 'text-delta') chunks.push(chunk.text)
    }
    return chunks.join('\n')
  }
  const message = (id, text) => ({ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user', rpcId: id } })
  const state = () => JSON.parse(readFileSync(file, 'utf8'))
  return { native, room, send, message, state }
}

test('a successful text round clears an unsupported image retry without erasing its error (#32)', async t => {
  const { native, room, send, message, state } = await harness(t, {
    modelInfo: () => ({ inputModalities: ['text'] }),
    behaviour: ({ emit }) => reply(emit, '文字已收到'),
  })
  const image = message('photo', '看一下图片')
  image.content.push({ type: 'image' })
  const data = { roomId: room.id }
  const view = async () => (await native.command('view', data)).room
  const row = async () => (await native.command('navigation')).rooms[0]

  assert.match(await send([image]), /投递失败：绑定的模型不支持图片输入/)
  assert.equal((await row()).attention, 'delivery')
  assert.equal((await view()).failed, true)
  const original = state().rooms[0].rounds[0]

  assert.match(await send([image, message('text', '改用文字')]), /文字已收到/)
  assert.equal((await row()).attention, undefined)
  assert.equal((await view()).failed, false)
  assert.equal((await view()).deliveries, undefined)
  await assert.rejects(native.command('retry', data), /没有待重试的投递/)
  assert.deepEqual(state().rooms[0].rounds[0], original)
})

test('image failures explain both alternatives and the original image can be retried after rebinding', async t => {
  const received = []
  const { native, room, send, message, state } = await harness(t, {
    modelInfo: ({ model }) => ({ inputModalities: model === 'vision' ? ['text', 'image'] : ['text'] }),
    behaviour({ emit, agent, message }) {
      received.push([agent.model.current, message.content])
      reply(emit, '看到了')
    },
  })
  const image = message('photo', '看一下图片')
  image.content.push({ type: 'image', data: 'sample' })
  const data = { roomId: room.id }
  assert.match(await send([image]), /模型与连接.*支持图片的模型.*纯文字/)
  const failed = (await native.command('view', data)).room
  assert.match(failed.deliveries[0].error, /支持图片的模型/)
  assert.equal(state().bots[0].model, 'm')
  await native.command('bot', { id: room.leadId, provider: 'p', model: 'vision', nickname: '主管' })
  assert.deepEqual(received, [])
  assert.match(await send([image, message('again', '重试失败投递 photo')]), /看到了/)
  assert.deepEqual(received, [['vision', image.content]])
  assert.equal((await native.command('view', data)).room.failed, false)
})

test('a delivery that goes quiet is interrupted, and retrying runs instead of failing on an old turn', async t => {
  let attempts = 0
  const { native, room, send, message, state } = await harness(t, {
    delivery: { idleMs: 60, maxMs: 3000 },
    behaviour({ emit }) {
      attempts += 1
      if (attempts > 1) reply(emit, '这次答上了')
    },
  })

  const first = await send([message('q1', '帮我看看')], AbortSignal.timeout(3000))
  assert.match(first, /投递失败：投递中断/)
  assert.match(first, /没有新进展/)
  const failed = state().rooms[0].rounds[0].targets[0]
  assert.match(failed.error, /投递中断/)
  assert.equal(failed.requestId, undefined)
  const status = async () => (await native.command('navigation')).rooms.find(r => r.id === room.id).attention
  assert.equal(await status(), 'delivery')

  const second = await send([message('q1', '帮我看看'), message('r1', '重试失败投递 q1')], AbortSignal.timeout(3000))
  assert.match(second, /这次答上了/)
  assert.equal(await status(), undefined)
  assert.equal(state().rooms[0].rounds[0].targets[0].error, undefined)
  assert.equal(attempts, 2)
  assert.ok(room.id)
  assert.ok(native)
})

test('an interrupted delivery keeps the answer it already had', async t => {
  const { send, message } = await harness(t, {
    delivery: { idleMs: 60, maxMs: 3000 },
    behaviour({ emit }) {
      emit('assistant/message', { message: { content: [{ type: 'text', text: '前半段已经写完' }] } })
    },
  })
  const output = await send([message('q2', '写一半就好')], AbortSignal.timeout(3000))
  assert.match(output, /投递失败：投递中断/)
  assert.match(output, /前半段已经写完/)
})

test('a delivery that keeps producing events is never interrupted', async t => {
  const { send, message } = await harness(t, {
    delivery: { idleMs: 70, maxMs: 3000 },
    behaviour({ emit }) {
      let tick = 0
      const timer = setInterval(() => {
        tick += 1
        emit('assistant/message', { message: { content: [{ type: 'text', text: '进度' + tick }] } })
        if (tick === 5) {
          clearInterval(timer)
          reply(emit, '慢慢做完了')
        }
      }, 25)
    },
  })
  const output = await send([message('q3', '慢慢做')], AbortSignal.timeout(3000))
  assert.doesNotMatch(output, /投递中断/)
  assert.match(output, /慢慢做完了/)
})

test('a tool that runs longer than the idle budget is left alone', async t => {
  const { send, message } = await harness(t, {
    delivery: { idleMs: 60, maxMs: 3000 },
    behaviour({ emit }) {
      emit('tool/call', { callId: 'call_long', name: 'bash', arguments: '{}' })
      setTimeout(() => {
        emit('tool/result', { message: { toolCallId: 'call_long' } })
        reply(emit, '长任务跑完了')
      }, 160)
    },
  })
  const output = await send([message('q4', '跑个长命令')], AbortSignal.timeout(3000))
  assert.doesNotMatch(output, /投递中断/)
  assert.match(output, /长任务跑完了/)
})

test('waiting on a user question does not spend the idle budget', async t => {
  const { send, message } = await harness(t, {
    delivery: { idleMs: 60, maxMs: 3000 },
    behaviour({ emit }) {
      emit('tool/call', { callId: 'call_ask', name: 'ask_user_question', arguments: '{}' })
      setTimeout(() => {
        emit('tool/result', { message: { toolCallId: 'call_ask' } })
        reply(emit, '按你选的 A 来做')
      }, 180)
    },
  })
  const output = await send([message('q5', '先问我')], AbortSignal.timeout(3000))
  assert.doesNotMatch(output, /投递中断/)
  assert.match(output, /按你选的 A 来做/)
})

test('a group answers its own Bot question and resumes that delivery', async t => {
  const ready = Promise.withResolvers()
  const { native, room, send, message } = await harness(t, {
    delivery: { idleMs: 1000, maxMs: 3000 },
    behaviour({ emit, agent, native }) {
      const answer = native.askGroupQuestion({
        agent, questions: [{ id: 'choice', question: '选择哪个方向？', options: [{ label: '方案 B' }] }],
      }, () => { throw Error('expected the group answerer') })
      ready.resolve()
      void answer.then(result => reply(emit, '按 ' + result.answers[0].selected[0] + ' 继续'))
    },
  })
  const response = send([message('ask-group', '问一个问题')])
  await ready.promise
  const [entry] = (await native.command('questions', { roomId: room.id })).questions
  assert.equal(entry.questions[0].question, '选择哪个方向？')
  const status = async () => (await native.command('navigation')).rooms.find(r => r.id === room.id).attention
  assert.equal(await status(), 'question')
  const answer = selected => native.command('answer-question', { roomId: room.id, questionId: entry.id,
    answers: [{ id: 'choice', selected: [selected] }] })
  await assert.rejects(answer('不存在'), /有效选项/)
  await answer('方案 B')
  await assert.rejects(answer('方案 B'), /已结束/)
  assert.match(await response, /按 方案 B 继续/)
  assert.equal(await status(), undefined)
  assert.deepEqual((await native.command('questions', { roomId: room.id })).questions, [])
})

test('questions invalidate sidebar and question polls while the worker stays active', async t => {
  const ready = Promise.withResolvers()
  const { native, room, send, message } = await harness(t, {
    delivery: { idleMs: 3000, maxMs: 6000 },
    behaviour: session => ready.resolve(session),
  })
  const response = send([message('live', '先问我')], AbortSignal.timeout(6000))
  const { agent, emit } = await ready.promise
  const poll = (action, ifRevision = '') => native.command(action, { roomId: room.id, ifRevision })
  const before = await poll('questions')
  const previous = await poll('navigation')
  assert.deepEqual(await poll('questions', before.revision), { unchanged: true })
  const answer = native.askGroupQuestion({ agent, questions: [{ id: 'question', question: '说明？' }] })
  const open = await poll('questions', before.revision)
  const nav = await poll('navigation', previous.revision)
  assert.equal(nav.rooms[0].attention, 'question')
  assert.equal(open.questions.length, 1)
  const waiting = await poll('view')
  assert.equal(waiting.room.members[0].waiting, 'question')
  assert.equal(waiting.room.latestRound.targets[0].waiting, 'question')
  assert.equal(waiting.room.latestRound.targets[0].status, 'running')
  assert.deepEqual(await poll('questions', open.revision), { unchanged: true })
  await native.command('answer-question', { roomId: room.id, questionId: open.questions[0].id,
    answers: [{ id: 'question', custom: '继续' }] })
  await answer
  assert.deepEqual((await poll('questions', open.revision)).questions, [])
  assert.equal((await poll('navigation', nav.revision)).rooms[0].attention, undefined)
  const live = await poll('view', waiting.revision)
  assert.equal(live.room.members[0].working, true)
  assert.equal(live.room.members[0].waiting, undefined)
  assert.equal(live.room.latestRound.targets[0].waiting, undefined)
  reply(emit, '完成')
  await response
  const done = await poll('view', live.revision)
  assert.equal(done.room.members[0].working, false)
  assert.equal(done.room.latestRound.targets[0].status, 'done')
})

test('only a live host approval is visible, scoped to its own room and cleared by the host decision', async t => {
  const ready = Promise.withResolvers()
  const { native, room, send, message, state } = await harness(t, { behaviour: ready.resolve })
  const other = (await native.command('create', { title: '同一只 Bot', leadId: room.leadId })).room
  const response = send([message('approval', '核对')])
  const { agent, emit } = await ready.promise
  const poll = (action, ifRevision = '') => native.command(action, { roomId: room.id, ifRevision, headerOnly: true })
  const request = { agent, callId: 'one', toolName: 'read' }
  native.event(agent.id, { type: 'approval/asked', time: 1, data: { callId: 'old', toolName: 'read' } })
  emit('approval/asked', { callId: 'one', toolName: 'read' })
  const before = await poll('questions')
  const previous = await poll('navigation')
  assert.deepEqual(before.approvals, [])
  assert.equal(await native.observeApproval({ ...request, agent: { id: other.id } }, () => 'unrelated'), 'unrelated')
  assert.deepEqual(await poll('questions', before.revision), { unchanged: true })

  const args = '{"path":"private-file.txt"}'
  emit('tool/call', { callId: request.callId, name: request.toolName, arguments: args })
  const host = Promise.withResolvers()
  const decision = native.observeApproval(request, () => host.promise)
  const open = await poll('questions', before.revision)
  const [entry] = open.approvals
  assert.equal(entry.args, args)
  assert.equal(entry.sessionId, agent.id)
  assert.equal(entry.botId, room.leadId)
  const nav = await poll('navigation', previous.revision)
  const row = nav.rooms.find(item => item.id === room.id)
  assert.equal(row.attention, 'approval')
  assert.equal(row.attentionId, entry.id)
  assert.equal(nav.rooms.find(item => item.id === other.id).attention, undefined)
  assert.deepEqual((await native.command('questions', { roomId: other.id })).approvals, [])
  await assert.rejects(native.command('questions', { roomId: room.id, expectedEpoch: 'old' }), /项目关联已变更/)
  const waiting = await poll('view')
  assert.equal(waiting.room.members[0].waiting, 'approval')
  assert.equal(waiting.room.latestRound.targets[0].waiting, 'approval')
  assert.equal(waiting.room.latestRound.targets[0].status, 'running')
  assert.doesNotMatch(JSON.stringify([state(), nav]), /private-file/)
  const denied = { behavior: 'deny' }
  host.resolve(denied)
  assert.equal(await decision, denied)
  assert.deepEqual((await poll('questions', open.revision)).approvals, [])
  assert.equal((await poll('navigation', nav.revision)).rooms.find(item => item.id === room.id).attention, undefined)
  const resumed = await poll('view', waiting.revision)
  assert.equal(resumed.room.latestRound.targets[0].waiting, undefined)
  assert.equal(resumed.room.members[0].working, true)
  emit('tool/call', { callId: 'large', name: 'read', arguments: 'x'.repeat(12001) })
  for (const input of [{ ...request, toolName: 'write' }, { ...request, callId: 'large' }]) {
    await assert.rejects(native.observeApproval(input, async () => {
      const [item] = (await poll('questions')).approvals
      assert.equal(item.args, undefined)
      throw Error('host unavailable')
    }), /host unavailable/)
    assert.deepEqual((await poll('questions')).approvals, [])
  }
  emit('tool/result', { message: { toolCallId: 'large' } })
  emit('tool/result', { message: { toolCallId: 'one' } })
  reply(emit, '未执行')
  assert.match(await response, /未执行/)
  assert.equal(await native.observeApproval(request, () => 'late'), 'late')
  assert.deepEqual((await poll('questions')).approvals, [])
})

function mockDeliveryTime(t) {
  // Keep the monotonic budgets in sync with the simulated host timers.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  t.mock.method(performance, 'now', () => Date.now())
  return ms => t.mock.timers.tick(ms)
}

test('delegated questions and approvals annotate only the worker and suspend both clocks until the last approval', async t => {
  const tick = mockDeliveryTime(t)
  const lead = Promise.withResolvers(), child = Promise.withResolvers()
  const queue = [lead, child]
  const { native, room, send, message, state } = await harness(t, {
    delivery: { idleMs: 50, maxMs: 100, approvalMs: 400 },
    behaviour: session => queue.shift().resolve(session),
  })
  const { bot } = await native.command('bot', { provider: 'p', model: 'm', nickname: '核对员' })
  const data = { roomId: room.id }
  await native.command('member', { ...data, id: bot.id })
  const response = send([message('delegate', '分工')])
  const supervisor = await lead.promise
  const work = native.delegate(supervisor.sessionId, [{ memberId: bot.id, goal: '核对' }])
  const { agent, emit } = await child.promise
  const check = async waiting => {
    const view = (await native.command('view', data)).room
    assert.equal((await native.command('navigation')).rooms[0].attention, waiting)
    assert.equal(view.members.find(member => member.id === bot.id).waiting, waiting)
    assert.equal(view.latestRound.targets[0].waiting, undefined)
    for (const task of [view.work[0], view.latestRound.tasks[0]]) {
      assert.equal(task.status, 'running')
      assert.equal(task.waiting, waiting)
    }
  }
  const answer = native.askGroupQuestion({ agent, questions: [{ id: 'q', question: '核对哪份？' }] })
  await check('question')
  const [question] = (await native.command('questions', data)).questions
  await native.command('answer-question', { ...data, questionId: question.id, answers: [{ id: 'q', custom: '第一份' }] })
  await answer
  await check(undefined)

  const decisions = ['a', 'b'].map(callId => {
    const host = Promise.withResolvers()
    const result = native.observeApproval({ agent, callId, toolName: 'read' }, () => host.promise)
    return () => { host.resolve(); return result }
  })
  for (const decide of decisions) {
    tick(150)
    await check('approval')
    assert.equal(agent.cancelled || supervisor.agent.cancelled, false)
    assert.doesNotMatch(JSON.stringify(state()), /"waiting"/)
    await decide()
  }
  await check(undefined)
  reply(emit, '核对完成')
  await work
  reply(supervisor.emit, '汇总完成')
  assert.match(await response, /汇总完成/)
  assert.equal((await native.command('view', data)).room.latestRound.tasks[0].status, 'done')
})

for (const budget of ['approval', 'work']) {
  test('cancel and reopen an approval without resetting the ' + budget + ' budget', async t => {
    const tick = mockDeliveryTime(t)
    const ready = Promise.withResolvers()
    const { native, room, send, message } = await harness(t, {
      behaviour: ready.resolve, delivery: { idleMs: 1000, maxMs: 100, approvalMs: 200 },
    })
    const response = send([message('expires', '核对')])
    const { agent } = await ready.promise
    const pending = async () => (await native.command('questions', { roomId: room.id })).approvals
    const cancel = new AbortController()
    const request = { agent, callId: 'first', toolName: 'read', signal: cancel.signal }
    const first = Promise.withResolvers(), second = Promise.withResolvers()
    tick(30)
    const stale = native.observeApproval(request, () => first.promise)
    tick(130)
    assert.equal((await pending()).length, 1)
    cancel.abort()
    assert.deepEqual(await pending(), [])
    tick(30)
    const live = native.observeApproval({ agent, callId: 'second', toolName: 'read' }, () => second.promise)
    first.resolve()
    await stale
    tick(69)
    assert.equal((await pending()).length, 1)
    if (budget === 'work') {
      second.resolve()
      await live
      tick(39)
    }
    assert.equal(agent.cancelled, false)
    tick(1)
    assert.equal(agent.cancelled, true)
    assert.match(await response, budget === 'work' ? /投递失败：投递超时/ : /投递失败：等待审批超时/)
    assert.deepEqual(await pending(), [])
    const row = (await native.command('navigation')).rooms[0]
    assert.equal(row.attention, 'delivery')
    assert.equal(row.approvalTimedOut, budget === 'approval')
    second.resolve()
    await live
  })
}

test('the hard ceiling still ends a delivery that runs forever', async t => {
  const { send, message } = await harness(t, {
    delivery: { idleMs: 5000, maxMs: 120 },
    behaviour({ emit }) {
      const timer = setInterval(() => emit('assistant/message', { message: { content: [{ type: 'text', text: '还在跑' }] } }), 20)
      t.after(() => clearInterval(timer))
    },
  })
  const output = await send([message('q6', '永远跑')], AbortSignal.timeout(3000))
  assert.match(output, /投递失败：投递超时/)
  assert.match(output, /仍未结束/)
})

// Exercise the real inbox, individual DSH sessions and receipt projections.
async function team(t, respond) {
  const calls = []
  const context = await harness(t, { behaviour: ({ emit, message, sessionId, native }) => {
    const text = message.content.map(b => b.text).join('\n')
    const stage = text.match(/\[Commander:(\w+)\]/)?.[1]
    assert.doesNotMatch(text, /\[Receipt:/)
    calls.push({ stage, text, sessionId, nested: native.inWorkflow(sessionId) })
    if (respond?.({ stage, text, emit, id: message.id })) return
    reply(emit, stage === 'review' ? 'PASS\n核对了两项出处' : stage || '普通回复')
  } })
  const { native, room } = context
  const cmd = (action, data = {}) => native.command(action, { roomId: room.id, expectedEpoch: room.projectEpoch, ...data })
  const add = async nickname => (await native.command('bot', { provider: 'p', model: 'm', nickname })).bot.id
  const executorId = await add('撰稿')
  const reviewerId = await add('校对')
  await cmd('members', { ids: [executorId, reviewerId] })
  const mode = { burger: true, potato: true, executorId, reviewerId }
  await cmd('collaboration', { collaboration: mode })
  const view = async () => (await cmd('view')).room
  return { ...context, calls, cmd, mode, view }
}

test('only a live, unaddressed ordinary override suppresses the default mode avatar', async t => {
  let started
  const { cmd, message, send, state, mode } = await team(t, ({ emit }) => {
    started.resolve(emit)
    return true
  })
  for (const mention of ['', '@主管 ']) {
    started = Promise.withResolvers()
    const { prefix } = await cmd('collaboration-prepare', { collaboration: { burger: false, potato: false } })
    const job = send([message(mention ? 'named' : 'plain', prefix + mention + '方案')])
    const emit = await started.promise
    const snapshot = await cmd('navigation', { ifRevision: '' })
    reply(emit, '普通回复')
    await job
    const row = snapshot.rooms[0]
    assert.equal(row.standardOverride, mention ? undefined : true)
    assert.equal(row.workflow, undefined)
    assert.equal(row.collaboration.executorId, mode.executorId)
    assert.equal((await cmd('navigation', { ifRevision: snapshot.revision })).rooms[0].standardOverride, undefined)
    assert.ok(!JSON.stringify(state()).includes('standardOverride'))
  }
})

test('one-off choices never rewrite room defaults and explicit recipients win', async t => {
  const { cmd, send, message, calls, mode, view } = await team(t)
  const { prefix } = await cmd('collaboration-prepare', { collaboration: { potato: true } })
  assert.match(await send([message('a', prefix + '方案')]), /potato/)
  assert.doesNotMatch(calls[0].text, /【本次/)
  assert.match(await send([message('b', prefix + '再次发送')]), /标记已失效/)
  await send([message('c', '@主管 单独说明')])
  await send([message('d', '@撰稿 单独说明')])
  assert.deepEqual(calls.map(e => e.stage), ['potato', undefined, undefined])
  assert.equal((await view()).collaboration.executorId, mode.executorId)
  await assert.rejects(cmd('remove', { id: mode.executorId }), /更换汉堡分工/)
  await assert.rejects(cmd('lead', { id: mode.reviewerId }), /更换汉堡分工/)
  await assert.rejects(cmd('collaboration', { expectedEpoch: 'old' }), /项目关联/)
})

test('admitted modes bind three sessions even if the default changes, and do not replay', async t => {
  const { room, cmd, send, native, message, calls, view } = await team(t)
  const m = message('first', '提交一页报告')
  native.event(room.id, { type: 'agent/inbox/spliced', data: { inserted: [m] } })
  await cmd('collaboration', { collaboration: {} })
  await send([m])
  assert.equal(new Set(calls.map(e => e.sessionId)).size, 3)
  assert.ok(calls.every(e => e.nested))
  const data = await view()
  assert.equal(data.workflow.state, 'passed')
  assert.equal(data.workflow.entries, undefined)
  assert.equal(data.recentDeliveries[0].workflow.bites, 3)
  const detail = await cmd('collaboration-view', { workflowId: data.workflow.id })
  assert.equal(detail.workflow.entries.length, 6)
  assert.doesNotMatch(JSON.stringify(detail), /assignmentKey|requestId|contextId|binding/)
  await send([m])
  assert.equal(calls.length, 6)
  await send([message('ordinary', '这次呢')])
  assert.equal(calls.at(-1).stage, undefined)
})

test('tool preambles, yielded turns and empty finals are never review evidence', async t => {
  for (const kind of ['empty', 'tool', 'yielded']) {
    const { send, message, view } = await team(t, ({ stage, emit, id }) => {
      if (stage !== 'review') return
      emit('assistant/message', { message: { content: [{ type: 'text', text: 'PASS\n核实\n' + id }] } })
      if (kind === 'tool') {
        emit('tool/call', { callId: 'test' })
        emit('tool/result', { callId: 'test' })
      }
      if (kind === 'empty') emit('assistant/message', { message: { content: [] } })
      emit('turn/end', { reason: { kind: kind === 'yielded' ? kind : 'completed' } })
      return true
    })
    await send([message('check', '检查状态')])
    const data = await view()
    assert.equal(data.workflow.state, 'interrupted')
    assert.equal(data.recentDeliveries.length, 0)
  }
})

test('missing materials resume only on explicit send and retain task identity', async t => {
  const { send, message, cmd, view, calls } = await team(t, ({ stage, emit, text }) => {
    if (stage === 'plan' && !text.includes('已补齐')) {
      reply(emit, 'NEED_INPUT\n请补充名额表')
      return true
    }
  })
  await send([message('first', '策划下周会议')])
  const { workflow } = await view()
  assert.equal(workflow.state, 'input')
  const { prefix } = await cmd('collaboration-prepare', { continueId: workflow.id, revision: workflow.revision })
  assert.equal(calls.length, 2)
  await send([message('second', prefix + '已补齐，90席')])
  assert.match(calls.at(-1).text, /策划下周会议[\s\S]+已补齐/)
  const next = (await view()).workflow
  assert.equal(next.taskId, workflow.taskId)
  assert.equal(next.state, 'passed')
  await assert.rejects(cmd('collaboration-prepare', { continueId: workflow.id, revision: 1 }), /进度已更新/)
})

test('an unrelated message cannot sign off the current workflow even if the reply looks valid', async t => {
  const { send, message, view } = await team(t, ({ stage, emit }) => {
    if (stage !== 'review') return
    emit('user/message', { source: { kind: 'user', rpcId: 'other-request' } })
    reply(emit, 'PASS\n已核对')
    return true
  })
  await send([message('injected', '写活动建议')])
  const data = await view()
  assert.equal(data.workflow.state, 'interrupted')
  assert.match(data.workflow.reason, /当前请求/)
  assert.equal(data.recentDeliveries.length, 0)
})

test('the full group request reaches the program checks before review and confirmed delivery', async t => {
  const { cmd, calls, send, message, view } = await team(t, ({ stage, emit }) => {
    if (stage !== 'draft') return
    reply(emit, '建议暂缓。\n核对说明：完整')
    return true
  })
  await send([message('limit', '只交一段纯文字，不超过 6 字，不要过程说明')])
  const data = await view()
  assert.equal(data.workflow.state, 'revise')
  assert.equal(data.recentDeliveries.length, 0)
  assert.equal(calls.some(c => c.stage === 'review'), false)
  const detail = await cmd('collaboration-view', { workflowId: data.workflow.id })
  assert.match(detail.workflow.entries.find(e => e.stage === 'draft').check, /上限 6/)
})
