import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'
import { buildReworkPrompt, normalizeMaxAttempts, readTaskOutput } from '../conductor-review-loop.js'

function createHarness(t, { onLead, onMember, onCli } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-review-loop-'))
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
  const cli = {
    agents: [{ id: 'codex', name: 'Codex' }],
    timeouts: [30, 60, 120],
    check: async () => ({ status: 'available' }),
    run: async req => (onCli ? onCli(req) : 'CLI 默认完成'),
  }
  native = createNativeGroups({
    file: join(dir, 'groups.json'),
    controller,
    cli,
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

test('review-loop helpers enforce bounds and differentiate CLI vs model rework prompts', () => {
  assert.equal(normalizeMaxAttempts(undefined), 3)
  assert.equal(normalizeMaxAttempts(0), 3)
  assert.equal(normalizeMaxAttempts(99), 5)

  const parentTask = {
    id: 't1', name: '小工', goal: '实现登录接口', acceptanceCriteria: '包含单测',
    attempt: 1, maxAttempts: 3, reply: 'INITIAL_PAYLOAD_CONTENT',
  }
  const modelPrompt = buildReworkPrompt({ parentTask, reviewNote: '缺少单测', fixInstructions: '补齐边界用例', isCli: false })
  const cliPrompt = buildReworkPrompt({ parentTask, reviewNote: '缺少单测', fixInstructions: '补齐边界用例', isCli: true })
  assert.ok(!modelPrompt.includes('INITIAL_PAYLOAD_CONTENT'))
  assert.ok(cliPrompt.includes('INITIAL_PAYLOAD_CONTENT'))
  assert.match(modelPrompt, /第 2\/3 轮/)
  assert.match(cliPrompt, /补齐边界用例/)

  const paged = readTaskOutput({ id: 't1', name: '小工', status: 'done', reply: 'abcdef' }, { offset: 2, limit: 3 })
  assert.equal(paged.content, 'cde')
  assert.equal(paged.hasMore, true)
  assert.equal(paged.total, 6)
})

test('review is opt-in, scoped to one group and frozen for the current message', async t => {
  let memberId
  let turns = 0
  const { native, dir } = createHarness(t, {
    async onMember() { return '初稿' },
    async onLead({ sessionId, native: n, instructions }) {
      const enabled = ++turns === 2
      assert.equal(n.canReviewAssignment(sessionId), enabled)
      assert.equal(instructions.includes('conductor_review_assignment'), enabled)
      const [task] = JSON.parse(await n.delegate(sessionId, [{ memberId, goal: '写摘要', maxAttempts: 5 }]))
      const review = { taskId: task.id, verdict: 'reject', reviewNote: '缺来源', fixInstructions: '补来源', allowExtraAttempt: true }
      if (!enabled) {
        await assert.rejects(n.reviewAssignment(sessionId, review), /未开启自动审查/)
      } else {
        assert.equal(task.maxAttempts, 1)
        await n.command('max-attempts', { roomId: room.id, autoReview: false })
        assert.equal(n.canReviewAssignment(sessionId), true)
        assert.equal(JSON.parse(await n.reviewAssignment(sessionId, review)).verdict, 'escalated')
      }
      return '已汇总'
    },
  })
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  memberId = (await native.command('bot', { model: 'm', provider: 'p', nickname: '成员' })).bot.id
  const create = title => native.command('create', { title, leadId: lead.id, memberIds: [memberId] })
  const { room } = await create('甲群')
  const { room: other } = await create('乙群')
  assert.equal(room.autoReview, false)
  assert.equal(room.maxAttempts, 3)
  const send = async id => assert.match((await sendGroupMessage(native, room.id, '整理', id)).join(''), /已汇总/)
  await send('off')
  await native.command('max-attempts', { roomId: room.id, maxAttempts: 1 })
  await native.command('max-attempts', { roomId: room.id, autoReview: true })
  const restored = createNativeGroups({ file: join(dir, 'groups.json') })
  assert.equal((await restored.command('view', { roomId: other.id })).room.autoReview, false)
  assert.equal((await restored.command('view', { roomId: room.id })).room.autoReview, true)
  await send('enabled')
  await send('disabled')
  const details = (await native.command('view', { roomId: room.id })).room
  assert.equal(details.maxAttempts, 1)
  assert.deepEqual(details.work.map(item => item.autoReview), [false, true, false])
  assert.equal(details.work[1].reviewStatus, 'escalated')
})

test('review ignores stale verdicts and duplicate requests even after reassignment', async t => {
  let first, other
  let calls = 0
  const { native } = createHarness(t, {
    async onMember() { calls++; return '结果' },
    async onLead({ sessionId, native: n }) {
      const args = [{ memberId: first.id, goal: '核对来源' }]
      const [original] = JSON.parse(await n.delegate(sessionId, args))
      const reject = { taskId: original.id, verdict: 'reject', reviewNote: '缺来源', fixInstructions: '补来源' }
      const [next, duplicate] = await Promise.all([
        n.reviewAssignment(sessionId, { ...reject, reassignTo: other.id }), n.reviewAssignment(sessionId, reject),
      ])
      const current = JSON.parse(next)
      assert.equal(JSON.parse(duplicate).id, current.id)
      assert.equal(JSON.parse(await n.reviewAssignment(sessionId, { ...reject, verdict: 'approve' })).id, current.id)
      assert.equal(JSON.parse(await n.delegate(sessionId, args))[0].id, current.id)
      const toNewMember = [{ memberId: other.id, goal: args[0].goal }]
      assert.equal(JSON.parse(await n.delegate(sessionId, toNewMember))[0].id, current.id)
      const approval = { taskId: current.id, verdict: 'approve', reviewNote: '完成' }
      assert.equal(JSON.parse(await n.reviewAssignment(sessionId, approval)).verdict, 'approved')
      assert.equal(JSON.parse(await n.reviewAssignment(sessionId, approval)).alreadyApproved, true)
      return '终稿通过'
    },
  })
  const bot = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname })).bot
  const lead = await bot('主管')
  first = await bot('作者')
  other = await bot('审稿')
  const { room } = await native.command('create', { title: '改派', leadId: lead.id, memberIds: [first.id, other.id], autoReview: true })
  assert.match((await sendGroupMessage(native, room.id, '请核对')).join(''), /终稿通过/)
  assert.equal(calls, 2)
  const details = (await native.command('view', { roomId: room.id })).room
  assert.deepEqual(details.work.map(task => task.reviewStatus), ['rejected', 'approved'])
})

