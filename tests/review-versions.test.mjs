import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t, setup = () => {}, history = []) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-draft-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'rooms.json')
  const rounds = ['archived', 'active'].map(projectEpoch => ({
    key: projectEpoch, projectEpoch, coordinatorId: 'lead',
    targets: [{ id: 'lead', name: 'Lead', reply: 'First\n\nSecond', deliveryId: 'doc-' + projectEpoch,
      tasks: [{ id: 'task', memberId: 'worker', name: 'Worker', status: 'done', reviewMode: 'suggest',
        reviewStatus: 'suggested', reply: 'Review required' }] }],
  }))
  setup(rounds.at(-1).targets[0])
  writeFileSync(file, JSON.stringify({ rooms: [{ id: 'g', title: 'Group', projectEpoch: 'active',
    workerCwd: dir, leadId: 'lead', members: [{ id: 'lead' }], rounds, reviews: [
      { id: 'old', projectEpoch: 'archived', title: 'A', paragraphs: [{ id: 'prev', text: 'x', notes: [], revision: 0 }] },
      ...history,
      { id: 'legacy', projectEpoch: 'active', title: 'B', paragraphs: [{ id: 'p', text: 'v1', notes: [], revision: 0 }] },
    ] }], bots: [{ id: 'lead', nickname: 'Lead', modelName: 'Model' }], projects: {} }))
  let native = createNativeGroups({ file })
  const run = (action, data) => native.command('review-' + action, { roomId: 'g', expectedEpoch: 'active', ...data })
  return { run, reload: () => { native = createNativeGroups({ file }) },
    navigation: async () => (await native.command('navigation')).rooms[0],
    view: async (headerOnly = false) => (await native.command('view', { roomId: 'g', headerOnly })).room,
    skip: task => native.command('skip-assignment', { roomId: 'g', expectedEpoch: 'active',
      roundKey: 'active', taskId: task.id, recoveryId: task.recoveryId }),
    draft: async () => (await run('view')).room.reviews.at(-1),
    saved: () => JSON.parse(readFileSync(file)).rooms[0] }
}

test('three suggestions across two paragraphs keep separate decisions, stale alternatives and independent undo', async t => {
  const f = fixture(t)
  const { reviewId } = await f.run('create', { roundKey: 'active', deliveryId: 'doc-active' })
  const [one, two] = (await f.draft()).paragraphs
  for (const [p, replacement] of [[one, 'A'], [one, 'B'], [two, 'C'], [two, '']]) {
    await f.run('note', { paragraphId: p.id, revision: 0, text: 'Detail only', replacement })
  }
  const fields = (p, n) => ({ paragraphId: p.id, noteId: p.notes[n].id, revision: 0 })
  const [a, b] = (await f.draft()).paragraphs
  const summary = async () => (await f.view()).linkedReviews[0]
  const initial = await summary()
  assert.equal(initial.id, reviewId)
  assert.equal(initial.pendingCount, 3)
  assert.equal(initial.commentCount, 1)
  assert.deepEqual(initial.pendingIds, [one.id, two.id])
  assert.equal(initial.pendingParagraphCount, 2)
  assert.doesNotMatch(JSON.stringify(initial), /Detail only/)
  const item = await f.navigation()
  assert.equal(item.attention, 'review')
  assert.equal(item.attentionId, reviewId)
  assert.equal(item.paragraphId, one.id)
  assert.equal(item.noteId, a.notes[0].id)
  assert.equal(item.pendingCount, 3)
  assert.equal(item.pendingParagraphCount, 2)
  assert.doesNotMatch(JSON.stringify(item), /Detail only/)
  await f.run('defer', fields(a, 0))
  f.reload()
  assert.equal((await summary()).pendingCount, 3)
  assert.equal((await summary()).noteId, a.notes[1].id)
  await assert.rejects(f.run('keep', fields(b, 1)))
  await f.run('keep', fields(b, 0))
  assert.equal((await summary()).pendingCount, 2)
  assert.equal((await summary()).version, 1)
  await assert.rejects(f.run('accept', fields(b, 0)))
  await f.run('accept', fields(a, 1))
  await assert.rejects(f.run('accept', fields(a, 0)))
  await assert.rejects(f.run('keep', fields(a, 0)))
  assert.equal((await summary()).pendingCount, 0)
  assert.equal((await f.navigation()).attention, undefined)
  assert.deepEqual((await f.draft()).paragraphs.map(p => p.text), ['B', 'Second'])
  await f.run('edit', { paragraphId: two.id, revision: 0, replacement: 'Edited' })
  const content = await f.run('content', { reviewId, version: 3 })
  assert.deepEqual((await summary()).changedIds, [one.id, two.id])
  assert.deepEqual(content.paragraphs.map(p => p.undo.text), ['First', 'Second'])
  await f.run('undo', { paragraphId: one.id, ...content.paragraphs[0].undo })
  assert.deepEqual((await summary()).changedIds, [two.id])
  assert.equal((await summary()).version, 4)
  await assert.rejects(f.run('accept', fields(a, 0)))
})

