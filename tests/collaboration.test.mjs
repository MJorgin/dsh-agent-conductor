import assert from 'node:assert/strict'
import test from 'node:test'
import { collaboration, newWorkflow, runWorkflow, workflowView } from '../conductor-collaboration.js'

const roster = ['one', 'two', 'three'].map(id => ({ id, model: 'same' })).concat({ id: 'local', kind: 'cli' })
const burger = { burger: true, executorId: 'two', reviewerId: 'three', timing: 'live' }
const both = { ...burger, potato: true }
const token = prompt => prompt.match(/\[Receipt:[0-9a-f]+\]/g).at(-1)
async function run({ mode = both, review, draft, prior, before, mayRework = () => true, responses = {} } = {}) {
  const flow = newWorkflow(collaboration(mode, 'one', roster), 'one', 'secret', prior)
  const trace = []
  const result = await runWorkflow(flow, {
    save() {}, guard() {}, isCli: mode.executorId === 'local', mayRework,
    send: async (e, prompt) => {
      trace.push([e.stage, e.id, prompt])
      before?.(e, flow)
      if (e.stage in responses) return responses[e.stage]
      if (e.stage === 'draft') return draft ? draft(e) : '稿件 ' + e.attempt
      if (e.stage === 'review') return review ? review(e, token(prompt)) : 'PASS\n核对了两项来源\n' + token(prompt)
      return e.stage + ' result'
    }
  })
  return { flow, trace, result }
}

test('distinct bot identities suffice with identical models; only the executor may use a CLI', () => {
  assert.equal(collaboration({}, 'one', roster), null)
  assert.throws(() => collaboration({ burger: 'true' }, 'one', roster))
  for (const id of ['one', 'two', 'local', 'missing']) assert.throws(() => collaboration({ ...burger, reviewerId: id }, 'one', roster))
  assert.throws(() => collaboration(burger, 'local', roster))
  assert.equal(collaboration({ ...burger, executorId: 'local' }, 'one', roster).timing, 'final')
})

test('live exchange shares evidence and counterexamples with only one final draft', async () => {
  const { flow, trace, result } = await run()
  assert.deepEqual(trace.map(t => t[0]), ['plan', 'criteria', 'sample', 'feedback', 'draft', 'review'])
  assert.deepEqual(trace.map(t => t[1]), ['one', 'three', 'two', 'three', 'two', 'three'])
  assert.doesNotMatch(trace[1][2], /plan result/)
  assert.match(trace[2][2], /plan result[\s\S]+criteria result/)
  assert.match(trace[3][2], /sample result/)
  assert.match(trace[4][2], /feedback result/)
  assert.match(trace[5][2], /稿件 1/)
  assert.equal(flow.bites, 3)
  assert.equal(flow.receipt.digest, flow.entries.at(-2).digest)
  assert.equal(result.text, '稿件 1')
  assert.doesNotMatch(JSON.stringify(workflowView(flow)), /稿件 1|plan result|secret/)
  assert.doesNotMatch(JSON.stringify(workflowView(flow, true)), /secret|Receipt:/)
})

test('potato alone uses the current model, with zero independent approvals', async () => {
  const { flow, trace } = await run({ mode: { potato: true } })
  assert.deepEqual(trace.map(t => t[0]), ['potato'])
  assert.equal(flow.state, 'done')
  assert.equal(flow.receipt, undefined)
})

test('with final-only review the CLI is not sampled or retried without permission', async () => {
  const { flow, trace } = await run({ mode: { ...both, executorId: 'local' }, mayRework: () => false,
    review: (e, id) => 'REVISE\n请补充出处\n' + id })
  assert.equal(flow.bites, 2)
  assert.equal(flow.state, 'revise')
  assert.deepEqual(trace.map(t => t[0]), ['plan', 'criteria', 'draft', 'review'])
})

test('a review must identify this exact draft and include evidence', async () => {
  for (const review of [() => 'PASS', () => 'PASS\n核对正确', (_, id) => 'PASS\n' + id,
    (_, id) => '可能 PASS\n有证据\n' + id, (_, id) => 'VERIFY\n待核实来源\n' + id]) {
    const { flow } = await run({ review })
    assert.equal(flow.state, 'verify')
    assert.equal(flow.bites, 2)
  }
  let previous
  const { flow } = await run({ review: (e, id) => {
    if (e.attempt === 1) { previous = id; return 'REVISE\n缺引用\n' + id }
    return 'PASS\n核对正确\n' + previous
  } })
  assert.equal(flow.attempt, 2)
  assert.equal(flow.state, 'verify')
  assert.equal(flow.receipt, undefined)
})

test('a requirement arriving during the final review invalidates its PASS', async () => {
  const { flow } = await run({ before: (entry, flow) => { if (entry.stage === 'review') flow.revision++ } })
  assert.equal(flow.state, 'verify')
  assert.equal(flow.bites, 2)
  assert.ok(flow.entries.at(-1).stale)
})

test('empty results, interruption and oversize text do not count as a draft', async () => {
  for (const draft of ['', '（CLI 无文字输出）', '（无文字回复）', 'a'.repeat(20001), () => { throw Error('取消') }]) {
    const { flow } = await run({ draft: typeof draft === 'function' ? draft : () => draft })
    assert.equal(flow.state, 'interrupted')
    assert.equal(flow.bites, 1)
  }
})

test('a new attempt must address rejection, even across an explicit restart', async () => {
  const draft = () => '没有变化的版本'
  const review = (_, token) => 'REVISE\n缺引用\n' + token
  const stopped = await run({ draft, review, mayRework: () => false })
  const { flow } = await run({ draft, prior: stopped.flow })
  assert.equal(flow.taskId, stopped.flow.taskId)
  assert.notEqual(flow.id, stopped.flow.id)
  assert.equal(flow.state, 'revise')
  assert.equal(flow.attempt, 2)
  assert.equal(flow.bites, 2)
  const loop = await run({ review })
  assert.equal(loop.flow.attempt, 3)
  assert.equal(loop.flow.state, 'revise')
  assert.match(loop.trace.findLast(t => t[0] === 'draft')[2], /缺引用/)
})

test('missing input pauses after collecting both initial responses', async () => {
  const { flow } = await run({ responses: { plan: 'NEED_INPUT\n名额表？', criteria: 'NEED_INPUT\n签到表？' } })
  assert.equal(flow.entries.length, 2)
  assert.equal(flow.state, 'input')
  assert.equal(flow.bites, 0)
  assert.match(flow.reason, /名额表？\n签到表？/)
})
