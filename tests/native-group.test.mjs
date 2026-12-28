import assert from 'node:assert/strict'
import test from 'node:test'
import { recipients, displayName } from '../conductor-native.js'
import { draftRecipients } from '../conductor-recipients.js'
const bot = { id: 'a', nickname: '小审', modelName: 'DeepSeek V4 Pro' }
const second = { ...bot, id: 'b' }
test('stable selection disambiguates identical profiles and bare names require selection', () => {
  assert.equal(displayName(bot), '小审-DeepSeek V4 Pro')
  assert.deepEqual(recipients('你好', [bot, second], 'b'), ['b'])
  assert.deepEqual(recipients('@小审-DeepSeek V4 Pro〔a〕 看图', [bot, second], 'b'), ['a'])
  assert.throws(() => recipients('@小审 看图', [bot, second], 'b'), /同名/)
  assert.deepEqual(recipients('检查 `@小审`', [bot, second], 'b'), ['b'])
})

test('group draft preview follows dispatch order and ignores native conversation references', () => {
  const members = [
    { id: 'lead', nickname: '小A', modelName: 'Model A' },
    { id: 'editor', nickname: 'Pro 鱼', modelName: 'Model B' },
    { id: 'cli', nickname: '验收鱼', modelName: 'OpenCode' },
  ]
  const preview = draft => draftRecipients(draft, members, 'lead')
  assert.deepEqual(preview('帮我看下'), ['lead'])
  assert.deepEqual(preview('@Pro 鱼-Model B〔editor〕 @验收鱼 @Pro 鱼'), ['editor', 'cli'])
  assert.deepEqual(preview('@所有人 @验收鱼'), ['lead', 'editor', 'cli'])
  assert.deepEqual(preview('@everyone @验收鱼'), preview('@所有人 @验收鱼'))
  assert.deepEqual(preview('这里是 `@全体`，文件 @验收鱼/readme.md'), ['lead'])
  assert.deepEqual(preview('参考 @[Pro 鱼](dsh-session:c2Vzc2lvbi1zb3VyY2U)'), ['lead'])
  assert.deepEqual(preview('参考 @[Pro 鱼](dsh-session:c2Vzc2lvbi1zb3VyY2U) 然后 @Pro 鱼'), ['editor'])
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

test('review comments are anchored within a group and stale replacements cannot overwrite the manuscript', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const agents = new Map()
  let native, paragraph
  const controller = () => ({
    async create({ sessionId, cwd }) {
      agents.set(sessionId, {
        session: { header: { cwd }, snapshotEvents: () => [] }, model: { select() {} }, inject() {},
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          emit('user/message', message)
          const read = JSON.parse(native.reviewTool(sessionId, { paragraphId: paragraph.id }))
          assert.equal(read.text, '原文甲')
          native.reviewTool(sessionId, { paragraphId: paragraph.id, revision: read.revision,
            text: 'Bot 建议确认数据', replacement: 'Bot 改文' }, true)
          emit('assistant/message', { message: { content: [{ type: 'text', text: '已批注' }] } })
          emit('turn/end', { reason: { kind: 'completed' } })
        },
      })
      return { sessionId }
    },
    async rename() {}, async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const options = { file: join(dir, 'review.json'), controller,
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }) }
  native = createNativeGroups(options)
  const lead = (await native.command('bot', { provider: 'p', model: 'm', nickname: '主管' })).bot
  const makeRoom = async title => (await native.command('create', { title, leadId: lead.id })).room
  const room = await makeRoom('审校甲')
  const other = await makeRoom('审校乙')
  const command = (action, data = {}) => native.command(action, { roomId: room.id, ...data })
  await command('review-create', { title: '周报', text: '原文甲\n\n原文乙' })
  const readDraft = async () => (await command('review-view')).room.reviews[0]
  paragraph = (await readDraft()).paragraphs[0]
  await command('review-note', { paragraphId: paragraph.id, revision: 0, text: '手动修正', replacement: '修订甲' })
  const messages = [{ id: 'review-1', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '请审校' }] }]
  for await (const _ of native.stream({ sessionId: room.id, messages, signal: AbortSignal.timeout(2000) }, () => {})) { /* drain the relay */ }
  const [manual, botNote] = (await readDraft()).paragraphs[0].notes
  assert.equal(botNote.botId, lead.id)
  await command('review-reply', { paragraphId: paragraph.id, noteId: manual.id, text: '数字我核对过了' })
  await command('review-accept', { paragraphId: paragraph.id, noteId: manual.id })
  await assert.rejects(command('review-accept', { paragraphId: paragraph.id, noteId: botNote.id }), /段落已更新/)
  await assert.rejects(native.command('review-note', { roomId: other.id, paragraphId: paragraph.id, revision: 1, text: '越界' }), /这个群/)
  const { sessionId } = await native.command('direct', { id: lead.id })
  await assert.rejects(native.command('review-view', { roomId: sessionId }), /群不存在/)
  assert.throws(() => native.reviewTool(sessionId, { paragraphId: paragraph.id }), /仅供群成员/)
  native = createNativeGroups(options)
  const [updated, untouched] = (await readDraft()).paragraphs
  assert.equal(updated.text, '修订甲')
  assert.equal(updated.notes[0].replies[0].text, '数字我核对过了')
  assert.equal(untouched.text, '原文乙')
})