test('a stale preview cannot confirm or discard new suggestions and comments never require a decision', async t => {
  const f = fixture(t)
  const source = { reviewId: 'legacy', version: 1 }
  const add = replacement => f.run('note', { paragraphId: 'p', revision: 0, text: 'Private comment', replacement })
  await add('One')
  const reminder = await f.navigation()
  assert.equal(reminder.reviewId, 'legacy')
  assert.equal(reminder.roundKey, undefined)
  assert.equal(reminder.pendingCount, 1)
  const first = await f.run('preview', source)
  assert.equal(first.pending[0].replacement, 'One')
  await assert.rejects(f.run('confirm', source))
  await add('Two')
  await assert.rejects(f.run('confirm', { ...source, snapshot: first.snapshot }))
  assert.equal((await f.draft()).confirmedVersion, undefined)
  const second = await f.run('preview', source)
  await add('')
  assert.deepEqual(await f.run('confirm', { ...source, snapshot: second.snapshot }), {
    ...source, roomId: 'g', projectEpoch: 'active',
  })
  f.reload()
  const draft = await f.draft()
  assert.equal(draft.paragraphs[0].text, 'v1')
  assert.deepEqual(draft.paragraphs[0].notes.map(n => n.kept), [true, true, undefined])
  assert.equal((await f.navigation()).attention, undefined)
  assert.doesNotMatch(JSON.stringify(await f.run('content', source)), /Private|One|Two/)
  await add('Three')
  const late = await f.run('preview', source)
  assert.equal(late.pending.length, 1)
  await f.run('edit', { paragraphId: 'p', revision: 0, replacement: 'Updated' })
  await assert.rejects(f.run('confirm', { ...source, snapshot: late.snapshot }))
  await assert.rejects(f.run('confirm', { ...source, version: 2, snapshot: late.snapshot }))
})

test('unverified deliveries require an explicit decision and retain the original failed assignment', async t => {
  const f = fixture(t, target => target.tasks.push({ id: 'lost', name: 'Scout', status: 'failed', skipped: true,
    goal: 'Check inputs', reply: 'Private partial output', error: 'Timeout' }))
  const source = { roundKey: 'active', deliveryId: 'doc-active', version: 1 }
  const before = f.saved().rounds.at(-1).targets[0].tasks
  const preview = await f.run('preview', source)
  assert.deepEqual(preview.unverified, [{ taskId: 'lost', name: 'Scout', goal: 'Check inputs', status: 'failed', skipped: true }])
  await assert.rejects(f.run('confirm', source))
  const { reviewId } = await f.run('create', source)
  const draft = { reviewId, version: 1 }
  await assert.rejects(f.run('confirm', { ...draft, snapshot: preview.snapshot }))
  const revised = await f.run('preview', draft)
  await f.run('confirm', { ...draft, snapshot: revised.snapshot })
  assert.deepEqual(f.saved().rounds.at(-1).targets[0].tasks, before)
})

test('skipping a missing task reveals pending edits and invalidates the earlier confirmation snapshot', async t => {
  const f = fixture(t, target => target.tasks.push({ id: 'missing', memberId: 'worker', name: 'Worker',
    status: 'failed', goal: 'Inspect sources', error: 'timeout' }))
  const { reviewId } = await f.run('create', { roundKey: 'active', deliveryId: 'doc-active' })
  await f.run('note', { paragraphId: (await f.draft()).paragraphs[0].id, revision: 0, text: 'Change', replacement: 'Updated' })
  const source = { reviewId, version: 1 }
  const preview = await f.run('preview', source)
  assert.equal((await f.navigation()).attention, 'assignment')
  await f.skip((await f.view()).latestRound.tasks[1])
  assert.equal((await f.navigation()).attention, 'review')
  await assert.rejects(f.run('confirm', { ...source, snapshot: preview.snapshot }), /分工已变化/)
  const next = await f.run('preview', source)
  assert.equal(next.unverified[0].skipped, true)
  assert.equal(next.pending.length, 1)
  assert.notEqual(next.snapshot, preview.snapshot)
  await f.run('confirm', { ...source, snapshot: next.snapshot })
  assert.equal((await f.navigation()).attention, undefined)
})

