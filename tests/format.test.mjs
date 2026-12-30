import assert from 'node:assert/strict'
import test from 'node:test'
import { formatCheck } from '../conductor-format.js'

// Actual synthetic-task drafts from the local 0.15.0 trial. Format does not imply factual accuracy.
const goal = '写一条可直接转发给没参会负责人的中文决策便笺，建议下次活动是否换更大场地。报名表显示共 120 人报名，含 30 名候补；名额表显示 90 席全部分配；签到表记录 90 人到场。候补参加意愿与两种场地的费用均未知。请先给明确建议，用表名标注数据出处，比较换场与不换场，写清什么情况会改变建议，以及谁去向谁核实什么。最终只交一段纯文字，含标点数字不超过 150 字，不要标题或过程说明。只用以上虚构数据，勿查外部资料，不调用工具，不读写文件，不执行命令，不代发。'
const drafts = [
  '建议暂不换更大场地：《报名表》120人中30人为候补，《名额表》90席已全部分配，《签到表》90人到场，暂无扩容依据。换场可多容纳愿来的候补，但两场地费用未知；不换场省费，却可能错失候补。请活动负责人向候补核实参加意愿，向场地方核实两场地费用与容量；若愿来候补多且增支可接受则换。',
  '建议下次活动暂不换场：《报名表》120人含候补30，《名额表》90席已全分配，《签到表》90人到场，不换场沿用90席；换场取决于候补意愿及两场地费用，均未知。若会务负责人向报名表维护者核实候补中愿参加人数是否达到新增席位数，且财务负责人向场地供应商核实两场地费用后由总负责人认定可承受，则改换场。\n\n核对说明（非便笺正文）：正文148字，单一自然段，三组数据均随表名标注；候补意愿、两场地费用及新增席位数尚未核实，已分别列入核实和认定事项。',
  '建议暂不换场：名额表显示90席已全部分配，签到表显示90人到场，报名表显示120人报名、其中30人候补，但候补是否愿意到场、两种场地费用均未知。换场若候补不来，新增费用会被浪费；不换场则候补可能无法参加。请活动负责人向候补核实愿到场人数，并向两家场地方询价；若愿意到场的候补所分摊的费用总额足以覆盖新增费用，则换场。',
  '建议下次暂不换场。报名表显示120人报名（含30名候补），名额表显示90席全部分配，签到表记录90人到场。原场已满，换大场可增席，但候补意愿和两处费用均未知。请报名组向全体报名者（含候补）确认下次参加意愿，场务向两家场馆询价。若确认参加人数超过90人且大场地报价在预算内，再换场。',
  '建议暂不换场。报名表120人含30候补，名额表90席全分配，签到表90人到场，已满足实际需求。换场能接纳候补，但费用未知、有风险；不换场成本可控，但候补难入场。若候补意愿强且大场费用可负担，则改换。请报名负责人向候补核实意愿，财务向场地方核两种费用。',
  '建议暂不换场：【名额表】90席已全部分配，【签到表】90人到场；【报名表】120人报名，含30名候补。不换场可承接90名到场者；换场或可容纳候补，但意愿与两种场地费用未知。请负责人向候补核实参加更大场地的意愿，向场地方核实两种场地费用；若候补愿参加且负责人确认换场费用可承受，则改议换场。',
]

test('the six trial drafts are checked in full, including the extra verification paragraph', () => {
  const results = drafts.map(d => formatCheck(goal, [], d))
  assert.deepEqual(results.map(r => r.issues.length > 0), [false, true, true, false, false, false])
  for (const [i, size] of [140, 220, 158, 140, 125, 144].entries()) {
    assert.match(results[i].summary, new RegExp(size + '.*150'))
  }
  const why = results[1].issues.join(' ')
  assert.match(why, /220.*150/)
  assert.match(why, /2 段/)
  assert.match(why, /说明/)
  assert.match(results[2].issues.join(' '), /158.*150/)
})

const fails = (request, text, notes = []) => formatCheck(request, notes, text).issues.length > 0

test('explicit upper limits include code points, digits and punctuation', () => {
  for (const goal of ['最多 3 字', '不超过３个字符', '3 字以内', '限3字', '字数上限为 3', '≤3字', 'Up to 3 characters', 'max 3 chars', 'no more than 3 characters', 'maximum 3 characters', '3 characters max', '不能超过3字', '少于4字']) {
    assert.equal(fails(goal, '🍔2。'), false, goal)
    assert.equal(fails(goal, '🍔2。好'), true, goal)
  }
  assert.equal(fails('In at most 3 words.', 'Hello, this is fine.'), true)
  assert.equal(fails('In at most 3 words.', "I don't think."), false)
  assert.equal(fails('1,030 字以内', '啊'.repeat(1000)), false)
  assert.equal(fails('1,030 字以内', '啊'.repeat(1031)), true)
  assert.equal(fails('Keep it under 3 characters.', 'abc'), true)
})

