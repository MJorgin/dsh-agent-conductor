import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as routing from '../conductor-recipients.js'

const members = [
  { id: 'lead', nickname: '小 A', modelName: 'Flash' },
  { id: 'pro', nickname: 'Pro 鱼', modelName: 'Model B' },
  { id: 'cli', nickname: '验收鱼', kind: 'cli', modelName: 'OpenCode' },
]
const reference = (clipboardText, offset, appearance) => ({
  source: 'reference', ref: clipboardText, label: clipboardText, clipboardText, offset,
  length: clipboardText.length, appearance,
})
const recipients = snapshot => routing.draftRecipients(snapshot.text, members, 'lead')
const edit = (snapshot, selected, hit) => routing.editDraftRecipients(snapshot, members, selected, hit)

test('multi-select leaves the original draft and native file, session and quote chips intact', () => {
  const file = '@验收鱼/test.md'
  const session = '@[Pro 鱼](dsh-session:source)'
  const text = '对照 ' + file + ' 和 ' + session + ' 复核\n> 旧文'
  const original = {
    text, references: [reference(file, text.indexOf(file), 'file'), reference(session, text.indexOf(session), 'session')],
    quotes: [{ offset: text.indexOf('>'), length: 4, text: '旧文' }],
  }
  const before = structuredClone(original)
  const next = edit(original, ['pro', 'cli'])
  assert.deepEqual(original, before)
  assert.deepEqual(recipients(next), ['pro', 'cli'])
  assert.deepEqual(next.references.map(ref => ref.source), ['conductor-members', 'conductor-members', 'reference', 'reference'])
  for (const ref of next.references) assert.equal(next.text.slice(ref.offset, ref.offset + ref.length), ref.clipboardText)
  assert.equal(next.text.slice(next.quotes[0].offset), '> 旧文')
  assert.equal(edit(next, ['cli', 'pro']), next)
  const one = edit(next, ['cli'])
  assert.deepEqual(recipients(one), ['cli'])
  const cleared = edit(one, [])
  assert.deepEqual(cleared, before)
  assert.deepEqual(recipients(cleared), ['lead'])
})

test('inline edits preserve code, addresses, links, non-member @ and other selected mentions', () => {
  const rest = '看 user@example.com 和 @other，读 `@all` [@小 A](abc)'
  const original = { text: '@所有人 @Pro 鱼 ' + rest + '，让 @Pro 鱼 总结' }
  const next = edit(original, ['pro', 'cli'])
  assert.deepEqual(recipients(next).sort(), ['cli', 'pro'])
  assert.ok(next.text.endsWith('@Pro 鱼 ' + rest + '，让 @Pro 鱼 总结'))
  assert.equal(edit(next, []).text, rest + '，让 总结')
  assert.equal(edit({ text: '@everyone 原稿' }, ['lead', 'pro', 'cli']).text, '@everyone 原稿')
  assert.deepEqual(recipients(edit({ text: '只有主管' }, ['lead'])), ['lead'])
  assert.match(edit({ text: '只有主管' }, ['lead']).text, /^@小 A/)
})

test('a stale selection cannot reuse @all when a different Bot joins in place of another', () => {
  const snapshot = { text: '@所有人 请确认' }
  const before = members.slice(0, 2)
  const after = [members[0], members[2]]
  const selected = routing.draftRecipients(snapshot.text, before, null)
  assert.throws(() => routing.editDraftRecipients(snapshot, after, selected), /Bot 已变更/)
  assert.equal(snapshot.text, '@所有人 请确认')
  assert.equal(routing.editDraftRecipients(snapshot, after, ['lead', 'cli']), snapshot)
})

test('a pending @ query uses DSH detect offsets after native chips and never replaces a stale range', () => {
  const file = '@example/file.txt'
  const snapshot = { text: file + ' 请 @Pro 校对', references: [reference(file, 0, 'file')] }
  const hit = { query: 'Pro', span: { start: 4, end: 8 } }
  const next = edit(snapshot, ['pro', 'cli'], hit)
  assert.equal(next.text, file + ' 请 @Pro 鱼-Model B〔pro〕 @验收鱼-OpenCode〔cli〕 校对')
  assert.deepEqual(next.references[0], snapshot.references[0])
  assert.throws(() => edit(snapshot, ['lead'], { ...hit, query: 'P' }), /草稿已变化/)
  assert.throws(() => edit({ text: '@Pro 鱼', references: [reference('@Pro 鱼', 0, 'file')] }, []), /调整引用/)
  assert.throws(() => edit({ text: '' }, ['removed']), /Bot 已变更/)
})

// Use the actual DSH client adapter with a retained input shell. A stale or
// in-flight draft must not be changed, and updating never submits a message.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', 'window.update = updateRecipientDraft; window.seat = GroupRecipientSeat; window.mention = insertBotMention; function apply(ctx) {')
const window = { __ModuleLoader__: { load: spec => { window.plugin = spec.factory(() => ({})) } } }
new Function('window', source)(window)