test('navigation and header omit all long draft bodies and a scoped read returns only the chosen body', async t => {
  const history = Array.from({ length: 90 }, (_, i) => ({ id: 'draft-' + i, projectEpoch: 'active', title: 'Article ' + i,
    roundKey: 'round-' + i, deliveryId: 'sent-' + i, version: 1,
    paragraphs: [{ id: 'p-' + i, revision: 0, text: 'Long body ' + i + 'x'.repeat(23000), notes: [
      { id: 'n-' + i, revision: 0, text: 'Full comment', replacement: 'Proposal ' + i, replies: [] },
    ] }] }))
  const f = fixture(t, target => { target.tasks[0].reply = 'result '.repeat(3000) }, history)
  const nav = await f.navigation()
  const header = await f.view(true)
  assert.equal(nav.reviewId, 'draft-89')
  assert.equal(header.linkedReviews.length, history.length)
  assert.doesNotMatch(JSON.stringify([nav, header]), /Long body|Full comment|Proposal |result .{250}result /)
  const { room } = await f.run('view', { scoped: true, reviewId: 'draft-42' })
  assert.deepEqual(room.reviews.filter(draft => draft.paragraphs).map(draft => draft.id), ['draft-42'])
  assert.equal(room.reviews[42].paragraphs[0].text, history[42].paragraphs[0].text)
  assert.ok(JSON.stringify(room).length < 40000)
})

test('scoped reads send a single body and its receipt summaries, isolating archive and revision keys', async t => {
  const f = fixture(t)
  const { reviewId } = await f.run('create', { roundKey: 'active', deliveryId: 'doc-active' })
  const scope = { scoped: true, reviewId, ifRevision: '' }
  const { room, revision } = await f.run('view', scope)
  assert.equal(room.reviews[0].paragraphs, undefined)
  assert.equal(room.reviews.at(-1).paragraphs.length, 2)
  assert.equal(room.evidence.tasks[0].summary, 'Review required')
  assert.equal(room.evidence.tasks[0].reply, undefined)
  assert.equal(room.archivedReviews[0].paragraphs, undefined)
  assert.deepEqual(await f.run('view', { ...scope, ifRevision: revision }), { unchanged: true })
  const { room: next } = await f.run('view', { ...scope, reviewId: 'legacy', ifRevision: revision })
  assert.equal(next.evidence, undefined)
  assert.equal(next.reviews[0].paragraphs[0].text, 'v1')
  assert.equal(next.reviews[1].paragraphs, undefined)
  const archive = { scoped: true, archivedOnly: true, archivedId: 'old', ifRevision: revision }
  const { room: old } = await f.run('view', archive)
  assert.equal(old.reviews, undefined)
  assert.equal(old.archivedReviews[0].paragraphs[0].text, 'x')
  assert.deepEqual((await f.run('view', { ...archive, archivedId: 'legacy' })).room.archivedReviews, [])
})

test('a confirmed delivery can be revised, confirmed and undone without approving tasks or altering chat', async t => {
  const f = fixture(t)
  const source = { roundKey: 'active', deliveryId: 'doc-active', title: 'Summary' }
  const initial = f.saved().rounds.at(-1).targets[0]
  await f.run('confirm', { ...source, version: 1 })
  assert.equal((await f.view()).recentDeliveries[0].confirmed, true)
  const { reviewId } = await f.run('create', source)
  assert.equal((await f.run('create', source)).reviewId, reviewId)
  const before = await f.draft()
  assert.equal(before.confirmedVersion, 1)
  const paragraphId = before.paragraphs[1].id
  await f.run('note', { paragraphId, revision: 0, text: 'Revise', replacement: 'Better' })
  const noteId = (await f.draft()).paragraphs[1].notes[0].id
  await f.run('accept', { paragraphId, noteId })
  await assert.rejects(f.run('confirm', { reviewId, version: 1 }))
  await assert.rejects(f.run('confirm', { ...source, version: 1 }))
  assert.equal((await f.draft()).confirmedVersion, undefined)
  await f.run('confirm', { reviewId, version: 2 })
  f.reload()
  const draft = await f.draft()
  assert.equal(draft.confirmedVersion, 2)
  assert.equal((await f.view()).linkedReviews[0].version, 2)
  assert.deepEqual(draft.paragraphs[0], before.paragraphs[0])
  assert.equal(draft.paragraphs[1].undo.text, 'Second')
  assert.equal((await f.run('content', { reviewId, version: 2 })).paragraphs[1].text, 'Better')
  await f.run('undo', { paragraphId, noteId, revision: 1 })
  f.reload()
  const undone = await f.draft()
  assert.equal(undone.version, 3)
  assert.equal(undone.confirmedVersion, undefined)
  assert.equal(undone.paragraphs[1].revision, 2)
  assert.equal(undone.paragraphs[1].text, 'Second')
  assert.equal(undone.paragraphs[1].notes[0].undone, true)
  await assert.rejects(f.run('undo', { paragraphId, noteId, revision: 1 }))
  await assert.rejects(f.run('accept', { paragraphId, noteId }))
  await assert.rejects(f.run('content', { reviewId, version: 2 }))
  const original = f.saved().rounds.at(-1).targets[0]
  assert.deepEqual(original.tasks, initial.tasks)
  assert.equal(original.reply, initial.reply)
})

