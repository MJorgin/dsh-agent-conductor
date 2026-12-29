import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createNativeGroups } from '../conductor-native.js'
import { apply } from '../index.js'

function fixture(t, { ids = ['a', 'b', 'c', 'd'], cliRun, coordinate, model, delivery, settings = {}, probeModels } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'conductor-retry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'groups.json')
  const bots = ['lead', ...ids].map(id => ({ id, nickname: id, modelName: 'Model',
    ...(['lead', 'worker'].includes(id) ? { provider: 'p', model: 'm' } : { kind: 'cli', connectionId: id }) }))
  const room = { id: 'g', title: 'test', leadId: 'lead', members: bots.map(({ id }) => ({ id })),
    rounds: [], projectEpoch: 'current', workerCwd: root, ...settings }
  const agentId = probeModels ? 'antigravity' : 'codex'
  writeFileSync(file, JSON.stringify({ rooms: [room], projects: {}, bots,
    cliConnections: ids.map(id => ({ id, agentId, executable: '/original', model: 'm', effort: 'high' })) }))
  const calls = []
  const agents = new Map()
  const sessionLog = []
  let native
  const config = {
    file, delivery, cli: { agents: [{ id: agentId, name: agentId }], timeouts: [30], probeModels,
      async run(input) {
        const id = input.connection.id
        calls.push(id)
        if (cliRun) return cliRun(id, input, calls.filter(item => item === id).length)
        if (id === 'd') throw Object.assign(Error('CLI 超时'), { partialOutput: 'private partial' })
        return 'OK ' + id
      } },
    catalog: async () => ({ models: [{ provider: 'p', id: 'm' }] }),
    controller: () => ({
      async create({ sessionId, cwd }) {
        const agent = { id: sessionId, model: { select() {} }, inject() {}, session: { header: { cwd }, snapshotEvents: () => [] },
          followup(message) {
            const emit = (type, data) => native.event(sessionId, { type, data })
            const speak = text => emit('assistant/message', { message: { content: [{ type: 'text', text }] } })
            emit('user/message', message)
            void (async () => {
              if (native.canDelegate(sessionId)) {
                calls.push('lead')
                const tasks = JSON.parse(await native.delegate(sessionId, ids.map(memberId => ({
                  memberId, goal: '核对 ' + memberId, acceptanceCriteria: '可追溯',
                }))))
                if (coordinate) await coordinate(native, sessionId, tasks)
                speak('原主管稿')
              } else {
                calls.push('worker')
                await model({ native, sessionId, agent, emit, speak, message })
              }
              emit('turn/end', { reason: { kind: 'completed' } })
            })().catch(error => emit('turn/end', { reason: { kind: 'error', error } }))
          },
        }
        agents.set(sessionId, agent)
        return { sessionId }
      },
      async resolveAgent(id) {
        return { agent: id === room.id ? { session: { snapshotEvents: () => sessionLog } } : agents.get(id) }
      },
    }),
  }
  const reload = () => { native = createNativeGroups(config) }
  reload()
  const send = async (key = 'first', text = '请安排核对', extra = []) => {
    const message = { id: key, role: 'user', source: { kind: 'user', rpcId: key }, content: [{ type: 'text', text }, ...extra] }
    sessionLog.push({ type: 'user/message', data: message })
    for await (const _ of native.stream({ sessionId: 'g', messages: [message], signal: AbortSignal.timeout(2000) })) {}
  }
  const command = (action, data) => native.command(action, { roomId: room.id, expectedEpoch: room.projectEpoch, ...data })
  const view = async () => (await command('view', { expectedEpoch: undefined })).room
  const nav = async () => (await command('navigation')).rooms[0]
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  return { root, command, view, nav, send, calls, read, reload, config, sessionLog }
}

const request = task => ({ roundKey: 'first', taskId: task.id, recoveryId: task.recoveryId })

