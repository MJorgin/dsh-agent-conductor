import assert from 'node:assert/strict'
import test from 'node:test'

import { createGroupStore } from '../conductor-groups.js'
import { createGroupBridge, extractAssistantText } from '../conductor-bridge.js'

function setup() {
  const groups = createGroupStore({ now: () => 1_000 })
  const group = groups.createGroup({
    title: '联调测试',
    leadSessionId: 'lead-1',
    members: [{ name: 'Codex', kind: 'native', role: '查成因', sessionId: 'sess-1' }],
  })
  return { groups, group }
}

function assistant(text, seq = 1) {
  return { type: 'assistant/message', seq, data: { message: { content: [{ type: 'text', text }] } } }
}

test('extracts only text blocks', () => {
  assert.equal(extractAssistantText([{ type: 'text', text: 'a' }, { type: 'reasoning', text: 'x' }, { type: 'text', text: 'b' }]), 'ab')
  assert.equal(extractAssistantText([{ type: 'tool-call' }]), '')
  assert.equal(extractAssistantText(undefined), '')
})

test('a member reply lands in the group as that member', () => {
  const { groups, group } = setup()
  const bridge = createGroupBridge({ groups })
  const result = bridge.handle('sess-1', assistant('查完了：token 刷新'))
  assert.equal(result.action, 'message')
  const view = groups.getGroup(group.id).group
  assert.equal(view.messages.length, 1)
  assert.equal(view.messages[0].author, 'member:m-001')
  assert.equal(view.messages[0].kind, 'result')
  assert.equal(view.messages[0].text, '查完了：token 刷新')
})

test('the lead reply lands as the lead, as chat text', () => {
  const { groups, group } = setup()
  const bridge = createGroupBridge({ groups })
  bridge.handle('lead-1', assistant('两路都回来了'))
  const view = groups.getGroup(group.id).group
  assert.equal(view.messages[0].author, 'lead')
  assert.equal(view.messages[0].kind, 'text')
})

test('turn boundaries flip the member status', () => {
  const { groups, group } = setup()
  const bridge = createGroupBridge({ groups })
  bridge.handle('sess-1', { type: 'turn/start', seq: 1, data: { turn: 1 } })
  assert.equal(groups.getGroup(group.id).group.members[0].status, 'running')
  bridge.handle('sess-1', { type: 'turn/end', seq: 2, data: { turn: 1, reason: { kind: 'completed' } } })
  assert.equal(groups.getGroup(group.id).group.members[0].status, 'idle')
})

test('ignores sessions outside the group and empty assistant messages', () => {
  const { groups, group } = setup()
  const bridge = createGroupBridge({ groups })
  assert.equal(bridge.handle('stranger', assistant('nope')), null)
  assert.equal(bridge.handle('sess-1', assistant('   ', 1)), null)
  assert.equal(bridge.handle('sess-1', { type: 'assistant/message', seq: 2, data: { message: { content: [{ type: 'reasoning', text: 'x' }] } } }), null)
  assert.equal(groups.getGroup(group.id).group.messages.length, 0)
})

test('replayed events do not duplicate a message', () => {
  const { groups, group } = setup()
  const bridge = createGroupBridge({ groups })
  bridge.handle('sess-1', assistant('once', 7))
  bridge.handle('sess-1', assistant('once', 7))
  bridge.handle('sess-1', assistant('older', 6))
  assert.equal(groups.getGroup(group.id).group.messages.length, 1)
  bridge.forget('sess-1')
  bridge.handle('sess-1', assistant('once', 7))
  assert.equal(groups.getGroup(group.id).group.messages.length, 2)
})

test('a store failure is contained and reported', () => {
  let reported = null
  const groups = {
    groupOf: () => ({ groupId: 'g-001', memberId: 'm-001', lead: false }),
    appendMessage: () => { throw new Error('disk full') },
    setMemberStatus: () => {},
  }
  const bridge = createGroupBridge({ groups, onError: (error) => { reported = error } })
  assert.equal(bridge.handle('sess-1', assistant('x')), null)
  assert.match(reported.message, /disk full/)
})
