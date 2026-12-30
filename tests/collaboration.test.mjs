import assert from 'node:assert/strict'
import test from 'node:test'
import { collaboration, newWorkflow, runWorkflow, workflowView } from '../conductor-collaboration.js'

const roster = ['one', 'two', 'three'].map(id => ({ id, model: 'same' })).concat({ id: 'local', kind: 'cli' })
const burger = { burger: true, executorId: 'two', reviewerId: 'three', timing: 'live' }
const both = { ...burger, potato: true }
async function run({ mode = both, request = '', hasAttachments, review, draft, prior, before, mayRework = () => true, responses = {} } = {}) {
  const flow = newWorkflow(collaboration(mode, 'one', roster), 'one', 'secret', prior)
  const trace = []
  const result = await runWorkflow(flow, {
    save() {}, guard() {}, request, hasAttachments, isCli: mode.executorId === 'local', mayRework,
    send: async (e, prompt) => {
      trace.push([e.stage, e.id, prompt])
      before?.(e, flow)
      if (e.stage in responses) return responses[e.stage]
      if (e.stage === 'draft') return draft ? draft(e) : '稿件 ' + e.attempt
      if (e.stage === 'review') return review ? review(e) : 'PASS\n核对了两项来源'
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
    review: () => 'REVISE\n请补充出处' })
  assert.equal(flow.bites, 2)
  assert.equal(flow.state, 'revise')
  assert.deepEqual(trace.map(t => t[0]), ['plan', 'criteria', 'draft', 'review'])
})

test('reviews bind to the completed host request, never to a model-echoed marker', async () => {
  const { flow, trace } = await run()
  assert.equal(flow.receipt.requestId, flow.entries.at(-1).requestId)
  assert.equal(flow.receipt.flowId, flow.id)
  assert.equal(flow.receipt.reviewerId, 'three')
  assert.equal(new Set(flow.entries.map(e => e.requestId)).size, flow.entries.length)
  assert.doesNotMatch(trace.at(-1)[2], /Receipt:|plan result|sample result|feedback result/)
  assert.doesNotMatch(JSON.stringify(workflowView(flow, true)), /requestId|contextId/)
  for (const tamper of [
    (f, e) => { e.requestId = 'old' }, (f, e) => { e.id = 'other' },
    f => { f.taskId = 'elsewhere' }, f => { f.entries.at(-2).reply += ' changed' },
    f => { f.attempt++ }, f => { f.id = 'replaced' }
  ]) {
    const { flow } = await run({ before: (e, f) => { if (e.stage === 'review') tamper(f, e) } })
    assert.equal(flow.state, 'verify')
    assert.equal(flow.receipt, undefined)
  }
})

