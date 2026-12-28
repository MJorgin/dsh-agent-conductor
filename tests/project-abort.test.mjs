import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

test('a delegated session that opens after the supervisor is cancelled cannot attach to another project',
  { timeout: 5000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'conductor-abort-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const file = join(root, 'groups.json')
    const paths = { a: mkdtempSync(join(root, 'a-')), b: mkdtempSync(join(root, 'b-')) }
    writeFileSync(file, JSON.stringify({
      projects: {},
      bots: ['lead', 'worker'].map(id => ({ id, nickname: id, modelName: 'Model', model: 'm', provider: 'p' })),
      rooms: [{ id: 'g', title: 'Group', workspaceId: 'a', workerCwd: paths.a, projectEpoch: 'epoch-a',
        leadId: 'lead', members: [{ id: 'lead', sessionId: 'supervisor' }, { id: 'worker' }], rounds: [] }],
    }))
    const opening = Promise.withResolvers()
    const release = Promise.withResolvers()
    const cancel = new AbortController()
    const directories = new Map()
    const calls = []
    let delegated
    const controller = {
      async create({ sessionId, cwd }) {
        directories.set(sessionId, cwd)
        if (cwd === paths.a) {
          opening.resolve(sessionId)
          await release.promise
        }
        return { sessionId }
      },
      async resolveAgent(id) {
        return { agent: {
          session: { snapshotEvents: () => [] }, model: { select() {} }, inject() {},
          followup(message) {
            native.event(id, { type: 'user/message', data: message })
            if (id === 'supervisor') {
              delegated = native.delegate(id, [{ memberId: 'worker', goal: 'check' }])
            } else {
              calls.push({ text: message.content[0].text, cwd: directories.get(id) })
              native.event(id, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
            }
          },
        } }
      },
    }
    const native = createNativeGroups({
      file, controller: () => controller,
      workspaceRegistry: () => ({ get: id => ({ path: paths[id] }) }),
      catalog: async () => ({ models: [{ id: 'm', provider: 'p' }] }),
    })
    async function send(id, text, signal) {
      const message = { id, source: { kind: 'user', rpcId: id }, role: 'user', content: [{ type: 'text', text }] }
      native.event('g', { type: 'agent/inbox/spliced', data: { inserted: [message] } })
      for await (const _ of native.stream({ sessionId: 'g', signal, messages: [message] })) { /* drain */ }
    }
    const first = send('first', 'project A', cancel.signal)
    const abandonedId = await opening.promise
    cancel.abort()
    await first
    await native.command('project', { roomId: 'g', workspaceId: 'b' })
    release.resolve()
    await delegated

    const room = JSON.parse(readFileSync(file, 'utf8')).rooms[0]
    assert.equal(room.members.find(member => member.id === 'worker').sessionId, undefined)
    assert.ok((await native.command('navigation')).hiddenSessionIds.includes(abandonedId))
    await send('second', '@worker project B', AbortSignal.timeout(2000))
    assert.deepEqual(calls, [{ text: '@worker project B', cwd: paths.b }])
  })