test('a message shares a single budget across assignments, rework and reassignments', async t => {
  const members = []
  let calls = 0
  const { native } = createHarness(t, {
    async onMember() { calls++; return '初稿' },
    async onLead({ sessionId, native: n }) {
      const tasks = JSON.parse(await n.delegate(sessionId, members.map(memberId => ({ memberId, goal: '检查' }))))
      const reject = { verdict: 'reject', reviewNote: '缺证据', fixInstructions: '补充出处' }
      const next = JSON.parse(await n.reviewAssignment(sessionId, { ...reject, taskId: tasks[0].id, reassignTo: members[1] }))
      assert.equal(next.attempt, 2)
      const stopped = JSON.parse(await n.reviewAssignment(sessionId, { ...reject, taskId: tasks[2].id }))
      assert.equal(stopped.verdict, 'escalated')
      assert.equal(stopped.attempt, 1)
      await assert.rejects(n.delegate(sessionId, [{ memberId: members[0], goal: '新任务' }]), /最多派出 7 项分工/)
      return '交回现有结果'
    },
  })
  const bot = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname })).bot
  const lead = await bot('主管')
  for (let i = 1; i <= 6; i++) members.push((await bot('成员' + i)).id)
  const { room } = await native.command('create', { title: '并行分工', leadId: lead.id, memberIds: members, autoReview: true })
  const output = (await sendGroupMessage(native, room.id, '请核对')).join('')
  assert.match(output, /交回现有结果/)
  assert.match(output, /本条消息的分工次数已用完/)
  assert.equal(calls, 7)
})

