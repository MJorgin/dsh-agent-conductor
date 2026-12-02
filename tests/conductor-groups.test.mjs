import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createGroupStore,
  MAX_GROUPS,
  MAX_MEMBERS,
  MAX_MESSAGES,
} from '../conductor-groups.js'

function fixedClock(start = 1_000) {
  let t = start
  return () => (t += 10)
}

function member(name, extra = {}) {
  return { name, kind: 'cli', role: `${name} 的分工`, ...extra }
}

test('creates a group with a lead session and a bounded roster', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({
    title: '联调测试',
    leadSessionId: 'sess-1',
    members: [member('Codex'), member('Claude'), member('Codex')],
  })
  assert.equal(group.id, 'g-001')
  assert.equal(group.title, '联调测试')
  assert.equal(group.leadSessionId, 'sess-1')
  assert.equal(group.members.length, 2, 'duplicate names collapse')
  assert.equal(group.members[0].id, 'm-001')
  assert.equal(group.members[0].status, 'idle')
  assert.deepEqual(group.messages, [])
  assert.deepEqual(group.tasks, [])
})

test('refuses more than the member cap', () => {
  const store = createGroupStore({ now: fixedClock() })
  const roster = Array.from({ length: MAX_MEMBERS + 1 }, (_, i) => member(`m${i}`))
  assert.throws(() => store.createGroup({ title: 'too big', members: roster }), /最多 8 位成员/)
})

test('refuses more than the group cap', () => {
  const store = createGroupStore({ now: fixedClock() })
  for (let i = 0; i < MAX_GROUPS; i += 1) store.createGroup({ title: `g${i}` })
  assert.throws(() => store.createGroup({ title: 'one more' }), /最多 20 个群/)
})

test('appends messages with valid authors and trims to the cap', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({ title: 'chat', members: [member('Codex')] })
  const first = store.appendMessage(group.id, { author: 'user', text: '各位报个到' })
  assert.equal(first.id, 'msg-001')
  store.appendMessage(group.id, { author: 'lead', kind: 'dispatch', text: '派活' })
  store.appendMessage(group.id, { author: 'member:m-001', kind: 'result', text: '完成', runId: 'crew-001' })
  assert.throws(() => store.appendMessage(group.id, { author: 'nobody', text: 'x' }), /作者无效/)
  assert.throws(() => store.appendMessage(group.id, { author: 'user', text: '   ' }), /不能为空/)

  for (let i = 0; i < MAX_MESSAGES + 5; i += 1) {
    store.appendMessage(group.id, { author: 'system', kind: 'system', text: `n${i}` })
  }
  const view = store.getGroup(group.id)
  assert.equal(view.group.messages.length, MAX_MESSAGES)
  assert.equal(view.group.messages.at(-1).text, `n${MAX_MESSAGES + 4}`)
})

test('tracks member status and drops unknown values', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({ title: 'chat', members: [member('Codex')] })
  store.setMemberStatus(group.id, 'm-001', 'running')
  assert.equal(store.getGroup(group.id).group.members[0].status, 'running')
  store.setMemberStatus(group.id, 'm-001', 'sleeping')
  assert.equal(store.getGroup(group.id).group.members[0].status, 'running')
})

test('walks the task lifecycle and refuses illegal jumps', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({ title: 'chat', members: [member('Codex')] })
  const task = store.createTask(group.id, { title: '查成因', assignee: 'm-001' })
  assert.equal(task.status, 'queued')

  store.updateTask(group.id, task.id, { status: 'running', runId: 'crew-001' })
  store.updateTask(group.id, task.id, {
    status: 'review',
    receipt: { summary: 'token 刷新', evidence: 'src/auth.ts:42', risk: '低' },
  })
  const reviewed = store.getGroup(group.id).group.tasks[0]
  assert.equal(reviewed.status, 'review')
  assert.equal(reviewed.receipt.evidence, 'src/auth.ts:42')

  store.updateTask(group.id, task.id, { status: 'running' }) // 打回
  assert.throws(() => store.updateTask(group.id, task.id, { status: 'done' }), /不能从 running/)
  store.updateTask(group.id, task.id, { status: 'review' })
  store.updateTask(group.id, task.id, { status: 'done' })
  assert.throws(() => store.updateTask(group.id, task.id, { status: 'running' }), /不能从 done/)
})