test('use current instructions, without accidentally treating every note as a reset', () => {
  assert.equal(fails('一段纯文字，不超过5字。', '123456', ['改为10字以内。']), false)
  assert.equal(fails('一段纯文字，不超过5字。', '12\n3456', ['改为10字以内。']), true)
  assert.equal(fails('单段，最多5字。', '12\n3456', ['取消字数限制', '改为两段']), false)
  assert.equal(fails('最多10字', '123456', ['改成最多5字', '继续']), true)
  assert.equal(fails('不要标题', '标题：测试', ['允许标题']), false)
  assert.equal(fails('最多3字', '123456', ['字数放宽到 6 字']), false)
  assert.equal(fails('不要标题或说明，单段', '标题：测试', ['不再限制格式']), false)
  assert.ok(fails('No more than 5 characters and no title.', '123456'))
  assert.ok(fails('不要标题且少于5字', '12345'))
})

test('skip examples, source quotes, approximate goals, component limits and unrelated numbers', () => {
  for (const request of [
    '报名150人，90席，写建议', '约20字', '50字左右', '至少30字', '文章显示最多150字，分析原因',
    '标题不超过5字，正文详细展开。', '请写报告，摘要限5字，另附统计表', '每段不超过20字', '每人写一段',
    'Use at most 5 words per heading.', 'Each paragraph must be under 5 words.',
    '不少于50字', '不得少于50字', 'No less than 50 words.', '只写一段代码', '20字以内，不含标点',
    '每条回复最多50字，共写三条', '语料：不超过10字', '少于10个字节', '如果不超过100字就不要改',
    '150字以内可以吗？', '单段代码最多100个字符，写完整脚本。', '请阅读下列文本：\n“限50字”',
    '请解释“不超过20字，只要一段”是什么意思？', '请分析以下示例：\n> 单段纯文字，10字以内',
    '请解释以下代码：\n```txt\n最多10字\n```', '缩短标题就好。', '代码在 100 字节以内'
  ]) {
    assert.deepEqual(formatCheck(request, [], drafts[1]), { issues: [], summary: '' }, request)
  }
})

test('headings, plain text and process notes have separate checks', () => {
  assert.ok(fails('最终只交一段纯文字', 'abc\r\n\r\ndef'))
  assert.ok(fails('Single paragraph only.', 'one\ntwo'))
  assert.ok(fails('不要标题', '# 计划\n正文'))
  assert.ok(fails('无标题', '标题：活动调整'))
  assert.ok(fails('只交纯文本', '**计划**'))
  assert.ok(fails('Plain text only.', '```text\nhello\n```'))
  assert.ok(fails('不要过程说明', '正文。核对说明：本稿含标点共计20字。'))
  assert.ok(fails('No title or explanation.', 'Title: Decision'))
  assert.ok(fails('No title or explanation.', 'OK. Explanation: reviewed.'))
  assert.equal(fails(goal, '建议核对说明材料，联系场地方。'), false)
  assert.equal(fails('只需纯文字，标题可选', '标题：增长 1 > 0，原价 * 2。'), false)
})

test('preserve titles and explanations if the prohibition concerns another rule', () => {
  assert.equal(fails('No more than 20 words with a title', 'Title: Update'), false)
  assert.equal(fails('标题不要超过10字，正文详细说明', '标题：更新'), false)
  assert.equal(fails('不要用 Markdown 输出标题', '标题：更新'), false)
  assert.ok(fails('禁止附上核对说明', '稿。**核对说明**：无误'))
  assert.ok(fails('无解释', 'Yes. Explanation: details'))
  assert.equal(fails('不含空格，最多 3 字', 'A B C'), false)
})

test('local limits and negated formatting requests are not whole-document constraints', () => {
  for (const task of ['不要单段', '先用一段话介绍背景，再写三段正文', '两段文字，每一段不超过1个字。']) {
    assert.equal(fails(task, '甲\n乙'), false, task)
  }
  for (const task of ['不要超过10个字', '字数限制为10字']) assert.ok(fails(task, '1'.repeat(11)), task)
  for (const task of ['不要加上标题', '不允许标题']) assert.ok(fails(task, '# 标题'), task)
})