test('supervisor reworks the latest submission and stops at the group limit', async t => {
  const memberPrompts = []
  let workerCalls = 0
  let workerBotId
  const { native } = createHarness(t, {
    async onLead({ sessionId, native: n }) {
      const [first] = JSON.parse(await n.delegate(sessionId, [{
        memberId: workerBotId, goal: '实现校验模块', acceptanceCriteria: '覆盖空输入测试',
      }]))
      assert.equal(first.attempt, 1)
      assert.equal(first.reviewStatus, 'pending')

      const second = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: first.id, verdict: 'reject', reviewNote: '缺少空输入单测', fixInstructions: '增加空字符串单测并运行验证',
      }))
      assert.equal(second.parentTaskId, first.id)
      assert.equal(second.attempt, 2)
      assert.equal(second.status, 'done')

      const third = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: second.id, verdict: 'reject', reviewNote: '仍未覆盖 null 输入', fixInstructions: '补上 null 输入测试',
      }))
      assert.equal(third.attempt, 3)

      // Attempting to reject at maxAttempts (3) must escalate instead of spawning attempt 4
      const escalated = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: third.id, verdict: 'reject', reviewNote: '依旧存在问题', fixInstructions: '继续改',
      }))
      assert.equal(escalated.verdict, 'escalated')
      assert.equal(escalated.attempt, 3)
      assert.match(escalated.nextAction, /ask_user_question/)

      return '核验闭环完成'
    },
    async onMember({ instructions }) {
      workerCalls += 1
      memberPrompts.push(instructions)
      return `第 ${workerCalls} 版提交`
    },
  })

  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const worker = (await native.command('bot', { model: 'm', provider: 'p', nickname: '研发' })).bot
  workerBotId = worker.id
  const { room } = await native.command('create', { title: '核验群', leadId: lead.id, memberIds: [worker.id], autoReview: true })

  const chunks = await sendGroupMessage(native, room.id, '完成校验模块并核验')
  assert.equal(workerCalls, 3)
  assert.match(chunks.join(''), /核验闭环完成/)
  assert.ok(!memberPrompts[1].includes('第 1 版提交'))
  assert.match(memberPrompts[1], /缺少空输入单测/)
  assert.match(chunks.join('\n'), /核验打回/)
  assert.match(chunks.join('\n'), /已达返工上限/)

  const { room: details } = await native.command('view', { roomId: room.id })
  assert.equal(details.work.length, 3)
  assert.deepEqual(details.work.map(item => item.attempt), [1, 2, 3])
  assert.deepEqual(details.work.map(item => item.reviewStatus), ['rejected', 'rejected', 'escalated'])
})

test('CLI Bot rework receives previous output excerpt and readAssignment reads truncated output', async t => {
  const cliTasks = []
  const longOutput = 'HEAD_' + 'x'.repeat(5200) + '_TAIL'
  let cliBotId
  const { native } = createHarness(t, {
    async onLead({ sessionId, native: n }) {
      const [first] = JSON.parse(await n.delegate(sessionId, [{
        memberId: cliBotId, goal: '重构解析器', acceptanceCriteria: '输出完整变更清单',
      }]))
      assert.equal(first.truncated, true)
      assert.equal(first.totalReplyChars, longOutput.length)

      const tail = JSON.parse(await n.readAssignment(sessionId, { taskId: first.id, offset: 5190, limit: 200 }))
      assert.match(tail.content, /_TAIL$/)
      assert.equal(tail.hasMore, false)

      const rework = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: first.id, verdict: 'reject', reviewNote: '缺少回归测试', fixInstructions: '补充回归测试命令输出',
      }))
      assert.equal(rework.attempt, 2)
      const ok = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: rework.id, verdict: 'approve', reviewNote: '测试已补齐',
      }))
      assert.equal(ok.verdict, 'approved')
      return 'CLI 核验通过'
    },
    async onCli({ task }) {
      cliTasks.push(task)
      return cliTasks.length === 1 ? longOutput : '已补齐回归测试并通过'
    },
  })

  const { connection } = await native.command('cli-save', { agentId: 'codex', name: 'Codex' })
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const cliBot = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '小码' })).bot
  cliBotId = cliBot.id
  const { room } = await native.command('create', { title: 'CLI 核验群', leadId: lead.id, memberIds: [cliBot.id], autoReview: true })

  const chunks = await sendGroupMessage(native, room.id, '重构解析器')
  assert.match(chunks.at(-1), /CLI 核验通过/)
  assert.equal(cliTasks.length, 2)
  assert.match(cliTasks[1], /上一轮提交摘要：\nHEAD_/)
  assert.match(cliTasks[1], /补充回归测试命令输出/)
})

