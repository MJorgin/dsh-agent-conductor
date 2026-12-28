import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

const user = (id, text) => ({
  id, role: 'user', source: { kind: 'user', rpcId: id }, content: [{ type: 'text', text }],
})

// Keep one DSH group session alive while its linked project and member sessions change.
async function fixture(t, { requestRework = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-project-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const paths = { a: mkdtempSync(join(dir, 'a-')), b: mkdtempSync(join(dir, 'b-')) }
  const agents = new Map()
  const calls = [], prompts = []
  const timeouts = new Set()
  let native, worker
  const controller = {
    async create({ sessionId, cwd }) {
      const events = []
      agents.set(sessionId, {
        session: { header: { cwd }, snapshotEvents: () => events },
        model: { select() {} },
        inject(message) { this.instructions = message.content[0].text },
        followup(message) {
          const emit = (type, data) => native.event(sessionId, { type, data })
          calls.push({ kind: 'model', cwd, sessionId, task: this.instructions })
          emit('user/message', message)
          void (async () => {
            const [task] = JSON.parse(await native.delegate(sessionId, [{ memberId: worker.id, goal: '核对' }]))
            if (requestRework) await native.reviewAssignment(sessionId, {
              taskId: task.id, verdict: 'reject', reviewNote: '缺少依据', fixInstructions: '补写依据',
            })
            const text = '汇总 ' + task.reply
            emit('assistant/message', { message: { content: [{ type: 'text', text }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          })().catch(error => emit('turn/end', { reason: { kind: 'error', error } }))
        },
      })
      return { sessionId }
    },
    async rename() {},
    async resolveAgent(id) { return { agent: agents.get(id) } },
    async prompt(input) { prompts.push(input) },
  }
  const options = {
    file: join(dir, 'groups.json'), controller: () => controller,
    workspaceRegistry: () => ({ get: id => ({ defaultEnvironmentId: id }), environments: { mainDirectory: id => paths[id] } }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
    cli: {
      agents: [{ id: 'codex', name: 'Codex' }], timeouts: [30],
      async run({ cwd, task }) {
        calls.push({ kind: 'cli', cwd, task })
        const lastLine = task.split('\n').at(-1)
        if (lastLine.endsWith('超时') && !timeouts.has(lastLine)) {
          timeouts.add(lastLine)
          throw Object.assign(Error('CLI 超时'), { partialOutput: '保留部分输出' })
        }
        return '结果-' + calls.length
      },
    },
  }
  function reload() { native = createNativeGroups(options) }
  reload()
  const { connection } = await native.command('cli-save', { agentId: 'codex', executable: '/cli/codex' })
  worker = (await native.command('bot', { kind: 'cli', connectionId: connection.id, nickname: '核查' })).bot
  const lead = (await native.command('bot', { model: 'm', provider: 'p', nickname: '主管' })).bot
  const { room } = await native.command('create', {
    title: '测试群', leadId: lead.id, memberIds: [worker.id], workspaceId: 'a', reviewMode: 'auto', allowCliRework: true,
  })
  const command = (action, data) => native.command(action, { roomId: room.id, ...data })
  const view = async () => (await command('view')).room
  const link = async workspaceId => (await command('project', { workspaceId, expectedEpoch: (await view()).projectEpoch || '' })).room
  function enqueue(...inserted) {
    native.event(room.id, { type: 'agent/inbox/spliced', data: { inserted } })
  }
  async function stream(...messages) {
    let text = ''
    for await (const chunk of native.stream({ sessionId: room.id, messages, signal: AbortSignal.timeout(3000) },
      () => { throw Error('unexpected host model') })) {
      if (chunk.type === 'text-delta') text += chunk.text
    }
    return text
  }
  const send = (id, text) => {
    const message = user(id, text)
    enqueue(message)
    return stream(message)
  }
  return { calls, prompts, paths, controller, roomId: room.id, reload, command, view, link, stream, enqueue, send,
    suggest: (id, rule) => native.suggest(id, rule),
    file: options.file,
    saved: () => readFileSync(options.file, 'utf8') }
}

test('A → B → A isolates supervisor, CLI and delegation history, including across reloads', async t => {
  const f = await fixture(t)
  await f.command('rules', { rules: '甲规则' })
  assert.match(await f.send('a1', '@核查 甲私有'), /结果-1/)
  assert.match(await f.send('a2', '派工甲'), /汇总 结果-3/)
  assert.match(f.calls[1].task, /甲私有/)
  assert.match(f.calls[2].task, /甲私有/)
  const firstSession = f.calls[1].sessionId
  const b = await f.link('b')
  f.reload()
  assert.equal((await f.view()).projectEpoch, b.projectEpoch)
  assert.match(await f.send('b1', '派工乙'), /汇总 结果-5/)
  assert.notEqual(f.calls[3].sessionId, firstSession)
  assert.deepEqual(f.calls.slice(3).map(c => c.kind), ['model', 'cli'])
  for (const call of f.calls.slice(3)) {
    assert.equal(call.cwd, f.paths.b)
    assert.doesNotMatch(call.task, /甲私有|派工甲|甲规则|结果-[13]/)
  }
  assert.match(await f.send('b2', '@核查 乙私有'), /结果-6/)
  assert.match(f.calls[5].task, /派工乙/)
  const a = await f.link('a')
  assert.notEqual(a.projectEpoch, b.projectEpoch)
  assert.match(await f.send('a3', '@核查 新任务'), /结果-7/)
  assert.match(f.calls[6].task, /甲规则/)
  assert.doesNotMatch(f.calls[6].task, /甲私有|派工甲|乙私有|派工乙|结果-[1356]/)
  assert.match(f.saved(), /甲私有/)
})

test('saving an unchanged link preserves context and rework authorization, changing the directory or unlinking does not', async t => {
  const f = await fixture(t)
  const original = await f.view()
  await f.send('a1', '@核查 变更前')
  const same = await f.link('a')
  assert.equal(same.projectEpoch, original.projectEpoch)
  assert.equal(same.allowCliRework, true)
  assert.match(await f.send('a2', '@核查 核对'), /结果-2/)
  assert.match(f.calls[1].task, /变更前/)
  f.paths.a = f.paths.b
  const moved = await f.link('a')
  assert.equal(moved.allowCliRework, false)
  assert.notEqual(moved.projectEpoch, same.projectEpoch)
  assert.match(await f.send('a3', '@核查 变更后'), /结果-3/)
  assert.equal(f.calls[2].cwd, f.paths.b)
  assert.doesNotMatch(f.calls[2].task, /变更前|结果-1/)
  await f.command('max-attempts', { reviewMode: 'auto', allowCliRework: true })
  const unlinked = await f.link('')
  assert.notEqual(unlinked.projectEpoch, moved.projectEpoch)
  assert.equal(unlinked.allowCliRework, false)
  assert.match(await f.send('a4', '@核查 独立群'), /结果-4/)
  assert.notEqual(f.calls[3].cwd, f.paths.b)
  assert.doesNotMatch(f.calls[3].task, /变更后|结果-3/)
})

test('an old queued message cannot start a new task after re-linking, even after a restart', async t => {
  const f = await fixture(t)
  const queued = user('queued', '@核查 排队中的旧请求')
  f.enqueue(queued)
  await f.link('b')
  f.reload()
  await f.stream(queued)
  assert.equal(f.calls.length, 0)
  assert.match(await f.send('current', '@核查 当前请求'), /结果-1/)
  assert.doesNotMatch(f.calls[0].task, /排队中的旧请求/)
})

for (const when of ['before', 'after']) {
  test('a queued request displaced by 500 admissions ' + when + ' switching cannot replay', async t => {
    const f = await fixture(t)
    const queued = user('queued', '@核查 甲排队请求')
    f.enqueue(queued)
    if (when === 'after') await f.link('b')
    const batch = Array.from({ length: 500 }, (_, i) => user('new-' + i, '@核查 批量请求'))
    f.enqueue(...batch)
    if (when === 'before') await f.link('b')
    f.reload()
    await f.stream(queued)
    assert.equal(f.calls.length, 0)
    // An inbox replay must not turn the displaced request into a new one.
    f.enqueue(queued)
    await f.stream(queued)
    if (when === 'before') await f.stream(batch.at(-1))
    assert.equal(f.calls.length, 0)
    assert.match(await f.send('fresh', '@核查 乙新请求'), /结果-1/)
    assert.doesNotMatch(f.calls[0].task, /甲排队请求/)
  })

  test('a round evicted ' + when + ' switching stays blocked, including DSH retry', async t => {
    const f = await fixture(t)
    const old = user('old', '@核查 甲历史请求')
    f.enqueue(old)
    assert.match(await f.stream(old), /结果-1/)
    // Seed a full history in one write. Let a real delivery trigger pruning.
    const data = JSON.parse(f.saved())
    const { rounds } = data.rooms[0]
    for (let i = 1; i < 500; i++) rounds.push({ ...rounds[0], key: 'old-' + i })
    writeFileSync(f.file, JSON.stringify(data))
    f.reload()
    if (when === 'after') await f.link('b')
    assert.match(await f.send('new', '@核查 新请求'), /结果-2/)
    if (when === 'before') await f.link('b')
    f.reload()
    await f.stream(old, { id: 'again', role: 'user', source: { kind: 'retry' }, content: [] })
    await f.stream(old)
    assert.equal(f.calls.length, 2)
    if (when === 'after') assert.doesNotMatch(f.calls[1].task, /甲历史请求/)
  })
}

test('old retries cannot run via the command, DSH retry text or redelivery; current retries still work', async t => {
  const f = await fixture(t)
  const original = user('old', '@核查 旧任务超时')
  f.enqueue(original)
  assert.match(await f.stream(original), /保留部分输出/)
  const stale = (await f.view()).projectEpoch || ''
  const current = await f.link('b')
  f.reload()
  assert.equal((await f.view()).failed, false)
  await assert.rejects(f.command('retry', { expectedEpoch: current.projectEpoch }))
  await f.stream(original, user('retry-old', '重试失败投递 old'))
  await f.stream(original)
  assert.equal(f.calls.length, 1)
  assert.match(f.saved(), /保留部分输出/)
  const message = user('new', '@核查 新任务超时')
  f.enqueue(message)
  assert.match(await f.stream(message), /保留部分输出/)
  await assert.rejects(f.command('retry', { expectedEpoch: stale }))
  assert.equal(f.prompts.length, 0)
  await f.command('retry', { expectedEpoch: current.projectEpoch })
  assert.equal(f.prompts.length, 1)
  assert.equal(f.prompts[0].content[0].text, '重试失败投递 new')
  const retry = user('retry-new', f.prompts[0].content[0].text)
  f.enqueue(retry)
  await f.stream(message, retry)
  assert.equal(f.calls.length, 3)
  assert.equal((await f.view()).failed, false)
  assert.equal(f.calls[2].cwd, f.paths.b)
  assert.doesNotMatch(f.calls[2].task, /旧任务/)
})

test('a retry cannot outlive a project switch while DSH is fetching the original message', async t => {
  const f = await fixture(t)
  assert.match(await f.send('old', '@核查 甲任务超时'), /保留部分输出/)
  const resolve = f.controller.resolveAgent
  let switched = false
  f.controller.resolveAgent = async id => {
    if (id !== f.roomId) return resolve(id)
    await f.link('b')
    switched = true
    const events = [{ type: 'user/message', data: user('old', '@核查 甲任务超时') }]
    return { agent: { session: { snapshotEvents: () => events } } }
  }
  await f.send('retry', '重试失败投递 old')
  assert.equal(switched, true)
  assert.equal(f.calls.length, 1)
  assert.equal((await f.view()).failed, false)
})

test('archived suggestions, assignments and draft notes remain read-only after a switch', async t => {
  const f = await fixture(t)
  await f.command('review-create', { title: '甲稿', text: '甲原文' })
  const paragraph = (await f.command('review-view')).room.reviews[0].paragraphs[0]
  await f.command('review-note', { paragraphId: paragraph.id, revision: 0, text: '甲批注', replacement: '甲改文' })
  const [draft] = (await f.command('review-view')).room.reviews
  const noteId = draft.paragraphs[0].notes[0].id
  assert.match(await f.send('a', '核验甲稿'), /汇总/)
  const task = (await f.view()).work[0]
  assert.equal(task.reviewStatus, 'unreviewed')
  const suggestion = f.suggest(f.calls[0].sessionId, '先做校对')
  await f.link('b')
  f.reload()
  await assert.rejects(f.command('accept-assignment', { taskId: task.id }))
  await assert.rejects(f.command('decide', { suggestionId: suggestion.id, accept: true }))
  await assert.rejects(f.command('review-accept', { paragraphId: paragraph.id, noteId }))
  const room = await f.view()
  assert.deepEqual(room.work, [])
  assert.equal(room.archivedWork[0].id, task.id)
  assert.equal(room.archivedWork[0].reviewStatus, 'unreviewed')
  assert.deepEqual(room.suggestions, [])
  const review = (await f.command('review-view')).room
  assert.deepEqual(review.reviews, [])
  assert.deepEqual(review.archivedReviews, [draft])
  assert.match(f.saved(), /先做校对/)
})

test('a workspace directory change invalidates a confirmed project switch without mutating the group', async t => {
  const f = await fixture(t)
  const before = await f.view()
  const request = { workspaceId: 'b', expectedEpoch: before.projectEpoch }
  const preview = await f.command('project-preview', request)
  assert.equal(preview.workerCwd, f.paths.b)
  assert.deepEqual(await f.view(), before)
  f.paths.b = mkdtempSync(join(f.paths.b, 'changed-'))
  await assert.rejects(f.command('project', { ...request, expectedCwd: preview.workerCwd }))
  assert.deepEqual(await f.view(), before)
  const next = await f.command('project-preview', request)
  assert.equal(next.workerCwd, f.paths.b)
  const { room } = await f.command('project', { ...request, expectedCwd: next.workerCwd })
  assert.equal(room.workspaceId, 'b')
  assert.equal(room.allowCliRework, false)
})

test('CLI rework stops at confirmation in a new project until the user explicitly re-enables it', async t => {
  const f = await fixture(t, { requestRework: true })
  const jobs = () => f.calls.filter(c => c.kind === 'cli').map(c => c.cwd)
  assert.match(await f.send('a1', '核查甲'), /汇总/)
  assert.deepEqual(jobs(), [f.paths.a, f.paths.a])
  const b = await f.link('b')
  f.reload()
  assert.match(await f.send('b1', '核查乙'), /汇总/)
  assert.deepEqual(jobs(), [f.paths.a, f.paths.a, f.paths.b])
  assert.equal((await f.view()).work[0].reviewStatus, 'cli_confirmation')
  await f.command('max-attempts', { expectedEpoch: b.projectEpoch, reviewMode: 'auto', allowCliRework: true })
  assert.match(await f.send('b2', '继续核查乙'), /汇总/)
  assert.deepEqual(jobs(), [f.paths.a, f.paths.a, f.paths.b, f.paths.b, f.paths.b])
})
