import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { contextTail } from '../conductor-history.js'
import { createNativeGroups } from '../conductor-native.js'
import { recentWork } from '../conductor-review-loop.js'

test('a replayed group inbox does not rewrite the store, but new keys are persisted immediately', t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-inbox-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'groups.json')
  const bot = { id: 'lead', nickname: '主管', model: 'm', modelName: 'Model' }
  const room = {
    id: 'g', leadId: bot.id, members: [{ id: bot.id }], projectEpoch: 'current',
    rounds: [{ key: 'sent', projectEpoch: 'current', targets: [] }],
    expiredInputKeys: ['expired'], admissions: [{ key: 'queued', projectEpoch: 'old' }],
  }
  // A redundant atomic save would replace the formatting even if the JSON values were identical.
  const original = JSON.stringify({ rooms: [room], bots: [bot], projects: {}, directs: [], cliConnections: [] }, null, 2)
  writeFileSync(file, original)
  const native = createNativeGroups({ file })
  const send = (...inserted) => native.event(room.id, { type: 'agent/inbox/spliced', data: { inserted } })
  const message = (rpcId, kind = 'owner') => ({ source: { kind: 'user', rpcId, principal: { kind } } })
  send(message('expired'), message('queued'), message('sent'), message('unauthorized', 'guest'))
  assert.equal(readFileSync(file, 'utf8'), original)
  send(message('sent'), message('new'), message('new'), { id: 'also-new', source: { kind: 'user' } })
  const stored = JSON.parse(readFileSync(file, 'utf8')).rooms[0].admissions
  assert.deepEqual(stored.map(item => [item.key, item.projectEpoch]), [
    ['queued', 'old'], ['new', 'current'], ['also-new', 'current'],
  ])
  assert.equal(stored[1].members[0].name, '主管-Model')
  assert.equal(stored[2].leadId, bot.id)
})

test('context keeps the exact prompt suffix for new, returning and silent members', () => {
  const rounds = Array.from({ length: 37 }, (_, i) => ({
    text: '问题 ' + i,
    targets: [
      { id: 'me', name: '我', reply: '答' + i },
      { id: 'empty', name: '无', error: '没有回复' },
      { id: 'other', name: '乙', reply: i % 4 ? '🐋'.repeat(500) + '\n' + i : '' },
    ],
  }))
  for (const end of [0, 1, 13, 37]) {
    const earlier = rounds.slice(0, end)
    for (let cursor = -1; cursor < end; cursor++) {
      const selected = cursor < 0 ? earlier.slice(-12) : earlier.slice(cursor)
      const lines = []
      for (const [index, round] of selected.entries()) {
        if (cursor < 0 || index > 0) lines.push('用户：' + round.text)
        for (const target of round.targets) {
          if (target.reply && (cursor < 0 || target.id !== 'me')) lines.push(target.name + '：' + target.reply)
        }
      }
      assert.equal(contextTail(earlier, cursor, 'me'), lines.join('\n').slice(-12000))
    }
  }
})

test('context stops at the suffix boundary and counts the newline before the last reply', () => {
  const unreachable = { get targets() { assert.fail('read an older round outside the context budget') } }
  for (const size of [11997, 11998, 20000]) {
    const reply = '字'.repeat(size)
    const round = { text: '前文', targets: [{ id: 'other', name: '乙', reply }] }
    const expected = ('用户：前文\n乙：' + reply).slice(-12000)
    assert.equal(contextTail([unreachable, round]), expected)
    assert.equal(contextTail([unreachable, round], 0, 'me'), expected)
  }
})

test('recent work stops after the window and its outstanding parent chains are complete', () => {
  const unreachable = { get targets() { assert.fail('read a round older than the required parents') } }
  const tasks = Array.from({ length: 24 }, (_, i) => ({ id: 't' + i }))
  tasks[0].parentTaskId = 'second'
  tasks[23].parentTaskId = 't22'
  const first = { id: 'first' }
  const second = { id: 'second', parentTaskId: first.id }
  const rounds = [
    unreachable,
    { targets: [{ tasks: [first, { id: 'unrelated' }, second] }] },
    { targets: [{}] },
    ...[0, 6, 12, 18].map(i => ({ targets: [{ tasks: tasks.slice(i, i + 6) }] })),
  ]
  assert.deepEqual(recentWork(rounds), [first, second, ...tasks])
})
