import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as routing from '../conductor-recipients.js'

// Mount the same client bundle the DSH drawer uses. Substitute its native transport,
// draft input and clipboard so no test contacts a real session.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.review = RoomReview
    useNativeData = () => window.native
    recipientModule = Promise.resolve(window.routing)
    t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
    function apply(ctx) {`)
const text = node => typeof node === 'string' ? node : (node?.children || []).map(text).join('')
const nodes = node => node && typeof node === 'object' ? [node, ...node.children.flatMap(nodes)] : []
const sourceDraft = { roundKey: 'sent', title: 'Release', text: 'First\n\nSecond', paragraphId: 'two' }
const event = { preventDefault() {} }

function fixture(draftSource = sourceDraft, lang = 'zh', parser = routing) {
  const room = { id: 'room', projectEpoch: 'p', leadId: 'bee', members: [
    { id: 'bee', modelName: 'Bee' }, { id: 'cli', modelName: 'CLI', kind: 'cli' }, { id: 'fox', modelName: 'Fox' },
  ].map(bot => ({ ...bot, mention: routing.selectedLabel(bot) })) }
  const paragraph = { id: 'two', text: 'Second', revision: 0, notes: [] }
  const review = { id: 'post', version: 1, title: 'Release', roundKey: 'sent',
    paragraphs: [{ id: 'one', text: 'First', revision: 0, notes: [] }, paragraph] }
  const data = { room: { reviews: [review, { id: 'other', title: 'Other', paragraphs: [
    { id: 'o', text: 'Unrelated', revision: 0, notes: [] },
  ] }] } }
  const calls = [], drafts = [], copied = [], opened = [], state = [], locations = [], receipts = []
  const native = { data, run: async (action, fields) => {
    calls.push([action, fields])
    if (action === 'review-preview') return { snapshot: 'checked', version: review.version, unverified: [],
      pending: review.paragraphs.flatMap((p, paragraphIndex) => p.notes.filter(n => n.replacement)
        .map(n => ({ paragraphIndex, noteId: n.id, text: n.text, replacement: n.replacement }))) }
    return { reviewId: review.id }
  } }
  const window = { lang, routing: parser, native, __ModuleLoader__: { load: spec => { window.module = spec } } }
  const navigator = { clipboard: { writeText: async body => copied.push(body) } }
  new Function('window', 'navigator', 'setTimeout', source)(window, navigator, () => {})
  const snapshot = { draft: '', phase: 'plain' }
  const editor = { state: { getSnapshot: () => snapshot } }
  const services = {
    sessions: { binding: id => id, scope: id => id },
    conversation: { input: {
      for: () => editor,
      requestDraftInitialization: (id, options) => { drafts.push(options); return 'applied' },
    } },
  }
  const host = { get: name => services[name], uiWorkspace: { openSession: id => opened.push(id) } }
  let cursor
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], value => { state[i] = value }]
    },
    useEffect(callback, deps) {
      const i = cursor++
      const last = state[i]
      if (last && deps.every((v, index) => v === last.deps[index])) return
      last?.cleanup?.()
      state[i] = { cleanup: callback(), deps }
    },
    useRef: current => ({ current }),
  }
  window.module.factory(id => id === 'react' ? react : { MarkdownText: 'markdown' })
  function render(active = true) {
    cursor = 0
    const root = window.review({ room, host, draftSource, active, onLocation: value => locations.push(value),
      openReceipt: value => receipts.push(value) })
    const tree = nodes(root)
    const byType = type => tree.find(n => n.type === type)
    return {
      tree, text: text(root), byType,
      dialog: tree.find(n => n.type?.name === 'Dialog'),
      button: label => tree.find(n => n.type === 'button' && text(n) === label),
      input: value => byType('textarea').props.onChange({ target: { value } }),
      submit: () => byType('form').props.onSubmit(event),
    }
  }
  return { native, data, room, paragraph, review, calls, editor, snapshot, drafts, copied, opened, render, window, locations, receipts }
}

test('an incoming supervisor delivery waits for the matching draft, never duplicates it or opens the last unrelated item', () => {
  const { native, data, render } = fixture()
  native.data = null
  assert.ok(!render().dialog)
  native.data = data
  assert.ok(!render().dialog)
  assert.equal(render().byType('select').props.value, 'post')
  assert.match(render().text, /第 2 段批注/)
  assert.doesNotMatch(render().text, /Unrelated/)
  render().button('＋ 添加审校稿').props.onClick()
  assert.equal(render().byType('textarea').props.defaultValue, '')
  const fallback = fixture({ ...sourceDraft, roundKey: 'new' }).render()
  assert.equal(fallback.byType('input').props.defaultValue, 'Release')
  assert.equal(fallback.byType('textarea').props.defaultValue, sourceDraft.text)
  assert.equal(fallback.byType('textarea').props.readOnly, true)
  assert.equal(fixture('Original content').render().byType('textarea').props.defaultValue, 'Original content')
  assert.ok(!fixture({ taskId: 'assignment' }).render().dialog)
  data.room.projectEpoch = 'changed'
  assert.match(render().text, /项目关联已变更/)
  assert.ok(!render().button('确认此版'))
})

test('suggested and accepted changes highlight only differing graphemes and only the latest edit can be undone', async () => {
  const { paragraph, calls, render } = fixture()
  paragraph.text = 'A 👩‍💻 here'
  const note = { id: 'note', revision: 0, botId: 'bee', text: 'Change', replacement: 'A 👩‍🎨 here', replies: [] }
  paragraph.notes.push(note)
  assert.equal(text(render().byType('del')), '👩‍💻')
  assert.equal(text(render().byType('ins')), '👩‍🎨')
  await render().button('采纳').props.onClick()
  const expected = { roomId: 'room', expectedEpoch: 'p', paragraphId: 'two', noteId: 'note' }
  assert.deepEqual(calls.at(-1), ['review-accept', expected])
  paragraph.undo = { text: paragraph.text, noteId: note.id, revision: 1 }
  paragraph.revision++
  paragraph.text = note.replacement
  note.accepted = true
  assert.ok(!render().button('采纳'))
  assert.equal(text(render().byType('del')), '👩‍💻')
  await render().button('撤回这次修改').props.onClick()
  assert.deepEqual(calls.at(-1), ['review-undo', { ...expected, revision: 1 }])
  paragraph.revision++
  note.accepted = false
  note.undone = true
  assert.match(render().text, /已撤回/)
  assert.ok(!render().button('撤回这次修改'))
  assert.ok(!render().button('采纳'))
})

test('manual revision preserves unsaved changes on stale updates, rejects multiple paragraphs and sends the selected revision', async () => {
  const { paragraph, calls, render } = fixture()
  render().button('自己改').props.onClick()
  assert.equal(render().byType('textarea').props.value, 'Second')
  assert.ok(render().button('保存修改').props.disabled)
  render().input('Line one\n\nLine two')
  assert.ok(render().button('保存修改').props.disabled)
  await render().submit()
  render().input('Revised')
  paragraph.revision++
  assert.equal(render().byType('textarea').props.value, 'Revised')
  assert.match(render().text, /段落已修改/)
  await render().submit()
  assert.equal(calls.length, 0)
  render().button('取消').props.onClick()
  render().button('自己改').props.onClick()
  render().input('Revised')
  await render().submit()
  assert.deepEqual(calls, [['review-edit', { roomId: 'room', expectedEpoch: 'p', paragraphId: 'two', revision: 1, replacement: 'Revised' }]])
  assert.ok(!render().dialog)
})

test('Bot revision prepares an isolated draft for the chosen member without dispatching, mentioning a CLI or overwriting a draft', async () => {
  const { render, calls, drafts, opened, snapshot } = fixture()
  render().button('请 Bot 修改').props.onClick()
  const select = nodes(render().dialog).find(node => node.type === 'select')
  assert.deepEqual(select.children.filter(Boolean).map(node => node.props.value), ['bee', 'fox'])
  select.props.onChange({ target: { value: 'fox' } })
  render().input('Ask @CLI')
  await Promise.resolve()
  await render().submit()
  assert.match(render().text, /请勿点名/)
  render().input('Keep conditions')
  snapshot.draft = '@CLI check'
  await render().submit()
  assert.equal(drafts.length, 0)
  snapshot.draft = ''
  await render().submit()
  assert.deepEqual(calls, [])
  assert.deepEqual(opened, ['room'])
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0].whenDraftExists, 'append')
  assert.match(drafts[0].prompt, /^@Fox〔fox〕 【稿件 #post · v1 · 第 2 段】 请只修改这一段，保留其他内容。\nKeep conditions$/)
  assert.doesNotMatch(drafts[0].prompt, /conductor_review|paragraphId/)
})

test('comment-only review stays available and excludes removed members and CLI Bots', async () => {
  const { room, drafts, render } = fixture()
  render().button('请 Bot 修改').props.onClick()
  render().byType('input').props.onChange({ target: { checked: true } })
  const original = room.members.shift()
  assert.ok(render().button('放入群聊草稿').props.disabled)
  await render().submit()
  assert.equal(drafts.length, 0)
  room.members.unshift(original)
  await render().submit()
  assert.match(drafts[0].prompt, /^@Bee〔bee〕 .*不附改文/)
})

test('semantic drafts, stale project or roster and composer revisions cannot receive an editing prompt', async () => {
  const cli = { source: 'conductor-members', ref: 'CLI〔cli〕' }
  for (const change of [
    f => { f.editor.draftSnapshot = { references: [cli] } },
    f => { f.editor.draftSnapshot = { quotes: [{ text: 'quote' }] } },
    f => { f.editor.draftSnapshot = { command: 'run' } },
    f => { f.editor.draftSnapshot = { attachmentIds: [42] } },
    f => { f.snapshot.attachmentIds = [42] },
    f => { f.snapshot.occurrences = [cli] },
    f => { f.snapshot.command = 'run' },
    f => { f.snapshot.draftRev = 4 },
    f => { f.room.projectEpoch = 'new' },
    f => { f.room.members[0].mention = 'New〔bee〕' },
  ]) {
    const f = fixture()
    f.render().button('请 Bot 修改').props.onClick()
    change(f)
    await f.render().submit()
    assert.equal(f.drafts.length, 0, String(change))
    assert.equal(f.opened.length, 0)
  }
})

test('loading the mention parser never schedules a later insert into a closed or changed draft', async () => {
  const parser = Promise.withResolvers()
  const f = fixture(sourceDraft, 'zh', parser.promise)
  f.render().button('请 Bot 修改').props.onClick()
  f.render().input('Keep contact@example.org')
  await f.render().submit()
  f.render().dialog.props.close()
  f.render()
  parser.resolve(routing)
  await parser.promise
  assert.deepEqual(f.drafts, [])
  assert.deepEqual(f.opened, [])
})

test('version confirmation and copy use the reviewed body, never unapplied suggestions or another delivery', async () => {
  const { render, calls, copied, review, paragraph } = fixture(sourceDraft, 'en')
  paragraph.notes.push({ id: 'old', text: 'Changing', replacement: 'Pending proposal', replies: [], revision: 0 })
  assert.doesNotMatch(render().text, /[\u4e00-\u9fff]/)
  await render().button('Confirm version').props.onClick()
  const source = { roomId: 'room', expectedEpoch: 'p', reviewId: 'post', version: 1 }
  assert.deepEqual(calls, [['review-preview', source]])
  assert.match(text(render().dialog), /Pending proposal/)
  assert.doesNotMatch(text(render().dialog), /[\u4e00-\u9fff]/)
  await render().button('Confirm current text').props.onClick()
  assert.deepEqual(calls.at(-1), ['review-confirm', { ...source, snapshot: 'checked' }])
  review.confirmedVersion = 1
  await render().button('Copy text').props.onClick()
  assert.deepEqual(copied, ['First\n\nSecond'])
  review.paragraphs[0].separator = '\r\n\t\r\n\r\n'
  review.paragraphs[1].separator = 'unused'
  await render().button('Copied').props.onClick()
  assert.equal(copied.at(-1), 'First\r\n\t\r\n\r\nSecond')
  assert.ok(render().button('Copied'))
  review.version++
  assert.ok(render().button('Confirm version'))
})

test('queue navigation preserves the selected proposal, separate comment count and exact receipt return location', async () => {
  const { review, paragraph, render, data, calls, locations, receipts } = fixture({ ...sourceDraft, noteId: 'C' })
  const note = id => ({ id, text: 'Reason ' + id, replacement: 'Candidate ' + id, revision: 0, replies: [] })
  review.deliveryId = 'message'
  review.paragraphs[0].notes.push(note('A'), note('B'))
  paragraph.notes.push(note('C'), { ...note('D'), replacement: '' })
  data.room.evidence = { key: review.roundKey, deliveryId: 'message',
    tasks: [{ id: 'receipt', name: 'Fox', goal: 'Read back', status: 'done' }] }
  const root = render()
  assert.match(root.text, /2 段有 3 条建议.*1 条批注.*Reason C.*Candidate.*保留原文.*本轮参考/)
  assert.equal(root.tree.find(n => n.props.className === 'dshc-delivery-evidence').props.open, false)
  assert.deepEqual(locations.at(-1), { reviewId: 'post', roundKey: 'sent', deliveryId: 'message',
    paragraphId: 'two', paragraphIndex: 1, noteId: 'C' })
  root.tree.find(n => n.props.title === '查看分工回执').props.onClick()
  assert.deepEqual(receipts[0], { ...locations.at(-1), taskId: 'receipt' })
  await render().button('稍后处理').props.onClick()
  assert.deepEqual(calls.at(-1), ['review-defer', { roomId: 'room', expectedEpoch: 'p', paragraphId: 'two', revision: 0, noteId: 'C' }])
  paragraph.notes[0].deferred = true
  assert.match(render().text, /2 段有 3 条建议.*Reason A.*Reason B/)
  await render().button('保留原文').props.onClick()
  assert.equal(calls.at(-1)[0], 'review-keep')
  assert.equal(calls.at(-1)[1].noteId, 'A')
  review.paragraphs[0].notes[0].kept = true
  assert.match(render().text, /2 段有 2 条建议.*已保留原文/)
  render().button('第 2 段建议').props.onClick()
  assert.match(render().text, /第 2 段批注.*稍后处理.*Reason C/)
  assert.equal(locations.at(-1).noteId, 'C')
})

test('a changed proposal count or version requires a fresh preview before the user can confirm', async () => {
  const { render, calls, paragraph, review } = fixture()
  const add = id => paragraph.notes.push({ id, text: id, replacement: 'New ' + id, revision: 0, replies: [] })
  add('A')
  await render().button('确认此版').props.onClick()
  assert.match(text(render().dialog), /New A/)
  add('B')
  assert.equal(render().button('按当前正文定稿'), undefined)
  await render().button('重新核对').props.onClick()
  assert.match(text(render().dialog), /New A.*New B/)
  review.version++
  assert.equal(render().button('按当前正文定稿'), undefined)
  await render().button('重新核对').props.onClick()
  await render().button('按当前正文定稿').props.onClick()
  assert.deepEqual(calls.map(call => call[0]), ['review-preview', 'review-preview', 'review-preview', 'review-confirm'])
  assert.equal(calls.at(-1)[1].version, 2)
})

test('applying one of multiple alternatives skips the now-stale sibling and selects the next paragraph', async () => {
  const { review, paragraph, render, locations } = fixture({ ...sourceDraft, paragraphId: 'one' })
  const proposal = id => ({ id, text: 'Reason ' + id, replacement: 'Candidate ' + id, revision: 0, replies: [] })
  const first = review.paragraphs[0]
  first.notes.push(proposal('A'), proposal('B'))
  paragraph.notes.push(proposal('C'))
  await render().button('采纳').props.onClick()
  first.notes[0].accepted = true
  first.undo = { noteId: 'A', text: first.text, revision: 1 }
  first.revision = 1
  first.text = first.notes[0].replacement
  review.version++
  assert.match(render().text, /1 段有 1 条建议.*第 2 段批注.*Reason C/)
  assert.equal(locations.at(-1).noteId, 'C')
  render().button('第 1 段改动').props.onClick()
  assert.match(render().text, /撤回这次修改.*原文已变，请重新核对/)
  assert.equal(render().button('采纳'), undefined)
})

test('a previously confirmed historical draft opens read-only and resumes with the accepted author', async () => {
  const { room, render, review, paragraph } = fixture()
  room.latestRound = { key: 'later' }
  review.confirmedVersion = review.version
  paragraph.revision = 1
  paragraph.undo = { noteId: 'A', text: 'Before', revision: 1 }
  paragraph.notes.push({ id: 'A', text: 'Edit', botId: 'fox', replacement: paragraph.text, revision: 0, replies: [], accepted: true },
    { id: 'B', text: 'Older', replacement: 'Old text', revision: 0, replies: [] })
  assert.ok(render().button('复制文案'))
  assert.equal(render().button('自己改'), undefined)
  assert.match(render().text, /本轮改动.*第 2 段改动.*原文已变，请重新核对/)
  render().button('继续审阅').props.onClick()
  assert.equal(render().button('采纳'), undefined)
  render().button('请 Bot 修改').props.onClick()
  assert.match(text(render().dialog), /草稿接收人.*Fox.*第 2 段.*其他段落保持不变/)
})

test('a matching confirmation shows the optional GitHub link once, without disturbing copy', async () => {
  const { window, native, render, review, copied } = fixture(sourceDraft, 'en')
  const saved = new Map()
  window.localStorage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) }
  native.run = async () => ({ roomId: 'room', projectEpoch: 'p', reviewId: review.id, version: review.version })
  await render().button('Confirm version').props.onClick()
  assert.equal(render().byType('aside'), undefined)
  assert.equal(saved.size, 0)
  review.confirmedVersion = 1
  render()
  const note = render()
  assert.equal(note.byType('a').props.href, 'https://github.com/MJorgin/dsh-agent-conductor')
  assert.equal(note.byType('a').props.target, '_blank')
  assert.equal(note.byType('a').props.rel, 'noopener noreferrer')
  assert.match(note.text, /Star on GitHub/)
  assert.equal(saved.get('dsh-agent-conductor.star-prompt.v1'), 'seen')
  note.button('Don’t show again').props.onClick()
  assert.equal(render().byType('aside'), undefined)
  await render().button('Copy text').props.onClick()
  assert.deepEqual(copied, ['First\n\nSecond'])
  review.version++
  await render().button('Confirm version').props.onClick()
  review.confirmedVersion = 2
  render()
  assert.equal(render().byType('aside'), undefined)
})

test('failure, replay, stale receipts and prior assignment invitations never consume a new prompt', async () => {
  const receipt = { roomId: 'room', projectEpoch: 'p', reviewId: 'post', version: 1 }
  for (const result of [null, { version: 1 }, { ...receipt, roomId: 'other' }, { ...receipt, projectEpoch: 'old' },
    { ...receipt, reviewId: 'other' }, { ...receipt, version: 2 }, receipt]) {
    const { window, native, render, review } = fixture()
    let writes = 0
    window.localStorage = { getItem: () => result === receipt ? 'seen' : null, setItem: () => writes++ }
    native.run = async () => result
    await render().button('确认此版').props.onClick()
    review.confirmedVersion = 1
    render()
    assert.equal(render().byType('aside'), undefined)
    assert.equal(writes, 0)
  }
})

test('leaving Review invalidates a delayed confirmation sheet without confirming or taking focus', async () => {
  const { render, native, paragraph } = fixture()
  paragraph.notes.push({id:'pending',text:'edit',revision:0,replacement:'change',replies:[]})
  const slow = Promise.withResolvers()
  native.run = action => {
    assert.equal(action,'review-preview')
    return slow.promise
  }
  const pending = render().button('确认此版').props.onClick()
  render(false)
  slow.resolve({snapshot:'old',pending:[],unverified:[],version:1})
  await pending
  assert.ok(!render(false).dialog)
  assert.ok(!render().dialog)
})