test('one timeout out of four: retry once, preserve order, signed-off manuscript and successful receipts', async t => {
  const hold = Promise.withResolvers()
  const f = fixture(t, { cliRun(id, { task }, n) {
    if (id !== 'b') return 'OK ' + id
    if (n === 1) throw Object.assign(Error('CLI 超时'), { partialOutput: 'private partial' })
    assert.match(task, /核对 b/)
    assert.match(task, /可追溯/)
    assert.doesNotMatch(task, /private partial/)
    return hold.promise
  } })
  await f.send()
  const before = await f.view()
  assert.equal(before.failed, false)
  const failed = before.latestRound.tasks[1]
  const row = await f.nav()
  assert.equal(row.attention, 'assignment')
  assert.equal(row.attentionId, failed.id)
  assert.ok(row.timedOut && row.hasPartial)
  assert.doesNotMatch(JSON.stringify([row, before.latestRound]), /private partial|CLI 超时/)
  assert.equal(before.work[1].reply, 'private partial')
  assert.equal(before.work[1].recoveryId, failed.recoveryId)
  const source = { roundKey: 'first', deliveryId: before.latestRound.deliveryId, version: 1 }
  const preview = await f.command('review-preview', source)
  assert.equal(preview.unverified[0].taskId, failed.id)
  await f.command('review-confirm', { ...source, snapshot: preview.snapshot })
  const data = request(failed)
  for (const invalid of [{ expectedEpoch: undefined }, { roundKey: 'wrong' }, { taskId: before.work[0].id }, { recoveryId: 'wrong' }]) {
    await assert.rejects(f.command('retry-assignment', { ...data, ...invalid }), /变更/)
  }
  const started = f.command('retry-assignment', data)
  await assert.rejects(f.command('retry-assignment', data), /变更/)
  await assert.rejects(f.command('skip-assignment', data), /变更/)
  await setImmediate()
  const running = await f.view()
  assert.equal(running.latestRound.deliveryId, source.deliveryId)
  assert.equal(running.recentDeliveries[0].confirmed, true)
  assert.equal(running.latestRound.tasks.length, 4)
  assert.equal(running.latestRound.tasks[1].id, (await started).retryTaskId)
  assert.equal(running.latestRound.tasks[1].status, 'running')
  assert.equal((await f.nav()).attention, undefined)
  await assert.rejects(f.command('remove', { id: 'b' }), /正在回复/)
  await assert.rejects(f.command('project', { workspaceId: '' }), /正在工作/)
  hold.resolve('补回')
  await setImmediate()
  f.reload()
  const done = await f.view()
  assert.deepEqual(done.latestRound.tasks.map(item => item.memberId), ['a', 'b', 'c', 'd'])
  assert.equal(done.latestRound.tasks[1].supplemented, true)
  assert.equal(done.work[4].parentTaskId, failed.id)
  assert.equal(done.work[1].reply, 'private partial')
  assert.equal(done.work[4].reply, '补回')
  assert.equal(done.work[1].recoveryId, undefined)
  assert.equal(done.recentDeliveries[0].confirmed, true)
  assert.equal(done.allowCliRework, false)
  assert.equal(f.read().rooms[0].rounds[0].targets[0].reply, '原主管稿')
  await assert.rejects(f.command('retry-assignment', data), /变更/)
  assert.deepEqual(f.calls.sort(), ['a', 'b', 'b', 'c', 'd', 'lead'])
})

