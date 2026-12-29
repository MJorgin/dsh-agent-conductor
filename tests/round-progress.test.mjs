import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t, { rounds = [], run = () => 'checked', coordinate = () => 'reply' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-progress-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'rooms.json')
  const bots = [
    { id: 'lead', nickname: 'Lead', provider: 'p', model: 'm', modelName: 'Model' },
    ...['a', 'b'].map(id => ({ id, nickname: id, modelName: 'Check', kind: 'cli', connectionId: id })),
  ]
  const room = { id: 'g', title: 'Group', projectEpoch: 'current', workerCwd: dir, leadId: 'lead',
    members: bots.map(({ id }) => ({ id })), rounds }
  writeFileSync(file, JSON.stringify({ rooms: [room], bots, projects: {},
    cliConnections: ['a', 'b'].map(id => ({ id, agentId: 'fake' })),
    directs: [{ id: 'private', direct: true, leadId: 'lead', members: [{ id: 'lead' }],
      rounds: [{ text: 'private input', targets: [{ id: 'lead', reply: 'private reply' }] }] }] }))
  const agents = new Map()
  const config = {
    file, cli: { agents: [{ id: 'fake' }], timeouts: [30], run },
    catalog: async () => ({ models: [{ provider: 'p', id: 'm' }] }),
    controller: () => ({
      async create({ sessionId, cwd }) {
        agents.set(sessionId, {
          session: { header: { cwd }, snapshotEvents: () => [] }, model: { select() {} }, inject() {},
          followup(message) {
            const emit = (type, data) => native.event(sessionId, { type, data })
            emit('user/message', message)
            void (async () => {
              const speak = text => emit('assistant/message', { message: { content: [{ type: 'text', text }] } })
              const text = await coordinate(jobs => native.delegate(sessionId, jobs), speak, {
                canDelegate: native.canDelegate(sessionId), review: (input, write) => native.reviewTool(sessionId, input, write),
              })
              if (text) speak(text)
              emit('turn/end', { reason: { kind: 'completed' } })
            })().catch(error => emit('turn/end', { reason: { kind: 'error', error } }))
          },
        })
        return { sessionId }
      },
      async resolveAgent(id) { return { agent: agents.get(id) } },
    }),
  }
  let native = createNativeGroups(config)
  const command = (action, data) => native.command(action, { roomId: room.id, ...data })
  const view = async () => (await command('view')).room
  const send = async (...pairs) => {
    const messages = pairs.map(([rpcId, text]) => ({ role: 'user', id: 'message-' + rpcId, source: { kind: 'user', rpcId },
      content: [{ type: 'text', text }] }))
    const blocks = []
    for await (const chunk of native.stream({ sessionId: room.id, messages, signal: AbortSignal.timeout(3000) })) {
      if (chunk.type === 'text-delta') blocks.push(chunk.text)
    }
    return blocks
  }
  return { command, view, send, reload: () => { native = createNativeGroups(config) },
    saved: () => JSON.parse(readFileSync(file, 'utf8')).rooms[0] }
}

test('multi-mentions show only this round, including pending, failure and active retry', async t => {
  const slow = Promise.withResolvers()
  const retry = Promise.withResolvers()
  let attempts = 0
  const f = fixture(t, {
    run: ({ connection }) => connection.id === 'a' ? '## **Result** ' + '🐋'.repeat(150) : (++attempts === 1 ? slow.promise : retry.promise),
  })
  const original = ['first', '@a @b check']
  const first = f.send(original)
  await setImmediate()
  const current = (await f.view()).latestRound
  assert.equal(current.key, 'first')
  assert.equal(current.coordinatorId, undefined)
  assert.deepEqual(current.tasks, [])
  assert.deepEqual(current.targets.map(x => [x.id, x.status]), [['a', 'done'], ['b', 'running']])
  assert.equal(current.targets[0].summary, 'Result ' + '🐋'.repeat(93))
  slow.reject(Object.assign(Error('secret error'), { partialOutput: 'secret partial' }))
  await first
  const failed = (await f.view()).latestRound
  assert.equal(failed.targets[1].status, 'failed')
  assert.doesNotMatch(JSON.stringify(failed), /secret/)
  const again = f.send(original, ['retry', '重试失败投递 first'])
  await setImmediate()
  assert.equal((await f.view()).latestRound.targets[1].status, 'running')
  assert.equal((await f.view()).failed, false)
  assert.equal((await f.command('navigation')).rooms[0].attention, undefined)
  retry.resolve('retried')
  await again
  assert.equal((await f.view()).latestRound.targets[1].summary, 'retried')
  const simple = await f.send(['second', 'question'])
  assert.deepEqual(simple, ['[conductor-bot:lead]: #\n\n**Lead-Model**\n\nreply'])
  const { latestRound, recentDeliveries } = await f.view()
  assert.equal(latestRound.key, 'second')
  assert.deepEqual(latestRound.targets.map(x => x.id), ['lead'])
  assert.equal(latestRound.deliveryId, undefined)
  assert.deepEqual(recentDeliveries, [])
  assert.doesNotMatch(JSON.stringify(await f.command('navigation')), /latestRound|recentDeliveries|private reply/)
})