test('DSH adds its own @ marker to single, multi-select and avatar chips; routing still gets one @', async () => {
  let trigger, avatar
  window.plugin.apply({
    slots: { inject() {} }, effect() {},
    inject([name], run) {
      if (name === 'inputTriggers') run({ effect: fn => fn(), inputTriggers: { registerSource: value => { trigger = value } } })
    },
  })
  const bot = members[1]
  const name = routing.displayName(bot), mention = routing.selectedLabel(bot)
  const single = trigger.onPick({ candidate: { name, value: mention } }).insert
  assert.equal(single.label, name)
  assert.equal(single.clipboardText, '@' + mention + ' ')
  assert.equal(await trigger.codec.serialize(single.ref), single.clipboardText)
  assert.equal(trigger.onPick({ candidate: { name: '所有人', value: '所有人' } }).insert.label, '所有人')
  const multiple = edit({ text: '原文' }, ['pro', 'cli'])
  assert.deepEqual(multiple.references.map(item => item.label), members.slice(1).map(routing.displayName))
  const editor = { addReferences: refs => { avatar = refs[0]; return true } }
  const host = { get: key => key === 'sessions' ? { scope: () => ({}) } : { input: { for: () => editor } } }
  window.mention(host, 'group', { ...bot, name, mention })
  assert.deepEqual(avatar, single)
})

test('writes one semantic draft to the same retained session and guards revisions and submission', () => {
  const choice = { text: '原文', rev: 12, ids: ['pro', 'cli'] }
  const current = { draft: choice.text, draftRev: choice.rev, attachmentIds: [42], phase: 'plain' }
  const changes = []
  const editor = { state: { getSnapshot: () => current }, draftSnapshot: { text: choice.text, references: [] },
    setDraft: value => changes.push(value) }
  const input = { for: () => editor }
  const host = { get: key => key === 'sessions' ? { scope: () => ({}) } : { input } }
  const apply = () => window.update(host, { members }, editor, routing, choice)
  apply()
  assert.deepEqual(recipients(changes[0]), ['pro', 'cli'])
  assert.deepEqual(current.attachmentIds, [42])
  current.draftRev++
  assert.throws(apply, /草稿已变化/)
  current.draftRev--
  current.phase = 'sending'
  assert.throws(apply)
  current.phase = 'plain'
  choice.epoch = 'previous-project'
  assert.throws(apply, /项目关联已变更/)
  delete choice.epoch
  input.for = () => ({})
  assert.throws(apply, /草稿已变化/)
  assert.equal(changes.length, 1)
})

test('older hosts can update plain drafts, but cannot flatten native references', () => {
  const current = { draft: '@Pro 鱼 原稿', draftRev: 8, occurrences: [] }
  const choice = { text: current.draft, rev: current.draftRev, ids: ['cli'] }
  const editor = { state: { getSnapshot: () => current } }
  const replacements = []
  const input = { for: () => editor,
    requestDraftInitialization(binding, options) {
      replacements.push({ binding, ...options })
      return 'applied'
    } }
  const host = { get: key => key === 'sessions' ? { scope: () => ({}), binding: () => 'a' } : { input } }
  const apply = () => window.update(host, { members }, editor, routing, choice)
  apply()
  assert.deepEqual(replacements, [{ binding: 'a', prompt: '@验收鱼-OpenCode〔cli〕 原稿', whenDraftExists: 'replace' }])
  current.occurrences.push(reference('原稿', 7, 'file'))
  assert.throws(apply, /调整引用/)
  assert.equal(replacements.length, 1)
})

test('picker keeps choices local until commit, supports cancellation, and clearing uses the supervisor', () => {
  let spec, cursor
  const state = [routing], changes = []
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useSyncExternalStore: (_, read) => read(), useCallback: fn => fn, useEffect() {}, useLayoutEffect() {},
    useState(initial) {
      const index = cursor++
      if (!(index in state)) state[index] = initial
      return [state[index], next => { state[index] = next }]
    },
  }
  const globals = { __ModuleLoader__: { load: module => { spec = module } } }
  new Function('window', 'requestAnimationFrame', source)(globals, fn => fn())
  spec.factory(() => react)
  const editor = { draftSnapshot: { text: '请检查', references: [] },
    state: { getSnapshot: () => ({ draft: editor.draftSnapshot.text, draftRev: changes.length }) },
    setDraft(next) { changes.push(next); editor.draftSnapshot = next } }
  const host = { get: key => key === 'sessions' ? { scope: () => ({}) } : { input: { for: () => editor } } }
  const room = { id: 'group', members, leadId: 'lead' }
  const walk = node => typeof node === 'object' && node ? [node, ...node.children.flatMap(walk)] : []
  function click(label) {
    cursor = 0
    const button = walk(globals.seat({ host, room })).find(node => node.type === 'button' &&
      [node.props.title, ...node.children].some(value => typeof value === 'string' && value.startsWith(label)))
    assert.ok(button, label)
    button.props.onClick()
  }
  for (const action of ['主管回复', 'Pro 鱼', '验收鱼', '取消']) click(action)
  assert.equal(changes.length, 0)
  for (const action of ['主管回复', '全选成员', '小 A', '更新草稿']) click(action)
  assert.deepEqual(recipients(changes[0]), ['pro', 'cli'])
  for (const action of ['回复对象', '清空选择', '更新草稿']) click(action)
  assert.deepEqual(recipients(changes[1]), ['lead'])
  assert.equal(changes[1].text, '请检查')
})