test('skip keeps the missing receipt explicit and does not run anyone, repeated failures keep their own output', async t => {
  const f = fixture(t, { cliRun(id, input, n) {
    if (id !== 'd') return 'ok'
    if (n < 3) throw Object.assign(Error('timeout ' + n), { partialOutput: 'partial ' + n })
    return 'done'
  } })
  await f.send()
  const item = async () => (await f.view()).latestRound.tasks[3]
  const original = request(await item())
  await f.command('skip-assignment', original)
  f.reload()
  const skipped = await item()
  assert.ok(skipped.skipped)
  assert.equal(skipped.status, 'failed')
  assert.equal((await f.nav()).attention, undefined)
  assert.equal(f.calls.length, 5)
  await assert.rejects(f.command('retry-assignment', original), /变更/)
  await f.command('retry-assignment', request(skipped))
  await setImmediate()
  const again = await item()
  assert.ok(again.timedOut && !again.skipped)
  assert.equal((await f.nav()).attentionId, again.id)
  await assert.rejects(f.command('retry-assignment', request(skipped)), /变更/)
  await f.command('retry-assignment', request(again))
  await setImmediate()
  const history = (await f.view()).work.slice(-3)
  assert.deepEqual(history.map(task => [task.reply, task.error, task.retryIndex]), [
    ['partial 1', 'timeout 1', undefined], ['partial 2', 'timeout 2', 1], ['done', undefined, 2],
  ])
  assert.ok(history.every(task => task.endedAt >= task.startedAt))
  assert.equal((await f.nav()).attention, undefined)
})

test('a removed member, rebound CLI, changed workspace or newer message invalidates an open action', async t => {
  for (const change of [
    async f => { await f.command('remove', { id: 'd' }); await f.command('member', { id: 'd' }) },
    f => f.command('bot', { id: 'd', kind: 'cli', connectionId: 'c' }),
    f => f.command('cli-save', { id: 'd', agentId: 'codex', executable: '/new' }),
    f => f.command('project', { workspaceId: '' }),
    f => f.send('new', '@a 新消息'),
  ]) {
    const f = fixture(t)
    await f.send()
    const before = (await f.view()).latestRound
    const data = request(before.tasks[3])
    await change(f)
    await assert.rejects(f.command('retry-assignment', data), /变更/)
    await assert.rejects(f.command('skip-assignment', data), /变更/)
    if ((await f.view()).latestRound?.key === 'first') {
      const task = (await f.view()).latestRound.tasks[3]
      assert.ok(task.retryBlocked)
      await assert.rejects(f.command('retry-assignment', request(task)), /变更/)
    }
    assert.equal(f.calls.filter(item => item === 'd').length, 1)
  }
})

test('a supplemental result arriving after another round cannot replace its preview or manuscript', async t => {
  const hold = Promise.withResolvers()
  const f = fixture(t, { cliRun(id, input, n) {
    if (id !== 'd') return 'new reply'
    if (n === 1) throw Error('timeout')
    return hold.promise
  } })
  await f.send()
  const original = (await f.view()).latestRound
  await f.command('retry-assignment', request(original.tasks[3]))
  await setImmediate()
  await f.send('new', '@a 后续')
  hold.resolve('late output')
  await setImmediate()
  const row = await f.nav()
  assert.equal(row.preview, 'a：new reply')
  assert.equal(row.attention, undefined)
  const view = await f.view()
  assert.equal(view.latestRound.key, 'new')
  const old = await f.command('round-detail', { roundKey: 'first', deliveryId: original.deliveryId })
  assert.equal(old.work.at(-1).needsCheck, true)
  assert.equal(old.work.at(-1).recoveryId, undefined)
  assert.equal(old.work.at(-1).reply, 'late output')
  assert.equal(f.read().rooms[0].rounds[0].targets[0].reply, '原主管稿')
})

test('restart during a manual retry requires verification and never runs the saved request again', async t => {
  const hold = Promise.withResolvers()
  const f = fixture(t, { ids: ['d'], cliRun(id, input, n) {
    if (n === 1) throw Error('timeout')
    return hold.promise
  } })
  await f.send()
  const original = request((await f.view()).work[0])
  await f.command('retry-assignment', original)
  await setImmediate()
  // A second copy simulates process loss without letting the still-running
  // fixture overwrite its database when it finishes.
  const file = join(f.root, 'restart.json')
  writeFileSync(file, JSON.stringify(f.read()))
  const restored = createNativeGroups({ ...f.config, file })
  const data = { roomId: 'g', expectedEpoch: 'current' }
  const view = (await restored.command('view', data)).room
  const task = view.latestRound.tasks[0]
  assert.equal(task.status, 'interrupted')
  assert.ok(task.needsCheck && task.retryBlocked && task.recoveryId)
  assert.equal(view.latestRound.deliveryId, view.recentDeliveries[0].deliveryId)
  assert.equal((await restored.command('navigation')).rooms[0].needsCheck, true)
  await assert.rejects(restored.command('retry-assignment', { ...data, ...original }), /变更/)
  await assert.rejects(restored.command('retry-assignment', { ...data, ...request(task) }), /核对/)
  await restored.command('skip-assignment', { ...data, ...request(task) })
  assert.equal((await restored.command('navigation')).rooms[0].attention, undefined)
  assert.deepEqual(f.calls, ['lead', 'd', 'd'])
  hold.resolve('done')
  await setImmediate()
})

