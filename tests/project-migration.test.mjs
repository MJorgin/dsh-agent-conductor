import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'conductor-boundary-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'rooms.json')
  const state = {
    rooms: [{ id: 'g', title: '群', leadId: 'a', workerCwd: root, workspaceId: 'w',
      members: [{ id: 'a', sessionId: 'previous', lastSeen: 'old' }],
      reviewMode: 'auto', allowCliRework: true, cliReworkGrant: 'old-grant',
      rounds: [{ key: 'old', text: 'previous message', targets: [{ id: 'a', error: 'timeout', partial: 'saved',
        tasks: [{ id: 'job', status: 'done', autoReview: true, reviewStatus: 'suggested', reply: 'previous result' }] }] }],
      reviews: [{ id: 'draft', title: '旧稿', paragraphs: [{ id: 'p', text: '旧文', revision: 0, notes: [] }] }],
      suggestions: [{ id: 's', botId: 'a', rule: 'old suggestion' }],
      admissions: [{ key: 'waiting', leadId: 'a', members: [{ id: 'a' }] }] }],
    directs: [{ id: 'dm', direct: true, leadId: 'a', members: [{ id: 'a', sessionId: 'personal' }], rounds: [] }],
    bots: [{ id: 'a', modelName: 'Model', nickname: '小审', preference: '短句' }],
    projects: { w: '项目规则' }, cliConnections: [],
  }
  writeFileSync(file, JSON.stringify(state))
  const prompts = []
  const open = () => createNativeGroups({ file, workspaceRegistry: () => ({ get: () => ({ path: root }) }),
    controller: () => ({ prompt: async input => prompts.push(input) }) })
  return { open, state, prompts, read: () => JSON.parse(readFileSync(file, 'utf8')) }
}

test('pre-boundary groups keep history and settings, without replaying unscoped data', async t => {
  const { open, state, prompts, read } = fixture(t)
  const api = open()
  const data = { roomId: 'g' }
  const { room } = await api.command('view', data)
  assert.equal(room.failed, false)
  assert.equal(room.projectChangedReason, 'upgrade')
  assert.ok(room.projectEpoch)
  assert.equal(room.allowCliRework, false)
  assert.deepEqual(room.work, [])
  assert.deepEqual(room.suggestions, [])
  const nav = await api.command('navigation')
  assert.equal(nav.rooms[0].preview, undefined)
  assert.equal(nav.rooms[0].attention, undefined)
  assert.ok(nav.hiddenSessionIds.includes('previous'))
  const saved = read()
  for (const k of ['rounds', 'reviews', 'suggestions']) assert.deepEqual(saved.rooms[0][k], state.rooms[0][k])
  for (const k of ['directs', 'bots', 'projects', 'cliConnections']) assert.deepEqual(saved[k], state[k])
  assert.equal(saved.rooms[0].members[0].sessionId, undefined)
  assert.equal(saved.rooms[0].cliReworkGrant, undefined)
  const restored = open()
  assert.deepEqual(read(), saved)
  await assert.rejects(restored.command('retry', data))
  await assert.rejects(restored.command('accept-assignment', { ...data, taskId: 'job' }))
  await assert.rejects(restored.command('decide', { ...data, suggestionId: 's', accept: true }))
  assert.deepEqual(prompts, [])
  const drafts = (await restored.command('review-view', data)).room
  assert.deepEqual(drafts.reviews, [])
  assert.deepEqual(drafts.archivedReviews, state.rooms[0].reviews)
  await assert.rejects(restored.command('review-note', { ...data, paragraphId: 'p', revision: 0, text: 'new' }))
  await restored.command('review-create', { ...data, text: 'new' })
  assert.equal((await restored.command('review-view', data)).room.reviews.length, 1)
})

test('an out-of-date settings dialog cannot overwrite a later binding or grant', async t => {
  const { open, read } = fixture(t)
  const api = open()
  const stale = { roomId: 'g', expectedEpoch: read().rooms[0].projectEpoch }
  await api.command('project', { ...stale, workspaceId: 'other' })
  await assert.rejects(api.command('project', { ...stale, workspaceId: 'w' }), /项目/)
  await assert.rejects(api.command('max-attempts', { ...stale, allowCliRework: true }), /项目/)
  await assert.rejects(api.command('rules', { ...stale, rules: 'wrong' }), /项目/)
  assert.equal(read().rooms[0].workspaceId, 'other')
  assert.equal(read().projects.other, undefined)
})