test('manual replacements are atomic, versioned and scoped to a single paragraph', async t => {
  const { run, draft, reload } = fixture(t)
  const change = (revision, replacement) => run('edit', { paragraphId: 'p', revision, replacement })
  assert.equal((await draft()).version, 1)
  await change(0, 'v2')
  const first = (await draft()).paragraphs[0].undo
  await change(1, 'v3')
  await assert.rejects(change(1, 'stale'))
  await assert.rejects(change(2, ''))
  await assert.rejects(change(2, 'more\n \ntext'))
  await assert.rejects(change(2, 'x'.repeat(24001)))
  await assert.rejects(run('undo', { paragraphId: 'p', ...first }))
  const current = (await draft()).paragraphs[0]
  assert.equal(current.notes.length, 2)
  assert.equal(current.text, 'v3')
  await run('undo', { paragraphId: 'p', ...current.undo })
  reload()
  assert.equal((await draft()).paragraphs[0].text, 'v2')
  const surviving = (await run('view', { scoped: true, reviewId: 'legacy' })).room.reviews[0]
  assert.deepEqual(surviving.changedIds, ['p'])
  assert.equal(surviving.paragraphs[0].undo, undefined)
  await assert.rejects(run('undo', { paragraphId: 'p', ...first }))
})

test('old projects, fabricated deliveries and stale versions cannot open or confirm another draft', async t => {
  const { run, draft } = fixture(t)
  for (const roundKey of ['archived', 'missing']) {
    await assert.rejects(run('create', { roundKey, text: 'test' }))
    await assert.rejects(run('confirm', { roundKey, deliveryId: 'doc-' + roundKey, version: 1 }))
  }
  await assert.rejects(run('create', { roundKey: 'active', deliveryId: 'fake', text: 'test' }))
  await assert.rejects(run('confirm', { reviewId: 'old', version: 1 }))
  await assert.rejects(run('edit', { paragraphId: 'prev', revision: 0, replacement: 'new' }))
  await assert.rejects(run('confirm', { reviewId: 'legacy', expectedEpoch: 'archived', version: 1 }))
  assert.equal((await draft()).id, 'legacy')
})

test('unchanged Markdown keeps indentation and mixed blank lines; invalid proposals never truncate or leak', async t => {
  const f = fixture(t)
  const text = 'Heading\r\n\r\n    indented\n\n\nBody\n \nEnd'
  const { reviewId } = await f.run('create', { text })
  const content = version => f.run('content', { reviewId, version })
  const read = data => data.paragraphs.map(p => p.text + p.separator).join('')
  const before = await content(1)
  assert.equal(read(before), text)
  const paragraphId = before.paragraphs[2].id
  for (const replacement of ['one\n\ntwo', 'x'.repeat(4001)]) {
    await assert.rejects(f.run('note', { paragraphId, text: 'invalid', revision: 0, replacement }))
  }
  await f.run('edit', { paragraphId, revision: 0, replacement: 'Update' })
  assert.equal(read(await content(2)), text.replace('Body', 'Update'))
  assert.equal((await f.draft()).paragraphs[2].notes.length, 1)
})

test('a linked delivery does not fill a standalone draft slot', async t => {
  const f = fixture(t)
  for (let i = 0; i < 11; i++) await f.run('create', { text: 'draft ' + i })
  await assert.rejects(f.run('create', { text: 'thirteenth' }), /12/)
  const { reviewId } = await f.run('create', { roundKey: 'active', deliveryId: 'doc-active' })
  assert.equal((await f.draft()).id, reviewId)
})


test('only a new confirmation returns a receipt, scoped to its room, project and exact source', async t => {
  const f = fixture(t)
  const source = { roundKey: 'active', deliveryId: 'doc-active' }
  const scope = { roomId: 'g', projectEpoch: 'active' }
  assert.deepEqual(await f.run('confirm', { ...source, version: 1 }), { ...source, ...scope, version: 1 })
  assert.deepEqual(await f.run('confirm', { ...source, version: 1 }), { version: 1 })
  const { reviewId } = await f.run('create', source)
  assert.deepEqual(await f.run('confirm', { reviewId, version: 1 }), { version: 1 })
  const paragraphId = (await f.draft()).paragraphs[0].id
  await f.run('edit', { paragraphId, revision: 0, replacement: 'Revised' })
  assert.deepEqual(await f.run('confirm', { reviewId, version: 2 }), { ...scope, reviewId, version: 2 })
  f.reload()
  assert.deepEqual(await f.run('confirm', { reviewId, version: 2 }), { version: 2 })
})