test('round-trips through export and restore', () => {
  const store = createGroupStore({ now: fixedClock() })
  const a = store.createGroup({ title: 'A', leadSessionId: 's1', members: [member('Codex')] })
  store.appendMessage(a.id, { author: 'user', text: 'hello' })
  const b = store.createGroup({ title: 'B', members: [member('Claude'), member('Gemini')] })
  store.createTask(b.id, { title: '任务' })

  const state = store.exportState()
  const restored = createGroupStore({ now: fixedClock(), state })
  const list = restored.listGroups()
  assert.equal(list.length, 2)
  assert.equal(list[0].title, 'B', 'most recently updated first')
  const view = restored.getGroup(a.id)
  assert.equal(view.group.messages[0].text, 'hello')
  assert.equal(restored.getGroup(b.id).group.tasks.length, 1)
})

test('restore drops malformed records instead of failing', () => {
  const store = createGroupStore({
    now: fixedClock(),
    state: {
      version: 1,
      groups: [
        { id: 'nope', title: 'bad id' },
        {
          id: 'g-001',
          title: 'ok',
          createdAt: 1,
          updatedAt: 2,
          members: [{ name: '' }, { name: 'Codex' }],
          messages: [
            { id: 'msg-001', author: 'user', kind: 'text', text: 'kept', at: 3 },
            { id: 'msg-002', author: 'ghost', text: 'dropped' },
            { id: 'bad', author: 'user', text: 'dropped' },
          ],
          tasks: [
            { id: 't-001', title: 'kept', status: 'running' },
            { id: 't-002', title: 'dropped', status: 'nope' },
          ],
        },
      ],
    },
  })
  const group = store.getGroup('g-001').group
  assert.equal(group.members.length, 1)
  assert.equal(group.messages.length, 1)
  assert.equal(group.tasks.length, 1)
  assert.equal(group.messages[0].text, 'kept')
})

test('getGroup since returns only newer messages', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({ title: 'chat' })
  store.appendMessage(group.id, { author: 'user', text: 'one' })
  store.appendMessage(group.id, { author: 'lead', text: 'two' })
  store.appendMessage(group.id, { author: 'user', text: 'three' })
  const page = store.getGroup(group.id, { since: 1 })
  assert.deepEqual(page.group.messages.map((m) => m.text), ['two', 'three'])
})

test('summary counts running members and open tasks', () => {
  const store = createGroupStore({ now: fixedClock() })
  const group = store.createGroup({ title: 'chat', members: [member('Codex'), member('Claude')] })
  store.setMemberStatus(group.id, 'm-001', 'running')
  store.setMemberStatus(group.id, 'm-002', 'waiting')
  store.createTask(group.id, { title: 'one' })
  store.createTask(group.id, { title: 'two' })
  const summary = store.listGroups()[0]
  assert.equal(summary.memberCount, 2)
  assert.equal(summary.running, 1)
  assert.equal(summary.waiting, 1)
  assert.equal(summary.taskCount, 2)
})

test('mutations fire the persistence hook', () => {
  let saves = 0
  const store = createGroupStore({ now: fixedClock(), onChange: () => { saves += 1 } })
  const group = store.createGroup({ title: 'chat', members: [member('Codex')] })
  store.appendMessage(group.id, { author: 'user', text: 'hi' })
  store.updateMember(group.id, 'm-001', { role: '查成因' })
  assert.equal(saves, 3)
  assert.equal(store.exportState().version, 1)
})
