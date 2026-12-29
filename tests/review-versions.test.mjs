import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-draft-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'rooms.json')
  const rounds = ['archived', 'active'].map(projectEpoch => ({
    key: projectEpoch, projectEpoch, coordinatorId: 'lead',
    targets: [{ id: 'lead', name: 'Lead', reply: 'First\n\nSecond', deliveryId: 'doc-' + projectEpoch,
      tasks: [{ id: 'task', memberId: 'worker', name: 'Worker', status: 'done', reviewMode: 'suggest',
        reviewStatus: 'suggested', reply: 'Review required' }] }],
  }))
  writeFileSync(file, JSON.stringify({ rooms: [{ id: 'g', title: 'Group', projectEpoch: 'active',
    workerCwd: dir, leadId: 'lead', members: [{ id: 'lead' }], rounds, reviews: [
      { id: 'old', projectEpoch: 'archived', title: 'A', paragraphs: [{ id: 'prev', text: 'x', notes: [], revision: 0 }] },
      { id: 'legacy', projectEpoch: 'active', title: 'B', paragraphs: [{ id: 'p', text: 'v1', notes: [], revision: 0 }] },
    ] }], bots: [{ id: 'lead', nickname: 'Lead', modelName: 'Model' }], projects: {} }))
  let native = createNativeGroups({ file })
  const run = (action, data) => native.command('review-' + action, { roomId: 'g', expectedEpoch: 'active', ...data })
  return { run, reload: () => { native = createNativeGroups({ file }) },
    view: async () => (await native.command('view', { roomId: 'g' })).room,
    draft: async () => (await run('view')).room.reviews.at(-1),
    saved: () => JSON.parse(readFileSync(file)).rooms[0] }
}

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