test('an exact nickname inside a live query is not already checked and becomes a stable chip after a pick', () => {
  const bots = [...members, { ...members[2], id: 'other' }]
  const file = '@目录/说明.txt'
  const snapshot = { text: file + ' @验收鱼', references: [reference(file, 0, 'file')] }
  const hit = { query: '验收鱼', span: { start: 2, end: 6 } }
  assert.deepEqual(routing.draftRecipients(snapshot.text, bots, null, hit, snapshot), [null])
  const first = routing.editDraftRecipients(snapshot, bots, ['other'], hit)
  assert.deepEqual(routing.draftRecipients(first.text, bots, null), ['other'])
  assert.equal(first.references[1].ref, routing.selectedLabel(bots.at(-1)))
  assert.equal(first.references[0].clipboardText, file)
  const pending = { text: '@Pro 鱼 请复核 @验收鱼' }
  const next = { query: '验收鱼', span: { start: pending.text.lastIndexOf('@'), end: pending.text.length } }
  assert.deepEqual(routing.draftRecipients(pending.text, bots, null, next, pending), ['pro'])
  assert.equal(routing.editDraftRecipients(pending, bots, [], next).text.trim(), '请复核')
})

test('the inline selector filters by local role, keeps checks until commit and ignores IME Enter', () => {
  const script = source.replace('function apply(ctx) {',
    'window.popup = MentionPopover; window.pickers = recipientPickers; function apply(ctx) {')
  let spec, cursor, press, dismissals = 0
  const hooks = [], writes = []
  class Element { closest() { return true } }
  const document = { addEventListener(name, handler) { if (name === 'keydown') press = handler } }
  const globals = { __ModuleLoader__: { load: module => { spec = module } } }
  new Function('window', 'document', 'Element', script)(globals, document, Element)
  spec.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = initial
      return [hooks[i], value => { hooks[i] = value }]
    },
    useLayoutEffect() {}, useEffect(fn) { fn() },
    useRef() { return { current: { closest: () => ({ contains: () => true }), querySelector() {} } } },
  }))
  const room = { id: 'r', leadId: 'lead', members: members.map(bot => ({
    ...bot, name: routing.displayName(bot), mention: routing.selectedLabel(bot), role: bot.id === 'pro' ? '核对来源' : '审校',
  })) }
  globals.pickers.set(room.id, { capture: hit => ({ hit, ids: [] }), apply: value => writes.push(value), focus() {} })
  const state = { hit: { query: '来源', span: { start: 0, end: 3 } },
    groups: [{ source: 'conductor-members', status: 'ready', items: [{ value: room.members[1].mention, name: 'Pro 鱼' }] }] }
  const render = () => {
    cursor = 0
    const list = value => value && typeof value === 'object' ? [value, ...value.children.flatMap(list)] : []
    return list(globals.popup({ state, room, onPick: () => assert.fail(), onDismiss: () => dismissals++ }))
  }
  const button = label => render().find(node => node.type === 'button' && node.children.includes(label)).props.onClick()
  const options = () => render().filter(node => node.props.role === 'option')
  const key = (key, extras) => {
    let prevented = false, stopped = false
    render()
    press({ key, target: new Element(), ...extras,
      preventDefault: () => { prevented = true }, stopPropagation: () => { stopped = true } })
    assert.equal(stopped, true)
    return prevented
  }
  assert.equal(key('Enter', { keyCode: 229 }), false)
  key('Enter', { altKey: true })
  assert.equal(options().length, 1)
  assert.equal(key('Enter', { isComposing: true }), false)
  assert.equal(options()[0].props['aria-selected'], false)
  key('Enter')
  key('ArrowDown')
  key('Enter')
  assert.deepEqual(options().map(row => row.props['aria-selected']), [false, true, true])
  button('全选成员')
  assert.ok(options().every(row => row.props['aria-selected']))
  button('清空选择')
  assert.ok(render().find(row => row.children.includes('未点名，由主管回复')))
  key('Escape')
  assert.equal(dismissals, 1)
  assert.deepEqual(writes, [])
  hooks.length = 0
  button('多选')
  key('Enter')
  button('更新草稿')
  assert.deepEqual(writes, [{ hit: state.hit, ids: ['pro'] }])
  assert.equal(dismissals, 2)
})