test('a late retry cannot hide a newer round’s genuine delivery failure', async t => {
  const hold = Promise.withResolvers()
  const f = fixture(t, { cliRun(id, input, n) {
    if (id === 'd' && n === 2) return hold.promise
    if (id === 'd' || (id === 'a' && n === 2)) throw Error('timeout')
    return 'ok'
  } })
  await f.send()
  await f.command('retry-assignment', request((await f.view()).work[3]))
  await setImmediate()
  await f.send('next', '@a 新消息')
  const blocked = await f.nav()
  hold.resolve('late')
  await setImmediate()
  assert.equal(blocked.attention, 'delivery')
  assert.equal(blocked.attentionName, 'a')
  assert.equal((await f.nav()).attentionId, blocked.attentionId)
})

test('pre-upgrade history stays readable without granting an unrecorded CLI binding', async t => {
  const legacy = key => ({ key, projectEpoch: 'current', coordinatorId: 'lead',
    targets: [{ id: 'lead', reply: '原稿', deliveryId: key, tasks: [{ id: key + '-item',
      memberId: 'd', name: 'd', goal: '已有任务', status: 'failed', reply: '部分', error: 'CLI 超时' }] }] })
  const f = fixture(t, { settings: { rounds: [legacy('old'), legacy('first')] } })
  const view = await f.view()
  assert.equal(view.work[0].reply, '部分')
  assert.equal(view.work[0].recoveryId, undefined)
  assert.match(view.work[1].retryBlocked, /旧分工/)
  await assert.rejects(f.command('retry-assignment', request(view.work[1])), /旧分工/)
  await f.command('skip-assignment', request(view.work[1]))
  assert.equal((await f.nav()).attention, undefined)
  assert.deepEqual(f.calls, [])
})

test('a changed CLI executable between model discovery and launch stops a manual job', async t => {
  const probe = Promise.withResolvers()
  let count = 0
  const f = fixture(t, { ids: ['d'], probeModels: () => ++count === 1 ? null : probe.promise })
  await f.send()
  await f.command('retry-assignment', request((await f.view()).work[0]))
  await setImmediate()
  assert.equal(count, 2)
  await f.command('cli-save', { id: 'd', agentId: 'antigravity', executable: '/changed' })
  probe.resolve(null)
  await setImmediate()
  assert.deepEqual(f.calls, ['lead', 'd'])
  assert.equal((await f.view()).work[1].needsCheck, true)
})