test('CLI Bot mentions and supervisor work use only the active conversation', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-cli-room-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const agents = new Map()
  const runs = []
  let native, cliBot
  let fail = false
  const controller = () => ({
    async create({ sessionId, cwd }) {
      agents.set(sessionId, {
        session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} }, inject() {},
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          emit('user/message', message)
          void (async () => {
            const [result] = JSON.parse(await native.delegate(sessionId, [{ memberId: cliBot.id, goal: '复核数据' }]))
            emit('assistant/message', { message: { content: [{ type: 'text', text: '主管汇总：' + result.status + ' ' + result.reply }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          })().catch(error => emit('turn/end', { reason: { kind: 'error', error } }))
        },
      })
      return { sessionId }
    },
    async rename() {}, async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const config = {
    file: join(dir, 'groups.json'), controller,
    workspaceRegistry: () => ({ get: () => ({ defaultEnvironmentId: 'env' }),
      environments: { mainDirectory: () => root } }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }], current: { model: 'm', provider: 'p' } }),
    cli: {
      agents: [{ id: 'omp', name: 'Oh My Pi', bin: 'omp' }],
      timeouts: [30, 60, 120],
      async check(connection) { return { status: connection.executable ? 'available' : 'missing' } },
      async run(input) {
        runs.push(input)
        if (fail) throw Object.assign(Error('CLI 超时'), { summary: 'CLI 超时', partialOutput: '超时前已有结果' })
        return 'CLI 结果 ' + runs.length
      },
    },
  }
  native = createNativeGroups(config)
  await assert.rejects(native.command('cli-save', { agentId: 'omp', executable: 'relative/omp' }), /绝对路径/)
  const { connection } = await native.command('cli-save', { agentId: 'omp', name: '审稿连接', executable: '/cli/omp', timeoutMinutes: 60 })
  assert.equal((await native.command('cli-check', { id: connection.id })).availability.status, 'available')
  const lead = (await native.command('bot', { provider: 'p', model: 'm', nickname: '主管' })).bot
  cliBot = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '核查鱼', preference: '先写结论' })).bot
  assert.equal(displayName(cliBot), '核查鱼-Oh My Pi')
  await assert.rejects(native.command('create', { title: '不允许', leadId: cliBot.id }), /模型 Bot/)
  const makeRoom = async title => (await native.command('create', { title, leadId: lead.id, memberIds: [cliBot.id] })).room
  let root = dir
  const room = await makeRoom('甲群')
  await native.command('project', { roomId: room.id, workspaceId: 'w' })
  const other = await makeRoom('乙群')
  await assert.rejects(native.command('lead', { roomId: room.id, id: cliBot.id }), /模型 Bot/)
  await native.command('rules', { roomId: room.id, rules: '甲群专用规则' })
  const { sessionId } = await native.command('direct', { id: cliBot.id })
  native = createNativeGroups(config)
  assert.equal((await native.command('list')).connections[0].id, connection.id)
  const send = async (id, key, text) => {
    const messages = [{ id: key, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }]
    let result = ''
    for await (const chunk of native.stream({ sessionId: id, messages, signal: AbortSignal.timeout(2000) }, () => { throw Error('unexpected model stream') })) {
      if (chunk.type === 'text-delta') result += chunk.text + '\n'
    }
    return result
  }
  assert.match(await send(room.id, 'a', '@核查鱼 甲群机密任务'), /核查鱼-Oh My Pi.*\n\nCLI 结果 1/)
  assert.match(await send(sessionId, 'd', '私聊机密任务'), /CLI 结果 2/)
  assert.match(await send(other.id, 'b', '@核查鱼 乙群任务'), /CLI 结果 3/)
  const summary = await send(room.id, 's', '请主管安排核查')
  assert.match(summary, /分工.*核查鱼/)
  assert.match(summary, /主管汇总：done CLI 结果 4/)
  assert.match(runs[3].task, /复核数据/)
  assert.match(runs[3].task, /甲群机密任务|CLI 结果 1/)
  assert.equal(runs[3].connection.timeoutMinutes, 60)
  assert.match(runs[0].task, /甲群专用规则/)
  assert.equal(runs[0].cwd, dir)
  assert.equal(runs[3].cwd, dir)
  assert.notEqual(runs[0].cwd, runs[1].cwd)
  assert.notEqual(runs[0].cwd, runs[2].cwd)
  for (const run of [runs[1], runs[2]]) {
    assert.match(run.task, /先写结论/)
    assert.doesNotMatch(run.task, /甲群(专用规则|机密任务)|CLI 结果 1/)
  }
  assert.doesNotMatch(runs[3].task, /私聊机密任务|乙群任务/)
  root = mkdtempSync(join(dir, 'changed-'))
  assert.match(await send(room.id, 'stale', '@核查鱼 再核查'), /重新保存关联/)
  assert.equal(runs.length, 4)
  await native.command('project', { roomId: room.id, workspaceId: 'w' })
  assert.match(await send(room.id, 'relinked', '@核查鱼 再核查'), /CLI 结果 5/)
  assert.equal(runs[4].cwd, root)
  fail = true
  assert.match(await send(room.id, 'timeout', '再请主管安排核查'), /主管汇总：failed 超时前已有结果/)
  assert.match(await send(room.id, 'direct-timeout', '@核查鱼 再核查'), /投递失败：CLI 超时\n\n超时前已有结果/)
  assert.equal((await native.command('view', { roomId: room.id })).room.deliveries[0].partial, '超时前已有结果')
})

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
  const opts = { file: join(dir, 'groups.json'), controller, workspaceRegistry: () => ({ get: () => ({ path: dir }) }), catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Vision' }] }) }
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
  assert.match(await send(a), /审-Vision\*\*\n\ndone/)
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
  const native = createNativeGroups({ file: join(dir, 'groups.json'), controller, workspaceRegistry: () => ({ get: () => ({ path: dir }) }),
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

test('group creation stores the full chosen roster and invitations validate before writing', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-invites-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const creates = []
  const controller = () => ({
    async create(request) { creates.push(request); return { sessionId: request.sessionId } },
    async rename() {},
    async resolveAgent() { return { agent: { model: { select() {} } } } },
  })
  const native = createNativeGroups({ file: join(dir, 'groups.json'), controller, workspaceRegistry: () => ({ get: () => ({ path: dir }) }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }) })
  const make = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname })).bot
  const lead = await make('主管')
  const member = await make('审校')
  const extra = await make('核查')
  const input = { title: '稿件', workspaceId: 'work', leadId: lead.id }
  await assert.rejects(native.command('create', { ...input, memberIds: [member.id, 'unknown'] }), /不可用/)
  assert.equal(creates.length, 0)
  const { room } = await native.command('create', { ...input, memberIds: [member.id, lead.id, member.id] })
  assert.deepEqual(room.members.map(b => b.id), [lead.id, member.id])
  await assert.rejects(native.command('members', { roomId: room.id, ids: [extra.id, 'unknown'] }), /不可用/)
  assert.equal((await native.command('summary', { roomId: room.id })).room.members.length, 2)
  const added = await native.command('members', { roomId: room.id, ids: [extra.id, extra.id] })
  assert.deepEqual(added.room.members.map(b => b.id), [lead.id, member.id, extra.id])
})

