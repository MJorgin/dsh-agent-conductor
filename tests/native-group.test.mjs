import assert from 'node:assert/strict'
import test from 'node:test'
import { recipients, displayName } from '../conductor-native.js'
const bot = { id: 'a', nickname: '小审', modelName: 'DeepSeek V4 Pro' }
const second = { ...bot, id: 'b' }
test('stable selection disambiguates identical profiles and bare names require selection', () => {
  assert.equal(displayName(bot), '小审-DeepSeek V4 Pro')
  assert.deepEqual(recipients('你好', [bot, second], 'b'), ['b'])
  assert.deepEqual(recipients('@小审-DeepSeek V4 Pro〔a〕 看图', [bot, second], 'b'), ['a'])
  assert.throws(() => recipients('@小审 看图', [bot, second], 'b'), /同名/)
  assert.deepEqual(recipients('检查 `@小审`', [bot, second], 'b'), ['b'])
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

test('group deliveries retain attachments, isolate rules and recover named replies after a reload', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const received = []
  const agents = new Map()
  let native
  const controller = () => ({
    async create({ sessionId }) {
      agents.set(sessionId, { session: { header: { cwd: dir }, snapshotEvents: () => [] }, model: { select() {} }, inject() {}, followup(message) {
        received.push({ sessionId, message })
        native.event(sessionId, { type: 'user/message', data: message })
        native.event(sessionId, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'done' }] } } })
        native.event(sessionId, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
      } })
      return { sessionId }
    },
    async rename() {}, async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const opts = { file: join(dir, 'groups.json'), controller, catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Vision' }] }) }
  native = createNativeGroups(opts)
  const { bot } = await native.command('bot', { model: 'm', provider: 'p', nickname: '审' })
  const make = async workspaceId => (await native.command('create', { title: '群', workspaceId, leadId: bot.id })).room
  const a = await make('x'), b = await make('y')
  const input = { id: 'message', role: 'user', source: { kind: 'user', rpcId: 'request' }, content: [{ type: 'image', attachment: { attachmentId: 'image-ref' } }, { type: 'text', text: '/skill' }] }
  async function send(room) {
    const chunks = []
    for await (const c of native.stream({ sessionId: room.id, messages: [input] }, () => { throw Error('default model called') })) chunks.push(c)
    return chunks.find(c => c.type === 'text-delta').text
  }
  assert.match(await send(a), /审-Vision\n\ndone/)
  const worker = received[0].sessionId
  const proposal = native.suggest(worker, '检查日期')
  await assert.rejects(native.command('decide', { roomId: b.id, suggestionId: proposal.id, accept: true }))
  await native.command('decide', { roomId: a.id, suggestionId: proposal.id, accept: true })
  native = createNativeGroups(opts)
  await send(a)
  assert.equal(received.length, 1)
  await send(b)
  assert.notEqual(worker, received[1].sessionId)
  assert.ok(received[1].message.content.some(x => x.attachment?.attachmentId === 'image-ref'))
})

test('known stable token survives a rename, and a removed target never falls through to the lead', () => {
  assert.deepEqual(recipients('请 @旧名-DeepSeek V4 Pro〔a〕 审核', [bot, second], 'b'), ['a'])
  assert.throws(() => recipients('请 @旧名〔gone〕 审核', [bot, second], 'b'), /已变更/)
})

test('failed provider preparation settles before the user event and only the failed Bot retries', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-retry-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const agents = new Map()
  const requests = []
  let rejected = false
  const controller = () => ({
    async create({ sessionId }) {
      const events = []
      const agent = {
        session: { header: { cwd: dir }, snapshotEvents: () => events },
        model: { select() {} }, inject() {},
        followup(message) {
          requests.push(sessionId)
          const emit = (type, data) => {
            const event = { type, data }
            events.push(event)
            native.event(sessionId, event)
          }
          emit('agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [message] })
          emit('agent/inbox/spliced', { target: 'next-turn', start: 0, removedCount: 1, inserted: [] })
          if (!rejected) {
            rejected = true
            emit('turn/end', { reason: { kind: 'error' } })
          } else {
            emit('user/message', message)
            emit('assistant/message', { message: { content: [{ type: 'text', text: '收到' }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          }
        },
      }
      agents.set(sessionId, agent)
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const native = createNativeGroups({ file: join(dir, 'groups.json'), controller,
    catalog: async () => ({ models: [{ id: 'review', provider: 'p', name: 'Review' }] }) })
  const a = (await native.command('bot', { model: 'review', provider: 'p', nickname: '甲' })).bot
  const b = (await native.command('bot', { model: 'review', provider: 'p', nickname: '乙' })).bot
  const { room } = await native.command('create', { title: '群', workspaceId: 'w', leadId: a.id })
  await native.command('member', { roomId: room.id, id: b.id })
  const user = (id, text, principal) => ({ role: 'user', id, source: { kind: 'user', rpcId: id, principal }, content: [{ type: 'text', text }] })
  async function send(...messages) {
    let result = ''
    for await (const chunk of native.stream({ sessionId: room.id, messages }, () => { throw Error('outer model called') })) {
      if (chunk.type === 'text-delta') result += chunk.text
    }
    return result
  }
  assert.match(await send(user('guest', 'hello', { kind: 'viewer' })), /仅对工作区所有者开放/)
  assert.equal(requests.length, 0)
  const original = user('post-1', '@所有人 你好')
  assert.match(await send(original), /投递失败/)
  assert.equal(requests.length, 2)
  await native.command('lead', { roomId: room.id, id: b.id })
  assert.doesNotMatch(await send(original, user('post-2', '重试失败投递 post-1')), /投递失败/)
  assert.deepEqual(requests, [requests[0], requests[1], requests[0]])
  const alreadyQueued = user('post-3', '一条在更换主管前发出的消息')
  native.event(room.id, { type: 'agent/inbox/spliced', data: { inserted: [alreadyQueued] } })
  await native.command('lead', { roomId: room.id, id: a.id })
  assert.match(await send(alreadyQueued), /乙-Review/)
  assert.match(await send(user('post-4', '一条新消息')), /甲-Review/)
})

test('an explicit DSH chat reference with a matching label does not wake a Bot', () => {
  assert.deepEqual(recipients('@小审 和 @乙', [bot, { ...second, nickname: '乙' }], 'b', ['小审']), ['b'])
  assert.deepEqual(recipients('请读 @所有人', [bot, second], 'b', ['所有人']), ['b'])
})