test('manual retry of failed rework restores actual instructions, independent of revocable CLI permissions and acceptance', async t => {
  const f = fixture(t, { ids: ['d'], settings: { template: '资料研究',
    reviewMode: 'auto', allowCliRework: true, cliReworkGrant: 'grant', maxAttempts: 2 },
    async coordinate(native, sessionId, [task]) {
      await native.reviewAssignment(sessionId, { taskId: task.id, verdict: 'reject', reviewNote: '来源不足', fixInstructions: '补充来源' })
    },
    cliRun(id, { task }, n) {
      if (n === 1) return '初稿'
      if (n === 2) throw Object.assign(Error('timeout'), { partialOutput: 'private partial' })
      assert.match(task, /补充来源/)
      assert.match(task, /初稿/)
      assert.match(task, /分工：原职责/)
      assert.doesNotMatch(task, /后续职责/)
      assert.doesNotMatch(task, /private partial/)
      return '另附来源'
    },
  })
  await f.command('member', { id: 'd', role: '原职责' })
  await f.send()
  await f.command('member', { id: 'd', role: '后续职责' })
  await f.command('max-attempts', { allowCliRework: false })
  const failed = (await f.view()).work.at(-1)
  assert.equal(failed.attempt, 2)
  await f.command('retry-assignment', request(failed))
  await setImmediate()
  const done = await f.view()
  assert.equal(done.latestRound.tasks.length, 1)
  const task = done.latestRound.tasks[0]
  assert.equal(task.reviewStatus, 'unreviewed')
  assert.equal(task.attempt, 2)
  assert.equal(done.allowCliRework, false)
  assert.equal((await f.nav()).reviewStatus, 'unreviewed')
  await assert.rejects(f.command('accept-assignment', { taskId: failed.id }), /最新/)
  await f.command('accept-assignment', { taskId: task.id })
  assert.equal((await f.nav()).attention, undefined)
  assert.equal((await f.view()).latestRound.tasks[0].acceptedByUser, true)
  assert.deepEqual(f.calls, ['lead', 'd', 'd', 'd'])
})

test('approval, question, failed task, escalation and suggested edits keep separate priority and scope', async t => {
  const worker = Promise.withResolvers()
  const finish = Promise.withResolvers()
  let runs = 0
  const f = fixture(t, { ids: ['worker', 'd', 'a'], settings: { reviewMode: 'auto', maxAttempts: 1 },
    async model(input) {
      if (++runs === 1) throw Error('timeout')
      worker.resolve(input)
      await finish.promise
      throw Error('审批拒绝')
    },
    async coordinate(native, sessionId, tasks) {
      await native.reviewAssignment(sessionId, { taskId: tasks[2].id, verdict: 'reject', reviewNote: '需要更新' })
    },
  })
  await f.send()
  const source = (await f.view()).latestRound
  await f.command('review-create', { roundKey: 'first', deliveryId: source.deliveryId })
  const paragraphId = (await f.command('review-view')).room.reviews[0].paragraphs[0].id
  await f.command('review-note', { paragraphId, text: '修改', revision: 0, replacement: '新稿' })
  await f.command('retry-assignment', request(source.tasks[0]))
  const { native, emit, agent } = await worker.promise
  const answer = native.askGroupQuestion({ agent, questions: [{ id: 'q', question: '继续？' }] })
  const host = Promise.withResolvers()
  emit('tool/call', { callId: 'c', name: 'read', arguments: '{}' })
  const decision = native.observeApproval({ agent, callId: 'c', toolName: 'read' }, () => host.promise)
  assert.equal((await f.nav()).attention, 'approval')
  assert.equal((await f.view()).latestRound.tasks[0].waiting, 'approval')
  host.resolve({ behavior: 'deny' })
  assert.equal((await decision).behavior, 'deny')
  const question = await f.nav()
  assert.equal(question.attention, 'question')
  await f.command('answer-question', { questionId: question.attentionId, answers: [{ id: 'q', custom: '不继续' }] })
  await answer
  assert.equal((await f.nav()).attentionId, source.tasks[1].id)
  finish.resolve()
  await setImmediate()
  await f.command('skip-assignment', request(source.tasks[1]))
  const retry = (await f.view()).latestRound.tasks[0]
  assert.equal(retry.status, 'failed')
  assert.equal((await f.view()).work.at(-1).error, '审批拒绝')
  assert.equal(runs, 2)
  await f.command('skip-assignment', request(retry))
  assert.equal((await f.nav()).reviewStatus, 'escalated')
  await f.command('accept-assignment', { taskId: source.tasks[2].id })
  assert.equal((await f.nav()).attention, 'review')
  assert.deepEqual((await f.command('questions')).approvals, [])
})