test('avatar uploads are stored separately from Bot list payloads and can be reused or reset', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-avatar-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const native = createNativeGroups({ file: join(dir, 'groups.json'),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }) })
  const route = { model: 'm', provider: 'p' }
  await assert.rejects(native.command('bot', { ...route, avatarImage: 'data:image/png;base64,YQ==' }), /数据无效/)
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aN8AAAAASUVORK5CYII='
  const { bot: uploaded } = await native.command('bot', { ...route, avatarImage: 'data:image/png;base64,' + png })
  const { bot: copied } = await native.command('bot', { ...route, avatarFrom: uploaded.id })
  assert.equal(native.avatar(uploaded.id).mediaType, 'image/png')
  assert.deepEqual(native.avatar(uploaded.id).body, native.avatar(copied.id).body)
  assert.ok((await native.command('list')).bots.every(b => b.avatarUrl && !b.image))
  await native.command('bot', { ...route, id: copied.id, avatarImage: null })
  assert.equal(native.avatar(copied.id), null)
})

test('a supervisor sends two tasks in parallel and receives actual results before the final reply', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-delegate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessions = new Map()
  const created = []
  const assigned = []
  const gate = Promise.withResolvers()
  let native
  let assignments
  let failStructure = false
  const controller = () => ({
    async create(request) {
      const { sessionId, cwd } = request
      created.push(request)
      const agent = {
        session: { header: { cwd }, snapshotEvents: () => [] },
        model: { select() {} },
        inject(message) { this.instructions = message.content[0].text },
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          emit('user/message', message)
          void (async () => {
            let reply
            if (native.canDelegate(sessionId)) {
              const actual = JSON.parse(await native.delegate(sessionId, assignments))
              assert.deepEqual(JSON.parse(await native.delegate(sessionId, assignments)), actual)
              reply = actual.map(result => result.name + '：' + (result.reply || result.status)).join(' / ')
            } else {
              assigned.push(this.instructions)
              if (assigned.length === 2) gate.resolve()
              await gate.promise
              if (failStructure && this.instructions.includes('审查结构')) throw Error('结构模型连接中断')
              reply = this.instructions.includes('核对数据') ? '数字已核实' : '结构需调整'
            }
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
  native = createNativeGroups({ file: join(dir, 'groups.json'), controller,
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }) })
  const make = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname })).bot
  const [lead, a, b] = await Promise.all(['主管', '小A', 'Pro鱼'].map(make))
  const { room } = await native.command('create', { title: '审稿', leadId: lead.id, memberIds: [a.id, b.id] })
  assert.equal(room.workspaceId, '')
  assert.ok(created[0].cwd.includes('conductor-room-work'))
  assert.equal(created[0].workspaceId, undefined)
  await assert.rejects(native.delegate(room.id, []), /只有/)
  assignments = [{ memberId: a.id, goal: '核对数据' }, { memberId: b.id, goal: '审查结构' }]
  const chunks = []
  for await (const chunk of native.stream({ sessionId: room.id, signal: AbortSignal.timeout(2000), messages: [
    { id: 'question', role: 'user', content: [{ type: 'text', text: '帮我审这篇稿' }], source: { kind: 'user' } },
  ] }, () => { throw Error('default model called') })) {
    if (chunk.type === 'text-delta') chunks.push(chunk.text)
  }
  assert.match(chunks.at(-1), /数字已核实.*结构需调整/)
  assert.equal(assigned.length, 2)
  assert.equal(chunks.filter(text => text.includes('**分工')).length, 2)
  const { room: details } = await native.command('view', { roomId: room.id })
  assert.deepEqual(details.work.map(task => task.status), ['done', 'done'])
  assert.ok(details.work.every(task => Number.isFinite(task.startedAt) && task.endedAt >= task.startedAt))
  const navigation = await native.command('navigation')
  assert.equal(navigation.hiddenSessionIds.length, 4)

  failStructure = true
  const secondReply = []
  for await (const chunk of native.stream({ sessionId: room.id, signal: AbortSignal.timeout(2000), messages: [
    { id: 'follow-up', role: 'user', content: [{ type: 'text', text: '再审一篇稿' }], source: { kind: 'user' } },
  ] }, () => { throw Error('default model called') })) {
    if (chunk.type === 'text-delta') secondReply.push(chunk.text)
  }
  assert.match(secondReply.join('\n'), /未完成：结构模型连接中断/)
  assert.match(secondReply.at(-1), /数字已核实.*failed/)
})