test('invalid answers get one format retry, never another CLI job; explicit uncertainty is final', async () => {
  for (const answer of ['PASS', 'PASS\n[Receipt:old]', 'PASS\n核对正确\n[Receipt:old]', '可能 PASS\n有证据', 'PASS\nREVISE\n缺引用']) {
    const { flow, trace } = await run({ mode: { ...both, executorId: 'local' }, review: () => answer })
    assert.deepEqual(trace.map(t => t[0]), ['plan', 'criteria', 'draft', 'review', 'review'])
    assert.equal(flow.state, 'verify')
    assert.match(flow.reason, /格式有误/)
    assert.equal(flow.receipt, undefined)
  }
  let count = 0
  const { flow } = await run({ review: () => ++count === 1 ? 'PASS' : 'PASS：已核对三个来源' })
  assert.equal(flow.state, 'passed')
  assert.equal(flow.attempt, 1)
  assert.equal(count, 2)
  const uncertain = await run({ review: () => 'VERIFY\n待核实来源' })
  assert.equal(uncertain.flow.state, 'verify')
  assert.equal(uncertain.trace.length, 6)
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
  const review = () => 'REVISE\n缺引用'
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

test('automatic routing keeps three independent Bots and preserves explicit review timing', async () => {
  const mode = { ...both, timing: 'auto' }
  const request = '请帮我将这句话改写为一句话'
  const quick = await run({ mode, request })
  assert.deepEqual(quick.trace.map(t => t[0]), ['plan', 'criteria', 'draft', 'review'])
  assert.equal(new Set(quick.trace.map(t => t[1])).size, 3)
  assert.equal(quick.flow.route, 'final')
  for (const args of [{ mode, request, hasAttachments: true }, { mode, request: '设计应用并写一段文字介绍' },
    { mode, request: '审查这份需求' }, { mode: both, request }]) {
    assert.equal((await run(args)).flow.route, 'live')
  }
  assert.equal((await run({ mode: { ...mode, timing: 'final' }, request: '调研并写报告' })).flow.route, 'final')
})

test('check the entire draft before review, route only actionable corrections and respect attempt limits', async () => {
  const request = '最终只交一段纯文字，含标点数字不超过 150 字，不要标题或过程说明。'
  const bad = '稿'.repeat(148) + '\n\n核对说明：字数合格'
  const { flow, trace, result } = await run({ request, draft: e => e.attempt === 1 ? bad : '修订稿' })
  assert.equal(flow.state, 'passed')
  assert.equal(flow.attempt, 2)
  assert.equal(trace.filter(t => t[0] === 'review').length, 1)
  assert.match(trace.findLast(t => t[0] === 'draft')[2], /上限 150/)
  assert.doesNotMatch(trace.at(-1)[2], /字数合格/)
  assert.equal(result.text, '修订稿')
  for (const mode of [{ potato: true }, { ...both, executorId: 'local' }]) {
    const limited = await run({ request, mode, draft: () => bad, responses: { potato: bad }, mayRework: () => false })
    assert.equal(limited.flow.state, 'revise')
    assert.equal(limited.flow.receipt, undefined)
    assert.match(limited.flow.reason, /上限 150/)
    assert.equal(limited.trace.filter(t => ['potato', 'draft'].includes(t[0])).length, 1)
    assert.equal(limited.trace.filter(t => t[0] === 'review').length, 0)
  }
})

test('a mid-round clarification updates the effective limit without invalidating earlier planning', async () => {
  const { flow } = await run({ request: '不超过 100 字', before: (e, f) => {
    if (e.stage === 'sample') { f.notes.push('改为最多 2 字'); f.revision++ }
  }, draft: () => '还是太长', mayRework: () => false })
  assert.equal(flow.state, 'revise')
  assert.match(flow.reason, /上限 2/)
})

test('a changed format limit unlocks a previously nonconforming draft only for fresh review', async () => {
  const draft = () => '同一稿'
  const prior = await run({ draft, request: '最多2字', mayRework: () => false })
  assert.equal(prior.flow.state, 'revise')
  const next = await run({ draft, prior: prior.flow, request: '最多2字。改为最多20字。' })
  assert.equal(next.flow.state, 'passed')
  assert.equal(next.flow.receipt.attempt, 2)
})

test('short text with a prohibition on file access is eligible for the fast path', async () => {
  const { flow } = await run({ request: '请用一段纯文字说明，不读写文件，不执行命令。', mode: { ...both, timing: 'auto' } })
  assert.equal(flow.route, 'final')
})

test('a repeated unsupported comparison of an increment to full capacity needs verification', async () => {
  const draft = () => '仅当确认新增人数超现容量且大场费用可接受再换。'
  const blocked = await run({ draft, review: () => 'PASS\n确认新增人数超现容量，条件清晰。' })
  assert.equal(blocked.flow.state, 'verify')
  assert.match(blocked.trace.at(-1)[2], /单独核验/)
  assert.equal(blocked.flow.receipt, undefined)
  const ok = await run({ draft: () => '确认总人数超现容量时再换。' })
  assert.equal(ok.flow.state, 'passed')
  for (const reason of ['无', 'N/A', '未核实', '- REVISE 需要修改']) {
    assert.equal((await run({ review: () => 'PASS\n' + reason })).flow.state, 'verify')
  }
})

test('distinguish declared unknowns from prerequisites without overruling a member or retrying an executor', async () => {
  const request = '费用均未知。请给条件性建议，写明谁去核实。'
  const missing = 'NEED_INPUT\n请补充费用报价'
  const blocked = await run({ request, responses: { criteria: missing } })
  assert.equal(blocked.flow.state, 'input')
  assert.deepEqual(blocked.trace.map(t => t[0]), ['plan', 'criteria', 'criteria'])
  for (const extra of ['需要授权才能查询费用', '缺少附件和费用', '请补充名单']) {
    const a = await run({ request, responses: { criteria: 'NEED_INPUT\n' + extra } })
    assert.equal(a.trace.length, 2)
    assert.equal(a.flow.state, 'input')
  }
  const waiting = await run({ request: request + '等我确认后再写', responses: { criteria: missing } })
  assert.equal(waiting.trace.length, 2)
  const paused = await run({ request, draft: () => missing })
  assert.equal(paused.flow.state, 'input')
  assert.equal(paused.trace.filter(t => t[0] === 'draft').length, 1)
  let attempt = 0
  const flow = newWorkflow(both, 'one', 'valid')
  await runWorkflow(flow, {
    request, save() {}, guard() {}, mayRework: () => false,
    send: async e => e.stage === 'criteria' && ++attempt === 1 ? missing : e.stage === 'review' ? 'PASS\n已保留不确定性' : '待核实后决定',
  })
  assert.equal(flow.state, 'passed')
  assert.equal(attempt, 2)
})

test('a stated pricing unknown cannot justify categorical savings in a decision memo', async () => {
  const request = '场地费用均未知，请给条件性建议，写明应核实什么。'
  for (const text of ['不换场省费。','不换不增场地费。','不换可免大场地增量费用。']) {
    const a = await run({ request, draft: () => text, mayRework: () => false })
    assert.equal(a.flow.state, 'revise')
    assert.match(a.flow.reason, /费用尚未确定/)
  }
  for (const text of ['未必更省钱。', '若原价更低且有余量则保留。', '需核实是否更省钱。']) {
    const a = await run({ request, draft: () => text })
    assert.equal(a.flow.state, 'passed')
  }
})

test('unproven forecasts require evidence for that statement, not a paraphrase of another condition', async () => {
  const request = '下次实际需求未知，请根据本月记录给出建议，写明核实条件。'
  const claim = '候补若愿参会将超过现有席位'
  const draft = () => '不换场可维持现状，但' + claim + '；若确定需求超出容量再换。'
  const a = await run({ request, draft, review: () => 'PASS\n已说明需求超出容量时再换。' })
  assert.equal(a.flow.state, 'verify')
  assert.match(a.flow.reason, /基准/)
  assert.match(a.trace.at(-1)[2], /历史数据/)
  const b = await run({ request, draft: () => '新增订单将超过总库存。' })
  assert.equal(b.flow.state, 'verify')
  const c = await run({ request, draft: () => '新增需求可能超出容量。请核实总数。' })
  assert.equal(c.flow.state, 'passed')
})

test('a conjunction does not make the opposite of both conditions true in its fallback', async () => {
  const draft = () => '若需求超过库存且报价可接受，则采购，否则库存足够。'
  const a = await run({ draft, review: () => 'PASS\n库存和报价都有出处' })
  assert.equal(a.flow.state, 'verify')
  assert.match(a.flow.reason, /只满足一部分/)
  assert.match(a.trace.at(-1)[2], /只有一项成立/)
  const b = await run({ draft, review: () => 'REVISE\n仅价格过高时仍可能缺货', mayRework: () => false })
  assert.equal(b.flow.state, 'revise')
  const c = await run({ draft: () => '若缺货且价格合适就下单，否则暂缓并标记缺口。', review: () => 'PASS\n仅满足缺货时暂缓并标记缺口，不会误报库存足够。' })
  assert.equal(c.flow.state, 'passed')
})

test('an implicit forecast needs an independent check even if all historical numbers are correct', async () => {
  const request = '请给下次活动的换场建议，候补意愿未知，写明核实条件。'
  const draft = () => '本期满员。不换场无余席。若愿来者少则不换。'
  const mode = { ...both, executorId: 'local' }
  const generic = 'PASS\n人数有出处，已交代条件和分工。'
  const a = await run({ request, draft, mode, review: () => generic })
  assert.equal(a.flow.state, 'verify')
  assert.equal(a.flow.receipt, undefined)
  assert.equal(a.result.text, draft())
  assert.deepEqual(a.trace.map(t => t[0]), ['plan', 'criteria', 'draft', 'review', 'review'])
  assert.match(a.trace.at(-1)[2], /跨期推断/)
  let n = 0
  const b = await run({ request, draft, mode, mayRework: () => false,
    review: () => ++n === 1 ? generic : 'REVISE\n用户问“下次活动”，稿中“不换场无余席”缺乏依据。反例是原报名者也可能缺席。' })
  assert.equal(b.flow.state, 'revise')
  assert.equal(b.flow.receipt.requestId, b.flow.entries.at(-1).requestId)
  assert.equal(b.trace.filter(t => t[1] === 'local').length, 1)
})

test('an internally contradictory omission is rechecked without asking the author to add branch tests', async () => {
  const request = '请用表名标注数据出处，说明换场条件。'
  const draft = () => '报名表120人，名额表90席。若候补确认参加且费用合适则换场，否则不换。'
  let n = 0
  const { flow, trace, result } = await run({ request, draft, mode: { ...both, executorId: 'local' },
    review: () => ++n === 1
      ? 'REVISE\n用户要求“用表名标注数据出处”。数据出处未标注表名：稿件用了“报名表”“名额表”字样，满足出处标注。请补充各种分支。'
      : 'PASS\n表名齐全。只满足一个条件时，“否则不换”是备用动作，没有断言原场地一定够用。' })
  assert.equal(flow.state, 'passed')
  assert.equal(result.text, draft())
  assert.match(flow.entries.at(-2).check, /矛盾/)
  assert.equal(trace.filter(t => t[1] === 'local').length, 1)
  assert.doesNotMatch(trace.at(-1)[2], /请补充各种分支/)
})

test('a valid conditional decision in another domain can pass on the first review', async () => {
  const { flow, trace } = await run({
    request: '下季度需求未知，请给采购建议与核实条件。',
    draft: () => '先核实季度库存与报价。若缺货且价格合适就下单，否则暂缓。',
    review: () => 'PASS\n下期需求可能下降。只有一项成立时“暂缓”仅是动作，不保证库存足够。'
  })
  assert.equal(flow.state, 'passed')
  assert.equal(trace.filter(t => t[0] === 'review').length, 1)
})

test('an invented or already present requirement cannot authorize rewriting, a real omission can', async () => {
  const request = '用中文说明故障原因和恢复时间。'
  const draft = () => '故障原因是缓存失效。'
  for (const review of ['REVISE\n用户要求“补充英文版”，稿件“缓存失效”只有中文。', 'REVISE\n用户要求“故障原因”，本稿缺少“缓存失效”。']) {
    const a = await run({ request, draft, review: () => review })
    assert.equal(a.flow.state, 'verify')
    assert.equal(a.flow.receipt, undefined)
    assert.equal(a.trace.filter(t => t[0] === 'draft').length, 1)
  }
  const b = await run({ request, draft, mayRework: () => false,
    review: () => 'REVISE\n用户要求“恢复时间”，当前稿缺少恢复时间。' })
  assert.equal(b.flow.state, 'revise')
  assert.equal(b.trace.filter(t => t[0] === 'review').length, 1)
})

test('malformed evidence and conflicting conclusions share a single retry that also checks freshness', async () => {
  let n = 0
  const a = await run({ review: () => ++n === 1 ? 'PASS' : 'PASS\n该稿不符合要求，必须修改。' })
  assert.equal(a.flow.state, 'verify')
  assert.equal(n, 2)
  assert.match(a.flow.reason, /冲突/)
  let reviews = 0
  const b = await run({ before(e, flow) {
    if (e.stage === 'review' && ++reviews === 2) flow.revision++
  }, review: () => reviews === 1 ? 'PASS\n该稿不符合要求，必须修改。' : 'PASS\n标题和正文均已核对。' })
  assert.equal(b.flow.state, 'verify')
  assert.equal(b.flow.receipt, undefined)
  assert.equal(b.flow.entries.at(-1).stale, true)
})

test('a fallback or outcome cannot be reinterpreted as a mere action by the reviewer', async () => {
  const request = '给下季度采购建议。费用未知，请写核实条件。本季度仓库已满。'
  for (const [text, claim] of [
    ['若需求增长且价格合理则采购，否则库存足够。', '否则库存足够'],
    ['沿用方案无余量。扩仓可增加容量。', '沿用方案无余量']
  ]) {
    const a = await run({ request, draft: () => text,
      review: () => 'PASS\n“' + claim + '”只是行动。只满足需求增长时也沿用原方案。“本季度仓库已满”是历史事实。' })
    assert.equal(a.flow.state, 'verify')
    assert.ok(a.flow.reason.includes(claim))
    assert.equal(a.trace.filter(t => t[0] === 'draft').length, 1)
  }
  const b = await run({ request: request + '下季度已确认需求上限50件，常备库存60件。',
    draft: () => '若价格低且交货快则补货，否则库存足够。',
    review: () => 'PASS\n“否则库存足够”由“下季度已确认需求上限50件”和60件库存支持。即便只满足低价，也不必用历史数据推断需求。' })
  assert.equal(b.flow.state, 'passed')
})

test('a new metric needs a separate source or measurement procedure, not a repetition of the comparison', async () => {
  const request = '请给设备更新建议，核实条件列清楚，报价未知。'
  const proposal = '若节电收益能覆盖租金则更换。'
  const a = await run({ request, draft: () => '向厂家核实报价。' + proposal,
    review: () => 'PASS\n“节电收益能覆盖租金”可由“向厂家核实报价”判断。' })
  assert.equal(a.flow.state, 'verify')
  assert.match(a.flow.reason, /节电收益/)
  const b = await run({ request, draft: () => '请运维据电表估算节电收益，向厂家核实租金。' + proposal,
    review: () => 'PASS\n“节电收益能覆盖租金”的两侧分别由“据电表估算节电收益”和“向厂家核实租金”给出。' })
  assert.equal(b.flow.state, 'passed')
})

test('a personal tradeoff should not need an unsolicited numeric policy', async () => {
  let n = 0
  const a = await run({
    request: '给采购建议，价格未知，说明核实条件。',
    draft: () => '请向厂商询价，若报价可接受再购买。',
    review: () => ++n === 1 ? 'REVISE\n用户要求“核实条件”，稿中“报价可接受”没有判断标准，需要补充阈值。'
      : 'PASS\n“请向厂商询价”后由读者自行判断报价是否可接受。'
  })
  assert.equal(n, 2)
  assert.equal(a.flow.state, 'passed')
  assert.equal(a.trace.filter(t => t[0] === 'draft').length, 1)
})

test('missing evidence in a decision memo is not a claim about future capacity', async () => {
  const a = await run({
    request: '给下季度采购建议。费用未知，请写核实条件。',
    draft: () => '供应商没有正式报价。现有数据不足。请先询价再决定。',
    review: () => 'PASS\n“供应商没有正式报价”保留了费用未知的前提。没有根据历史数据预测下季度需求。'
  })
  assert.equal(a.flow.state, 'passed')
  assert.equal(a.trace.filter(t => t[0] === 'review').length, 1)
})

test('an unknown in a quote is not a projection baseline, and an imagined restriction is not a requirement', async () => {
  const request = '下季度已确认最低产量120件。运费未知。请给出采购建议并说明核实条件。'
  const draft = () => '产量将超过100件。请先询价。'
  const a = await run({ request, draft,
    review: () => 'PASS\n“产量将超过100件”的前提是“运费未知”，没有使用历史基准。' })
  assert.equal(a.flow.state, 'verify')
  const b = await run({ request, draft,
    review: () => 'PASS\n“产量将超过100件”有“下季度已确认最低产量120件”作为基准，历史波动不影响该下限。' })
  assert.equal(b.flow.state, 'passed')
  const c = await run({ request, draft: () => '若核实需求超出库存则采购。',
    review: () => 'REVISE\n“若核实需求超出库存则采购”不能保证及时到货。反例是延迟交货。' })
  assert.equal(c.flow.state, 'verify')
  assert.equal(c.trace.filter(t => t[0] === 'draft').length, 1)
})