test('concurrent reject calls targeting the same member serialize cleanly without lock errors', async t => {
  let workerId
  let activeCount = 0
  let maxConcurrent = 0
  const { native } = createHarness(t, {
    async onLead({ sessionId, native: n }) {
      const [t1] = JSON.parse(await n.delegate(sessionId, [{ memberId: workerId, goal: '子任务 A' }]))
      const [t2] = JSON.parse(await n.delegate(sessionId, [{ memberId: workerId, goal: '子任务 B' }]))
      const [r1, r2] = await Promise.all([
        n.reviewAssignment(sessionId, { taskId: t1.id, verdict: 'reject', reviewNote: 'A 需修改', fixInstructions: '改 A' }),
        n.reviewAssignment(sessionId, { taskId: t2.id, verdict: 'reject', reviewNote: 'B 需修改', fixInstructions: '改 B' }),
      ])
      assert.equal(JSON.parse(r1).status, 'done')
      assert.equal(JSON.parse(r2).status, 'done')
      return '并发打回串行完成'
    },
    async onMember() {
      activeCount += 1
      maxConcurrent = Math.max(maxConcurrent, activeCount)
      await new Promise(resolve => setTimeout(resolve, 25))
      activeCount -= 1
      return '完成'
    },
  })

  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const worker = (await native.command('bot', { model: 'm', provider: 'p', nickname: '小工' })).bot
  workerId = worker.id
  const { room } = await native.command('create', { title: '串行队列群', leadId: lead.id, memberIds: [worker.id], autoReview: true })

  const chunks = await sendGroupMessage(native, room.id, '并行派两个活再同时打回')
  assert.match(chunks.at(-1), /并发打回串行完成/)
  assert.equal(maxConcurrent, 1)
})
test('hard stop after escalation, reassigned model context, output truncation and task limits', async t => {
  const promptsByMember = new Map()
  let botAId
  let botBId
  let cliBotId
  const exact20k = 'START_' + 'a'.repeat(19989) + '_TAIL'
  assert.equal(exact20k.length, 20000)
  const over20k = 'OVER_' + 'b'.repeat(24990) + '_END!'
  assert.equal(over20k.length, 25000)
  let cliCall = 0

  const { native } = createHarness(t, {
    async onLead({ sessionId, native: n }) {
      // A task may lower the group limit.
      const [t1] = JSON.parse(await n.delegate(sessionId, [{
        memberId: botAId, goal: '写核心模块', acceptanceCriteria: '带完整错误处理', maxAttempts: 2,
      }]))
      assert.equal(t1.maxAttempts, 2)

      // Finding 2: reassign to another model Bot B -> B MUST receive A1_SECRET_OUTPUT
      const t2 = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: t1.id, verdict: 'reject', reviewNote: 'A 漏了异常处理', fixInstructions: '接手补齐 try/catch', reassignTo: botBId,
      }))
      assert.equal(t2.attempt, 2)

      // Hit maxAttempts (2) -> escalated
      const esc = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: t2.id, verdict: 'reject', reviewNote: '仍有边界问题', fixInstructions: '修复空指针',
      }))
      assert.equal(esc.verdict, 'escalated')
      assert.doesNotMatch(esc.nextAction, /allowExtraAttempt/)

      // A model-supplied field is not confirmation from the user.
      const t3 = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: t2.id, verdict: 'reject', reviewNote: '用户同意再返工一轮', fixInstructions: '修复空指针并补单测', allowExtraAttempt: true,
      }))
      assert.equal(t3.attempt, 2)
      assert.equal(t3.maxAttempts, 2)
      assert.equal(t3.verdict, 'escalated')
      const approveAfterStop = JSON.parse(await n.reviewAssignment(sessionId, {
        taskId: t2.id, verdict: 'approve', reviewNote: '主管试图自行确认',
      }))
      assert.equal(approveAfterStop.verdict, 'escalated')
      assert.equal(approveAfterStop.reviewNote, '仍有边界问题')

      // Finding 3: 20,000-char CLI output is readable all the way to _TAIL; 25,000-char reports storageTruncated + originalTotal
      const [c1] = JSON.parse(await n.delegate(sessionId, [{ memberId: cliBotId, goal: '输出两万字报告' }]))
      assert.equal(c1.totalReplyChars, 20000)
      assert.equal(c1.storageTruncated, undefined)
      const tail20k = JSON.parse(await n.readAssignment(sessionId, { taskId: c1.id, offset: 19990, limit: 50 }))
      assert.equal(tail20k.content, 'aaaaa_TAIL')
      assert.equal(tail20k.hasMore, false)

      const [c2] = JSON.parse(await n.delegate(sessionId, [{ memberId: cliBotId, goal: '输出超长两万五千字日志' }]))
      assert.equal(c2.storageTruncated, true)
      assert.equal(c2.originalReplyChars, 25000)
      const meta25k = JSON.parse(await n.readAssignment(sessionId, { taskId: c2.id, offset: 0, limit: 10 }))
      assert.equal(meta25k.total, 20000)
      assert.equal(meta25k.originalTotal, 25000)
      assert.equal(meta25k.storageTruncated, true)

      return '四项边界回归全部通过'
    },
    async onMember({ sessionId, instructions }) {
      const list = promptsByMember.get(sessionId) || []
      list.push(instructions)
      promptsByMember.set(sessionId, list)
      return instructions.includes('你是群聊中的 甲') && !instructions.includes('返工任务')
        ? 'A1_SECRET_OUTPUT'
        : 'B_FIXED_OUTPUT'
    },
    async onCli() {
      cliCall += 1
      return cliCall === 1 ? exact20k : over20k
    },
  })

  const { connection } = await native.command('cli-save', { agentId: 'codex', name: 'Codex' })
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const botA = (await native.command('bot', { model: 'm', provider: 'p', nickname: '甲' })).bot
  const botB = (await native.command('bot', { model: 'm', provider: 'p', nickname: '乙' })).bot
  const cliBot = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '长输出CLI' })).bot
  botAId = botA.id
  botBId = botB.id
  cliBotId = cliBot.id

  const { room } = await native.command('create', { title: '回归群', leadId: lead.id, memberIds: [botA.id, botB.id, cliBot.id], maxAttempts: 4, autoReview: true })
  assert.equal(room.maxAttempts, 4)
  const { room: updatedRoom } = await native.command('max-attempts', { roomId: room.id, maxAttempts: 5 })
  assert.equal(updatedRoom.maxAttempts, 5)

  const chunks = await sendGroupMessage(native, room.id, '跑完四项回归')
  assert.match(chunks.at(-1), /四项边界回归全部通过/)
  const { work } = (await native.command('view', { roomId: room.id })).room
  assert.equal(work.length, 4)
  assert.equal(work.at(-1).originalReplyChars, 25000)

  // Verify Bot B's rework prompt received Bot A's previous output
  const allPrompts = [...promptsByMember.values()].flat()
  const bReworkPrompt = allPrompts.find(text => text.includes('接手补齐 try/catch'))
  assert.ok(bReworkPrompt, 'expected Bot B rework prompt')
  assert.match(bReworkPrompt, /A1_SECRET_OUTPUT/)
})