test('a second failure from the same target cannot be retried from an earlier prompt', async t => {
  const f = fixture(t, { run: () => { throw Object.assign(Error('timeout'), { partialOutput: 'initial output' }) } })
  const original = ['first', '@a hello']
  await f.send(original)
  const previous = (await f.view()).deliveries[0]
  await f.send(original, ['retry', '重试失败投递 first'])
  const current = (await f.view()).deliveries[0]
  assert.notEqual(current.attentionId, previous.attentionId)
  assert.equal(current.partial, 'initial output')
  await assert.rejects(f.command('retry', { expectedDeliveryIds: [previous.attentionId] }), /投递状态已变更/)
})

test('only final delegated summaries carry an opaque persisted id even for identical text', async t => {
  const hold = Promise.withResolvers()
  const f = fixture(t, {
    run: ({ connection }) => {
      if (connection.id === 'b') throw Object.assign(Error('worker error'), { partialOutput: 'private partial' })
      return hold.promise
    },
    coordinate: async delegate => {
      await delegate([{ memberId: 'a', goal: 'review' }, { memberId: 'b', goal: 'check' }])
      return 'first paragraph\n\nsecond paragraph'
    },
  })
  const first = f.send(['1', 'delegate'])
  await setImmediate()
  const inflight = await f.view()
  assert.deepEqual(inflight.latestRound.tasks.map(task => task.status), ['running', 'failed'])
  assert.equal(inflight.latestRound.deliveryId, undefined)
  assert.deepEqual(inflight.recentDeliveries, [])
  hold.resolve('complete')
  const blocks = await first
  const { latestRound, recentDeliveries } = await f.view()
  assert.ok(latestRound.deliveryId)
  assert.equal(latestRound.coordinatorId, 'lead')
  assert.deepEqual(latestRound.tasks.map(x => [x.memberId, x.status, x.summary]),
    [['a', 'done', 'complete'], ['b', 'failed', undefined]])
  assert.doesNotMatch(JSON.stringify(recentDeliveries), /private partial|worker error|first paragraph/)
  assert.equal(recentDeliveries[0].deliveryId, latestRound.deliveryId)
  assert.equal(f.saved().rounds[0].targets[0].deliveryId, latestRound.deliveryId)
  assert.equal(blocks.at(-1), '[conductor-bot:lead:current:' + latestRound.deliveryId + ']: #\n\n**Lead-Model**\n\nfirst paragraph\n\nsecond paragraph')
  assert.doesNotMatch(blocks.slice(0, -1).join(''), /:current:/)
  f.reload()
  assert.deepEqual((await f.view()).recentDeliveries, recentDeliveries)
  assert.deepEqual(await f.send(['1', 'delegate']), [blocks.at(-1)])
  await f.send(['2', 'delegate'])
  const next = await f.view()
  assert.notEqual(next.latestRound.deliveryId, latestRound.deliveryId)
  assert.deepEqual(next.recentDeliveries.map(item => item.key), ['2', '1'])
  await f.command('project', { workspaceId: '' })
  const after = await f.view()
  assert.equal(after.latestRound, undefined)
  assert.deepEqual(after.recentDeliveries, [])
  await assert.rejects(f.command('view', { roomId: 'private' }), /群不存在/)
})