test('real subprocess timeout preserves stdout and a manual retry passes through the dispatch guard at spawn', async t => {
  let tool, attempts = 0
  const processes = []
  const gate = Promise.withResolvers()
  const f = fixture(t, { ids: ['d'], cliRun(id, { connection, cwd, signal, task, checkGrant }) {
    assert.equal(typeof checkGrant, 'function')
    return tool.execute({ agent: connection.agentId, task }, { signal }, { connection, cwd, checkGrant })
  } })
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = f.root
  t.after(() => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    for (const child of processes) if (child.exitCode === null && !child.killed) child.kill()
  })
  const subprocess = {
    resolveExecutable: executable => ++attempts === 4 ? gate.promise : executable,
    spawn({ cwd }) {
      assert.equal(cwd, f.root)
      // Exercise the actual child, pipes, termination and wait path without
      // invoking a logged-in coding agent, touching a real project or network.
      const script = attempts === 2 ? 'console.log("completed")' : 'console.log("partial"); setTimeout(() => {}, 4000)'
      const child = spawn(process.execPath, ['-e', script], { cwd })
      child.terminate = () => child.kill()
      child.done = new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('close', (exitCode, signal) => resolve({ exitCode, signal }))
      })
      processes.push(child)
      return child
    },
  }
  apply({ tools: { register(value) { tool = value } }, get: () => subprocess })
  // Advance only the 30-minute dispatch deadline, after the worker has
  // actually produced data. Worker startup speed must not affect this test.
  const timer = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
    if (delay === 30 * 60_000 && attempts !== 2) processes.at(-1).stdout.once('data', () => queueMicrotask(fn))
    return timer(fn, delay, ...args)
  })
  await f.send()
  await processes[0].done
  const failed = (await f.view()).work[0]
  assert.match(failed.reply, /超时前 stdout：\npartial/)
  assert.ok(processes[0].killed && failed.timedOut)
  await f.command('retry-assignment', request(failed))
  await setImmediate()
  await processes[1].done
  await setImmediate()
  assert.equal((await f.view()).work.at(-1).reply, 'completed')
  await f.send('second')
  await processes[2].done
  const next = (await f.view()).work.at(-1)
  await f.command('retry-assignment', { ...request(next), roundKey: 'second' })
  await setImmediate()
  assert.equal(attempts, 4)
  await f.command('cli-save', { id: 'd', agentId: 'codex', executable: '/changed' })
  gate.resolve('/original')
  await setImmediate()
  assert.equal(processes.length, 3)
  assert.equal((await f.view()).work.at(-1).needsCheck, true)
})

test('model retry reconstructs the original attachment and preserves partial text, never replacing it with a plain prompt', async t => {
  const sent = []
  const f = fixture(t, { ids: ['worker'], async model({ message, speak }) {
    sent.push(message)
    if (sent.length === 1) {
      speak('部分输出')
      throw Error('timeout')
    }
    speak('正常回复')
  } })
  const image = { type: 'image', mediaType: 'image/png', data: 'fixture' }
  await f.send('first', '读取附件', [image])
  const failed = (await f.view()).work[0]
  assert.equal(failed.reply, '部分输出')
  await f.command('retry-assignment', request(failed))
  await setImmediate()
  assert.equal(sent.length, 2)
  assert.notEqual(sent[0].id, sent[1].id)
  assert.deepEqual(sent[1].content[1], image)
  assert.equal((await f.view()).work[1].reply, '正常回复')
})

test('missing or non-owner original inputs never trigger a model on a guessed fallback', async t => {
  for (const mutate of [log => log.pop(), log => { log[0].data.source.principal = { kind: 'guest' } }]) {
    const f = fixture(t, { ids: ['worker'], model: () => { throw Error('timeout') } })
    await f.send('first', '读取附件', [{ type: 'image', mediaType: 'image/png', data: 'fixture' }])
    const failed = (await f.view()).work[0]
    mutate(f.sessionLog)
    await f.command('retry-assignment', request(failed))
    await setImmediate()
    assert.deepEqual(f.calls, ['lead', 'worker'])
    assert.match((await f.view()).work.at(-1).error, /无法读取原消息/)
  }
})