test('direct chats reuse an isolated conversation and follow the Bot’s current model binding', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-direct-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const agents = new Map()
  const deliveries = []
  let native
  const controller = () => ({
    async create({ sessionId, cwd }) {
      const context = []
      let selection
      agents.set(sessionId, {
        session: { header: { cwd: cwd || dir }, snapshotEvents: () => [] },
        model: { select(value) { selection = value } },
        inject(message) { context.push(message.content[0].text) },
        followup(message) {
          deliveries.push({ sessionId, selection, context: context.at(-1), text: message.content[0].text })
          native.event(sessionId, { type: 'user/message', data: message })
          native.event(sessionId, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '收到' }] } } })
          native.event(sessionId, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
        },
      })
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: agents.get(id) } },
  })
  const config = { file: join(dir, 'groups.json'), controller,
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Pro' }, { id: 'next', provider: 'test', name: 'New model' }] }),
    workspaceRegistry: () => ({ get: () => ({ path: dir }) }) }
  native = createNativeGroups(config)
  const { bot } = await native.command('bot', { model: 'm', provider: 'p', nickname: '小审', preference: '先写结论' })
  const { room } = await native.command('create', { title: '审校群', workspaceId: 'p1', leadId: bot.id })
  await native.command('rules', { roomId: room.id, rules: '本项目保密稿件规则' })
  async function send(sessionId, id, text) {
    const message = { role: 'user', id, source: { kind: 'user', rpcId: id }, content: [{ type: 'text', text }] }
    for await (const chunk of native.stream({ sessionId, messages: [message] }, () => { throw Error('expected a relay') })) {
      if (chunk.type === 'text-delta') assert.match(chunk.text, /收到/)
    }
  }
  await send(room.id, 'group', '秘密稿件')
  const [{ sessionId }, concurrent] = await Promise.all([
    native.command('direct', { id: bot.id }),
    native.command('direct', { id: bot.id }),
  ])
  assert.equal(concurrent.sessionId, sessionId)
  assert.notEqual(sessionId, room.id)
  native = createNativeGroups(config)
  assert.equal((await native.command('direct', { id: bot.id })).sessionId, sessionId)
  agents.get(sessionId).model.select({ provider: 'test', model: 'next' })
  await send(sessionId, 'dm', '@所有人 是这条私聊里的字样')
  assert.notEqual(deliveries[0].sessionId, deliveries[1].sessionId)
  assert.match(deliveries[0].context, /本项目保密稿件规则/)
  assert.match(deliveries[1].context, /先写结论/)
  assert.doesNotMatch(deliveries[1].context, /秘密稿件|保密稿件规则|conductor_delegate/)
  assert.deepEqual(deliveries[1].selection, { provider: 'p', model: 'm' })
  await native.command('bot', { id: bot.id, provider: 'test', model: 'next', nickname: '小审', preference: '先写结论' })
  await send(sessionId, 'dm-after-edit', '用更新后的资料继续')
  assert.equal(deliveries[2].sessionId, deliveries[1].sessionId)
  assert.deepEqual(deliveries[2].selection, { provider: 'test', model: 'next' })
  assert.equal(native.canDelegate(deliveries[1].sessionId), false)
  assert.deepEqual(await native.command('roster', { roomId: sessionId }), { members: [] })
  assert.equal((await native.command('list')).rooms.length, 1)
  const nav = await native.command('navigation')
  assert.deepEqual(nav.directs.map(direct => direct.id), [sessionId])
  assert.ok(nav.hiddenSessionIds.includes(deliveries[1].sessionId))
})

test('model portraits and original numeric avatar selections survive a reload and can revert to automatic', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-portraits-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const route = { provider: 'gateway', model: 'deepseek-v4.1-flash' }
  const options = { file: join(dir, 'groups.json'),
    catalog: async () => ({ models: [{ id: route.model, provider: route.provider, name: 'Flash' }] }) }
  const native = createNativeGroups(options)
  for (const avatar of [0, 1, 8, 11, 'gemini', 'minimax', '../invalid']) {
    await native.command('bot', { ...route, avatar })
  }
  const reopened = createNativeGroups(options)
  const { bots } = await reopened.command('list')
  assert.deepEqual(bots.map(bot => bot.avatar), [0, 1, 8, 11, 'gemini', 'minimax', null])
  const { bot } = await reopened.command('bot', { ...route, id: bots[4].id, avatar: null })
  assert.equal(bot.avatar, null)
  assert.equal(bot.portrait, 'deepseek')
})