test('only the final answer is a manuscript, earlier progress remains ordinary chat text', async t => {
  const f = fixture(t, { coordinate: async (delegate, speak) => {
    speak('Preparing…')
    await delegate([{ memberId: 'a', goal: 'review' }])
    return 'Summary\n\nFinal'
  } })
  const blocks = await f.send(['first', 'delegate'])
  assert.equal(blocks.at(-2), '[conductor-bot:lead]: #\n\n**Lead-Model**\n\nPreparing…')
  assert.match(blocks.at(-1), /^\[conductor-bot:lead:current:[a-z0-9-]+\]: #\n\n\*\*Lead-Model\*\*\n\nSummary\n\nFinal$/)
  assert.equal(f.saved().rounds[0].targets[0].reply, 'Summary\n\nFinal')
})

test('no card for failed, empty, progress-only or truncated coordinator output, even with completed tasks', async t => {
  let calls = 0
  const f = fixture(t, { coordinate: async (delegate, speak) => {
    if (calls === 2) speak('Preparing…')
    await delegate([{ memberId: 'b', goal: 'check' }])
    if (!calls++) throw Error('summary failed')
    if (calls === 4) return 'x'.repeat(20_001)
  } })
  for (const key of ['failed', 'empty', 'progress-only', 'truncated']) {
    const blocks = await f.send([key, 'delegate'])
    const { latestRound, recentDeliveries } = await f.view()
    assert.equal(latestRound.tasks[0].status, 'done')
    assert.equal(latestRound.deliveryId, undefined)
    assert.deepEqual(recentDeliveries, [])
    assert.doesNotMatch(blocks.join(''), /:current:/)
  }
})

test('delivery history is bounded by actual summaries, not by recentWork or current lead', async t => {
  const rounds = Array.from({ length: 10 }, (_, i) => ({
    key: 'key' + i, projectEpoch: 'current', coordinatorId: 'original',
    targets: [{ id: 'original', name: 'Original', reply: 'text', deliveryId: 'delivery' + i, tasks: [
      { id: 'parent' + i, memberId: 'a', goal: 'old goal', reply: 'rejected', status: 'done' },
      { id: 'child' + i, parentTaskId: 'parent' + i, memberId: 'b', attempt: 2, status: 'done', reviewMode: 'auto',
        goal: 'x'.repeat(4000), reply: 'y'.repeat(20000), reviewStatus: 'approved' },
    ] }],
  }))
  const f = fixture(t, { rounds: [...rounds,
    { key: 'more', projectEpoch: 'current', targets: [{ id: 'lead', reply: 'old reply', tasks: Array(30).fill({ status: 'done' }) }] },
    { key: 'old', projectEpoch: 'old', targets: [{ id: 'lead', reply: 'private' }] },
  ] })
  const { latestRound, recentDeliveries } = await f.view()
  assert.equal(latestRound.key, 'more')
  assert.deepEqual(latestRound.tasks, [])
  assert.deepEqual(recentDeliveries.map(item => item.key), ['key9', 'key8', 'key7', 'key6', 'key5', 'key4', 'key3', 'key2'])
  const row = recentDeliveries[0]
  assert.equal(row.coordinatorId, 'original')
  assert.equal(row.tasks.length, 1)
  assert.equal(row.tasks[0].id, 'child9')
  assert.equal(row.tasks[0].reviewStatus, 'approved')
  assert.equal(row.tasks[0].goal.length, 100)
  assert.equal(row.tasks[0].summary.length, 100)
  assert.equal(row.tasks[0].attempt, 2)
})

test('paragraph requests bind a single Bot to a current revision with no delegated work', async t => {
  let calls = 0
  const f = fixture(t, { coordinate: (_, __, { canDelegate, review }) => {
    calls++
    assert.equal(canDelegate, false)
    assert.throws(() => review({ paragraphId: first.id }), /指定段落/)
    const read = JSON.parse(review({ paragraphId: second.id }))
    review({ paragraphId: second.id, revision: read.revision, text: 'suggestion', replacement: 'new' }, true)
    return 'reviewed'
  } })
  const { reviewId } = await f.command('review-create', { text: 'before\n\nafter' })
  const [first, second] = (await f.command('review-view')).room.reviews[0].paragraphs
  const ref = '#' + reviewId.slice(0, 8)
  for (const [key, text] of [['zh', '【稿件 ' + ref + ' · v1 · 第 2 段】'], ['en', '【Draft ' + ref + ' · v1 · §2】']]) {
    assert.match((await f.send([key, text]))[0], /reviewed/)
  }
  assert.equal((await f.command('review-view')).room.reviews[0].paragraphs[1].notes.length, 2)
  await f.command('review-edit', { paragraphId: second.id, revision: 0, replacement: 'v2' })
  assert.match((await f.send(['stale', '【Draft ' + ref + ' · v1 · §2】']))[0], /版本已变化/)
  assert.match((await f.send(['cli', '@a 【Draft ' + ref + ' · v2 · §1】']))[0], /模型 Bot/)
  assert.equal((await f.view()).latestRound.key, 'en')
  assert.equal(calls, 2)
})

test('a receipt outside the recent window is read by round and delivery, never by the current lead or same text', async t => {
  const f = fixture(t, { coordinate: async delegate => {
    await delegate([{ memberId:'a', goal:'verify' }])
    return 'same text'
  } })
  await f.send(['first','original'])
  const { key:roundKey, deliveryId, tasks } = (await f.view()).latestRound
  assert.ok(deliveryId)
  for (let i=0; i<25; i++) await f.send(['later'+i,'later'])
  const current = await f.view()
  assert.ok(!current.work.some(item => item.id === tasks[0].id))
  const fields = { expectedEpoch:'current', roundKey, deliveryId }
  const { round, work } = await f.command('round-detail',fields)
  assert.equal(round.key,'first')
  assert.deepEqual(work.map(item => item.id),[tasks[0].id])
  assert.equal(work[0].reply,'checked')
  assert.equal(work[0].recoveryId,undefined)
  await assert.rejects(f.command('round-detail',{...fields,deliveryId:current.latestRound.deliveryId}))
  await assert.rejects(f.command('round-detail',{...fields,expectedEpoch:'previous'}))
  await assert.rejects(f.command('round-detail',{...fields,roundKey:'missing'}))
})


test('a stale work card cannot accept the previous round after a newer mention', async t => {
  const f = fixture(t, { rounds: [
    { key:'first', projectEpoch:'current', targets:[{ id:'lead', reply:'summary', tasks:[
      { id:'old', status:'done', memberId:'a', autoReview:true, reviewStatus:'escalated', reply:'archived' }
    ] }] },
    { key:'later', projectEpoch:'current', targets:[{ id:'b', reply:'new' }] }
  ] })
  await assert.rejects(f.command('accept-assignment',{ taskId:'old' }), /分工/)
  assert.equal((await f.view()).work[0].acceptedByUser,undefined)
})
