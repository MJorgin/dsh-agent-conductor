import assert from 'node:assert/strict'
import test from 'node:test'
import { createLeadDelivery } from '../conductor-lead.js'

test('uses desktop prompt admission for an existing session without a live Agent handle', async () => {
  const requests = []
  const lead = createLeadDelivery({ getController: () => ({
    async prompt(request, signal) {
      assert.ok(signal instanceof AbortSignal)
      requests.push(request)
      return { accepted: true }
    },
  }) })
  const result = await lead.deliver('existing', '你好')
  assert.equal(result.ok, true)
  assert.ok(result.requestId)
  assert.deepEqual(requests[0], {
    sessionId: 'existing', requestId: result.requestId, mode: 'queue', content: [{ type: 'text', text: '你好' }],
  })
  assert.notEqual((await lead.deliver('existing', '你好')).requestId, result.requestId)
})

test('refuses invalid messages and missing sessions before admission', async () => {
  const lead = createLeadDelivery({ getController: () => undefined })
  assert.equal((await lead.deliver('', 'hi')).code, 'NO_SESSION')
  assert.equal((await lead.deliver('s', '  ')).code, 'EMPTY')
  assert.equal((await lead.deliver('s', 'x'.repeat(20_001))).code, 'TOO_LONG')
  assert.equal((await lead.deliver('s', 'hi')).code, 'NO_CONTROLLER')
})

test('only reports delivery after the host acknowledges admission', async () => {
  const lead = createLeadDelivery({ getController: () => ({ prompt: async () => undefined }) })
  assert.equal((await lead.deliver('s', 'hi')).ok, false)
  const broken = createLeadDelivery({ getController: () => ({ async prompt() { throw new Error('closed') } }) })
  assert.match((await broken.deliver('s', 'hi')).message, /closed/)
})
