// Tests for the same-origin /conductor JSON route that feeds the panel.

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const testHome = mkdtempSync(join(tmpdir(), 'conductor-route-'))
process.env.DSH_HOME = testHome
after(() => rmSync(testHome, { recursive: true, force: true }))
const { apply, createConductorHandler } = await import(pathToFileURL(join(ROOT, 'index.js')).href)
const { createRunStore } = await import(pathToFileURL(join(ROOT, 'conductor-store.js')).href)
const { createGroupStore } = await import(pathToFileURL(join(ROOT, 'conductor-groups.js')).href)

const HOST = '127.0.0.1:56109'
const owner = { principal: { kind: 'owner' } }
const connection = { admit: () => ({ peer: owner }) }

function makeReq({ method = 'GET', url = '/', headers = {}, body = null } = {}) {
  return {
    method,
    url,
    headers,
    async *[Symbol.asyncIterator]() {
      if (body !== null) yield Buffer.from(body)
    },
  }
}

function makeRes() {
  const res = {
    statusCode: null,
    headers: null,
    body: null,
    writeHead(status, headers) {
      res.statusCode = status
      res.headers = headers
    },
    end(body) {
      res.body = body
    },
  }
  return res
}

async function hit(handler, options) {
  const req = makeReq(options)
  const res = makeRes()
  await handler(req, res, options.peer ?? owner)
  let json = null
  if (typeof res.body === 'string' && res.body !== '') {
    try { json = JSON.parse(res.body) } catch { json = null }
  }
  return { status: res.statusCode, headers: res.headers, json }
}

function makeHandler(extra = {}) {
  const store = extra.store ?? createRunStore()
  const handler = createConductorHandler({
    connection, store,
    version: '0.4.0-test',
    agents: [{ id: 'codex', name: 'Codex' }],
  })
  return { store, handler }
}

test('the registered prefix requires DSH admission before reading data, assets or request bodies', async () => {
  let route
  let admitted
  const denied = { admit(req) { admitted = req; return { rejection: 401 } } }
  apply({
    tools: { register() {} },
    get: () => undefined,
    inject(deps, callback) {
      // Cordis resolves the nested authentication service in the caller's scope.
      for (const service of ['webServer', 'connection', 'connection.authentication']) {
        assert.ok(deps.includes(service), service)
      }
      callback({
        connection: denied,
        effect(effect) { effect() },
        webServer: { register(value) { route = value; return () => {} } },
      })
    },
  })
  assert.equal(route.auth, 'required')
  assert.equal(route.path, '/conductor')
  for (const url of ['/conductor/state', '/conductor/assets/captain.webp', '/conductor/native/list', '/conductor/settings']) {
    const method = url.endsWith('settings') ? 'POST' : 'GET'
    const req = makeReq({ method, url, headers: { host: HOST } })
    let read = false
    req[Symbol.asyncIterator] = async function * () { read = true }
    const res = makeRes()
    await route.handler(req, res, owner)
    assert.equal(admitted, req)
    assert.equal(res.statusCode, 401)
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.equal(read, false)
  }
})

test('host admission fails closed and never exposes verifier errors', async () => {
  const guest = { principal: { kind: 'guest' } }
  for (const [service, expected] of [
    [undefined, 503],
    [{}, 503],
    [{ admit() { throw new Error('private verifier error') } }, 503],
    [{ admit: () => ({}) }, 503],
    [{ admit: () => ({ rejection: 403 }) }, 403],
    [{ admit: () => ({ rejection: 503 }) }, 503],
    [{ admit: () => ({ peer: guest }) }, 403],
    [{ admit: () => ({ peer: { ...owner, signal: AbortSignal.abort() } }) }, 401],
  ]) {
    const handler = createConductorHandler({ connection: service, store: createRunStore() })
    const response = await hit(handler, { url: '/conductor/state', headers: { host: HOST } })
    assert.equal(response.status, expected)
    assert.equal(response.json.ok, false)
    assert.doesNotMatch(response.json.message, /private verifier error/)
  }
})

for (const action of ['assistant-trial', 'assistant-trial-preview', 'assistant-add']) {
  test(`${action} stops on admission expiry or panel disconnect and removes the close listener`, async () => {
    for (const cause of ['expiry', 'disconnect', 'already closed', 'completion']) {
      const session = new AbortController()
      const res = Object.assign(new EventEmitter(), makeRes())
      if (cause === 'already closed') res.destroyed = true
      let receivedSignal
      const handler = createConductorHandler({
        connection: { admit: () => ({ peer: { ...owner, signal: session.signal } }) },
        native: {
          command(_action, _data, signal) {
            receivedSignal = signal
            if (cause === 'expiry') session.abort()
            if (cause === 'disconnect') res.emit('close')
            return { status: signal.aborted ? 'cancelled' : 'success' }
          },
        },
      })
      await handler(makeReq({ method: 'POST', url: '/conductor/native/' + action, headers: { host: HOST } }), res, owner)
      assert.equal(receivedSignal?.aborted, cause !== 'completion', cause)
      assert.equal(res.listenerCount('close'), 0, cause)
    }
  })
}

test('trial errors are sanitized while assistant setup still shows validation hints', async () => {
  const handler = createConductorHandler({
    connection,
    native: { command() { throw Error('example error') } },
  })
  const post = action => hit(handler, { method: 'POST', url: '/conductor/native/' + action, headers: { host: HOST } })
  assert.deepEqual((await post('assistant-trial')).json, { ok: true, status: 'failed' })
  assert.deepEqual((await post('assistant-add')).json, { ok: false, message: 'example error' })
})

test('GET /conductor/state returns the registry snapshot', async () => {
  const { store, handler } = makeHandler()
  const run = store.begin({ agentId: 'codex', agentName: 'Codex', task: 'inspect the reef' })
  const { status, headers, json } = await hit(handler, { url: '/conductor/state', headers: { host: HOST } })
  assert.equal(status, 200)
  assert.equal(headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(headers['cache-control'], 'no-store')
  assert.equal(json.ok, true)
  assert.equal(json.version, '0.4.0-test')
  assert.equal(json.agents.length, 1)
  assert.equal(json.active.length, 1)
  assert.equal(json.active[0].id, run.id)
  store.finish(run.id, 'done')
})

test('only the fixed image assets are served, with a safe image MIME type', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-assets-'))
  try {
    const atlas = Buffer.from('atlas fixture')
    const extra = Buffer.from('additional CLI portraits')
    const captain = Buffer.from('captain fixture')
    const models = Buffer.from('model portraits fixture')
    mkdirSync(join(dir, 'models'))
    writeFileSync(join(dir, 'models', 'chibi.webp'), models)
    writeFileSync(join(dir, 'crew-atlas.webp'), atlas)
    writeFileSync(join(dir, 'crew-extra.webp'), extra)
    writeFileSync(join(dir, 'captain.webp'), captain)
    writeFileSync(join(dir, 'private.txt'), 'private')
    const handler = createConductorHandler({ connection, store: createRunStore(), assetDirectory: pathToFileURL(`${dir}/`) })
    for (const [name, expected] of [['crew-atlas.webp', atlas], ['crew-extra.webp', extra], ['captain.webp', captain], ['models/chibi.webp', models]]) {
      const res = makeRes()
      await handler(makeReq({ url: `/conductor/assets/${name}`, headers: { host: HOST } }), res, { principal: { kind: 'owner' } })
      assert.equal(res.statusCode, 200)
      assert.equal(res.headers['content-type'], 'image/webp')
      assert.equal(res.headers['x-content-type-options'], 'nosniff')
      assert.equal(res.headers['content-length'], expected.length)
      assert.deepEqual(res.body, expected)
    }
    for (const url of ['/conductor/assets/models/unknown.webp', '/conductor/assets/private.txt', '/conductor/assets/../private.txt', '/conductor/assets/%2e%2e/private.txt']) {
      const res = await hit(handler, { url, headers: { host: HOST } })
      assert.equal(res.status, 404)
    }
    const crossSite = await hit(handler, { url: '/conductor/assets/captain.webp', headers: { host: HOST, origin: 'https://evil.example' } })
    assert.equal(crossSite.status, 403)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fixed images and client modules privately revalidate without resending unchanged bytes', async () => {
  const { handler } = makeHandler()
  for (const path of ['assets/captain.webp', 'client.css', 'conductor-recipients.js', 'vendor/ds-bot/mentions.js']) {
    const url = '/conductor/' + path
    const get = async headers => {
      const res = makeRes()
      await handler(makeReq({ url, headers: { host: HOST, ...headers } }), res, owner)
      return res
    }
    const first = await get()
    const { etag } = first.headers
    assert.equal(first.statusCode, 200)
    assert.match(etag, /^".+"$/)
    assert.equal(first.headers['cache-control'], 'private, no-cache')
    assert.equal(first.headers.vary, 'Cookie, Authorization')
    const mime = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', webp: 'image/webp' }
    assert.equal(first.headers['content-type'], mime[path.split('.').at(-1)])
    if (path === 'client.css') assert.deepEqual(first.body, readFileSync(join(ROOT, path)))
    for (const value of [etag, '"other", W/' + etag, '*']) {
      const hit = await get({ 'if-none-match': value })
      assert.equal(hit.statusCode, 304)
      assert.equal(hit.headers.etag, etag)
      assert.equal(hit.headers['cache-control'], first.headers['cache-control'])
      assert.equal(hit.headers.vary, first.headers.vary)
      assert.equal(hit.body, undefined)
    }
    const stale = await get({ 'if-none-match': '"old"' })
    assert.equal(stale.statusCode, 200)
    assert.deepEqual(stale.body, first.body)
  }
})

test('bundled assets coalesce reads per handler and path, retry failures and invalidate on reload', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-asset-cache-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const create = () => createConductorHandler({ connection, assetDirectory: pathToFileURL(dir + '/') })
  const handler = create()
  const get = async (route, query, etag) => {
    const res = makeRes()
    await route(makeReq({ url: '/conductor/assets/captain.webp' + query,
      headers: { host: HOST, 'if-none-match': etag } }), res, owner)
    return res
  }
  assert.equal((await get(handler, '', '*')).statusCode, 404)
  writeFileSync(join(dir, 'captain.webp'), 'first')
  const [a, b] = await Promise.all([get(handler, ''), get(handler, '?v=2')])
  assert.equal(a.statusCode, 200)
  assert.equal(a.body.toString(), 'first')
  assert.equal(b.body, a.body)
  writeFileSync(join(dir, 'captain.webp'), 'other')
  assert.equal((await get(handler, '?v=3')).body, a.body)
  const fresh = await get(create(), '', a.headers.etag)
  assert.equal(fresh.statusCode, 200)
  assert.notEqual(fresh.headers.etag, a.headers.etag)
  assert.equal(fresh.body.toString(), 'other')
})

test('a warm asset cache still requires fresh owner admission and a same-origin request', async () => {
  let admission = { peer: owner }
  const handler = createConductorHandler({ connection: { admit: () => admission } })
  const url = '/conductor/assets/captain.webp'
  const { headers } = await hit(handler, { url, headers: { host: HOST } })
  const conditional = { host: HOST, 'if-none-match': headers.etag }
  const guest = { principal: { kind: 'guest' } }
  for (const [response, peer, extra, expected] of [
    [{ rejection: 401 }, owner, {}, 401],
    [{ peer: owner }, guest, {}, 403],
    [{ peer: guest }, owner, {}, 403],
    [{ peer: owner }, { ...owner, signal: AbortSignal.abort() }, {}, 401],
    [{ peer: owner }, owner, { origin: 'https://evil.example' }, 403],
  ]) {
    admission = response
    const result = await hit(handler, { url, headers: { ...conditional, ...extra }, peer })
    assert.equal(result.status, expected)
    assert.equal(result.headers['cache-control'], 'no-store')
    assert.equal(result.headers.etag, undefined)
  }
})

test('model icons serve bundled vector and raster marks and reject missing ids', async () => {
  const { handler } = makeHandler()
  for (const [id, mime] of [['deepseek', 'image/svg+xml'], ['anthropic', 'image/svg+xml'], ['google', 'image/png']]) {
    const res = makeRes()
    await handler(makeReq({ url: '/conductor/logo/' + id, headers: { host: HOST } }), res, owner)
    assert.equal(res.statusCode, 200)
    assert.equal(res.headers['content-type'], mime)
    assert.ok(res.body.length > 0)
  }
  assert.equal((await hit(handler, { url: '/conductor/logo/unknown', headers: { host: HOST } })).status, 404)
})

test('the route refuses cross-site callers and bad origins', async () => {
  const { handler } = makeHandler()
  const crossSite = await hit(handler, {
    url: '/conductor/state',
    headers: { host: HOST, origin: 'https://evil.example' },
  })
  assert.equal(crossSite.status, 403)
  assert.equal(crossSite.json.ok, false)

  const noHost = await hit(handler, { url: '/conductor/state', headers: {} })
  assert.equal(noHost.status, 403)

  const malformed = await hit(handler, {
    url: '/conductor/state',
    headers: { host: HOST, referer: 'not a url' },
  })
  assert.equal(malformed.status, 403)

  const sameOrigin = await hit(handler, {
    url: '/conductor/state',
    headers: { host: HOST, origin: `http://${HOST}` },
  })
  assert.equal(sameOrigin.status, 200)
})

test('GET /conductor/run serves detail and 404s unknown ids', async () => {
  const { store, handler } = makeHandler()
  const run = store.begin({
    agentId: 'codex',
    agentName: 'Codex',
    task: 'deep dive',
    cwd: '/tmp/reef',
    argv: ['codex', 'exec', 'deep dive'],
  })
  store.noteOutput(run.id, 'stdout', 'FINAL ANSWER')
  store.finish(run.id, 'done', { exitCode: 0 })

  const found = await hit(handler, {
    url: `/conductor/run?id=${encodeURIComponent(run.id)}`,
    headers: { host: HOST },
  })
  assert.equal(found.status, 200)
  assert.equal(found.json.ok, true)
  assert.equal(found.json.run.id, run.id)
  assert.deepEqual(found.json.run.argv, ['codex', 'exec', 'deep dive'])
  assert.match(found.json.run.outputTail, /FINAL ANSWER/)

  const missing = await hit(handler, {
    url: '/conductor/run?id=crew-nope',
    headers: { host: HOST },
  })
  assert.equal(missing.status, 404)
  assert.equal(missing.json.ok, false)
})

test('POST /conductor/cancel reaches the run kill switch', async () => {
  const { store, handler } = makeHandler()
  const run = store.begin({ agentId: 'codex', agentName: 'Codex', task: 'hang' })
  let killed = 0
  store.attachCancel(run.id, () => { killed += 1 })

  const ok = await hit(handler, {
    method: 'POST',
    url: '/conductor/cancel',
    headers: { host: HOST, 'content-type': 'application/json' },
    body: JSON.stringify({ id: run.id }),
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, true)
  assert.equal(killed, 1)
  assert.equal(store.snapshot().active[0].cancelRequested, true)

  const unknown = await hit(handler, {
    method: 'POST',
    url: '/conductor/cancel',
    headers: { host: HOST },
    body: JSON.stringify({ id: 'crew-nope' }),
  })
  assert.equal(unknown.status, 404)
  store.finish(run.id, 'cancelled')
})

test('panel cancellation during executable resolution never starts a child', async () => {
  let tool, handler, resolveExecutable
  let spawned = false
  const subprocess = {
    resolveExecutable: () => new Promise((resolve) => { resolveExecutable = resolve }),
    spawn() { spawned = true },
  }
  apply({
    tools: { register(value) { tool = value } },
    get: () => subprocess,
    inject(_deps, callback) {
      callback({
        effect(effect) { effect() },
        connection,
        webServer: { register(route) { handler = route.handler; return () => {} } },
      })
    },
  })
  const dispatch = tool.execute({ agent: 'codex', task: 'inspect' }, {})
  const state = await hit(handler, { url: '/conductor/state', headers: { host: HOST } })
  const runId = state.json.active[0].id
  const cancelled = await hit(handler, {
    method: 'POST', url: '/conductor/cancel', headers: { host: HOST },
    body: JSON.stringify({ id: runId }),
  })
  assert.equal(cancelled.status, 200)
  resolveExecutable('/bin/codex')
  await assert.rejects(dispatch, /已被指挥官面板终止/)
  assert.equal(spawned, false)
  const after = await hit(handler, { url: '/conductor/state', headers: { host: HOST } })
  assert.equal(after.json.active.length, 0)
  assert.equal(after.json.history[0].status, 'cancelled')
})

test('a subprocess rejection mentioning exitCode settles the panel record', async () => {
  let tool, handler
  apply({
    tools: { register(value) { tool = value } },
    get: () => ({ spawn: () => ({ done: Promise.reject(new Error('exitCode unavailable')) }) }),
    inject(_deps, callback) {
      callback({
        effect(effect) { effect() },
        connection,
        webServer: { register(route) { handler = route.handler; return () => {} } },
      })
    },
  })
  await assert.rejects(tool.execute({ agent: 'codex', task: 'inspect' }, {}), /exitCode unavailable/)
  const after = await hit(handler, { url: '/conductor/state', headers: { host: HOST } })
  assert.equal(after.json.active.length, 0)
  assert.equal(after.json.history[0].status, 'failed')
})

test('legacy settings migrate and completed history survives a restart with a bounded summary', async () => {
  const previous = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'conductor-restart-'))
  process.env.DSH_HOME = home
  try {
    writeFileSync(join(home, 'conductor-crew.json'), JSON.stringify({ historyLimit: 2 }))
    function start() {
      let tool, handler
      apply({
        tools: { register(value) { tool = value } },
        get: () => ({ spawn: () => ({ done: Promise.resolve({ exitCode: 0 }) }) }),
        inject(_deps, callback) {
          callback({ connection, effect(effect) { effect() }, webServer: { register(route) { handler = route.handler; return () => {} } } })
        },
      })
      return { tool, handler }
    }
    const first = start()
    for (const task of ['first', 'second', 'third']) {
      await first.tool.execute({ agent: 'codex', task }, {})
    }
    const saved = JSON.parse(readFileSync(join(home, 'conductor-crew.json'), 'utf8'))
    assert.equal(saved.historyLimit, 2)
    assert.deepEqual(saved.history.map((run) => run.taskPreview), ['third', 'second'])
    assert.equal(saved.history[0].argv, undefined)
    assert.equal(saved.history[0].stdout, undefined)
    const restarted = start()
    let snapshot = await hit(restarted.handler, { url: '/conductor/state', headers: { host: HOST } })
    assert.deepEqual(snapshot.json.history.map((run) => run.taskPreview), ['third', 'second'])
    assert.equal(snapshot.json.active.length, 0)
    assert.deepEqual(snapshot.json.events.map((event) => [event.runId, event.taskPreview, event.type]), [
      ['crew-002', 'second', 'done'], ['crew-003', 'third', 'done'],
    ])
    await restarted.tool.execute({ agent: 'codex', task: 'after restart' }, {})
    snapshot = await hit(restarted.handler, { url: '/conductor/state', headers: { host: HOST } })
    assert.deepEqual(snapshot.json.history.map((run) => run.id), ['crew-004', 'crew-003'])
  } finally {
    process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
})

test('settings change is persisted once when the store owns persistence', async () => {
  let writes = 0
  const store = createRunStore({ onHistoryChange: () => { writes += 1 } })
  const handler = createConductorHandler({ connection, store, persistSettings: null })
  const response = await hit(handler, {
    method: 'POST', url: '/conductor/settings', headers: { host: HOST },
    body: JSON.stringify({ historyLimit: 8 }),
  })
  assert.equal(response.status, 200)
  assert.equal(writes, 1)
})

test('POST /conductor/settings validates and persists the retention limit', async () => {
  const { store, handler } = makeHandler()
  const previous = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'conductor-home-'))
  process.env.DSH_HOME = home
  try {
    const saved = await hit(handler, {
      method: 'POST',
      url: '/conductor/settings',
      headers: { host: HOST, 'content-type': 'application/json' },
      body: JSON.stringify({ historyLimit: 7 }),
    })
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.json, { ok: true, settings: { historyLimit: 7 } })
    assert.equal(store.getHistoryLimit(), 7)
    const persisted = JSON.parse(readFileSync(join(home, 'conductor-crew.json'), 'utf8'))
    assert.equal(persisted.historyLimit, 7)

    const invalid = await hit(handler, {
      method: 'POST',
      url: '/conductor/settings',
      headers: { host: HOST },
      body: JSON.stringify({ historyLimit: 0 }),
    })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.json.ok, false)
    assert.match(invalid.json.message, /保留条数/)

    const broken = await hit(handler, {
      method: 'POST',
      url: '/conductor/settings',
      headers: { host: HOST },
      body: 'not json',
    })
    assert.equal(broken.status, 400)
    assert.equal(store.getHistoryLimit(), 7)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
})

test('unknown /conductor routes return 404 JSON', async () => {
  const { handler } = makeHandler()
  const response = await hit(handler, { url: '/conductor/nope', headers: { host: HOST } })
  assert.equal(response.status, 404)
  assert.equal(response.json.ok, false)
})

test('availability resolves binaries without executing them or asserting authentication', async () => {
  let spawned = 0
  const calls = []
  const probeAgents = [
    { id: 'present', name: 'Present', argv: ['present-cli'], install: 'install present' },
    { id: 'missing', name: 'Missing', argv: ['missing-cli'], install: 'install missing' },
    { id: 'broken', name: 'Broken', argv: ['broken-cli'], install: 'install broken' },
    { id: 'shim', name: 'Shim', argv: ['shim-cli'], install: 'install shim' },
  ]
  const subprocess = {
    async resolveExecutable(cmd) {
      calls.push(cmd)
      if (cmd === 'missing-cli') throw new Error('executable not found on PATH')
      if (cmd === 'broken-cli') throw new Error('service unavailable')
      return cmd === 'shim-cli' ? 'C:\\bin\\shim.cmd' : 'C:\\bin\\present.exe'
    },
    spawn() { spawned++; throw new Error('must not execute') },
  }
  const handler = createConductorHandler({ connection, store: createRunStore(), probeAgents, getSubprocess: () => subprocess, platform: 'win32' })
  const response = await hit(handler, { url: '/conductor/availability', headers: { host: HOST } })
  assert.equal(response.status, 200)
  assert.deepEqual(response.json.agents.map((a) => a.status), ['available', 'missing', 'unknown', 'unsupported'])
  assert.ok(response.json.agents.every((a) => a.authentication === 'unknown'))
  assert.ok(!JSON.stringify(response.json).includes('C:\\\\bin'), 'local executable paths are not exposed')
  assert.equal(spawned, 0)
  assert.equal(calls.length, 4)
  calls.length = 0
  const one = await hit(handler, { url: '/conductor/availability?id=present', headers: { host: HOST } })
  assert.deepEqual(one.json.agents.map((a) => a.id), ['present'])
  assert.deepEqual(calls, ['present-cli'])
  assert.equal((await hit(handler, { url: '/conductor/availability?id=invalid', headers: { host: HOST } })).status, 404)
  assert.equal((await hit(handler, { url: '/conductor/availability', headers: { host: HOST, origin: 'https://evil.example' } })).status, 403)
})

test('availability reports unknown when the host resolver is absent or inconclusive', async () => {
  const probeAgents = [{ id: 'codex', name: 'Codex', argv: ['codex'], install: 'install codex' }]
  for (const getSubprocess of [() => null, () => ({ resolveExecutable: async () => '' }), () => { throw new Error('host down') }]) {
    const handler = createConductorHandler({ connection, store: createRunStore(), probeAgents, getSubprocess })
    const result = await hit(handler, { url: '/conductor/availability', headers: { host: HOST } })
    assert.equal(result.json.agents[0].status, 'unknown')
  }
})

function makeGroupHandler(overrides = {}) {
  const groups = createGroupStore({ now: () => 1_000 })
  const leadCalls = []
  const lead = {
    deliver: async (sessionId, text) => {
      leadCalls.push({ sessionId, text })
      return { ok: true, code: 'DELIVERED', messageId: 'msg-x', message: '已送达主管。' }
    },
    status: () => ({ online: true }),
  }
  let n = 0
  const bots = {
    createBot: async (options) => ({
      ok: true, code: 'CREATED', sessionId: `sess-${++n}`,
      provider: options.provider ?? '', model: options.model ?? '', message: 'Bot 已创建。',
    }),
  }
  const handler = createConductorHandler({ connection, store: createRunStore(), groups, lead, bots, ...overrides })
  return { groups, handler, leadCalls, bots }
}

async function createGroup(handler, extra = {}) {
  const created = await hit(handler, {
    method: 'POST', url: '/conductor/group/create', headers: { host: HOST },
    body: JSON.stringify({ title: '联调测试', leadSessionId: 'sess-lead', members: [{ name: 'Codex', kind: 'cli', role: '查成因' }], ...extra }),
  })
  return { status: created.status, json: created.json, id: created.json?.group?.id }
}

test('group routes are unavailable without a group store', async () => {
  const { handler } = makeHandler()
  assert.equal((await hit(handler, { url: '/conductor/groups', headers: { host: HOST } })).status, 503)
  assert.equal((await hit(handler, { method: 'POST', url: '/conductor/group/create', headers: { host: HOST }, body: '{}' })).status, 503)
})

test('creates a group, lists it, and serves it by id', async () => {
  const { handler } = makeGroupHandler()
  const created = await createGroup(handler)
  assert.equal(created.status, 200)
  assert.equal(created.json.group.leadSessionId, 'sess-lead')
  const list = await hit(handler, { url: '/conductor/groups', headers: { host: HOST } })
  assert.equal(list.json.groups.length, 1)
  assert.equal(list.json.groups[0].id, created.id)
  assert.equal(list.json.groups[0].memberCount, 1)
  const one = await hit(handler, { url: `/conductor/group?id=${created.id}`, headers: { host: HOST } })
  assert.equal(one.status, 200)
  assert.equal(one.json.group.members[0].name, 'Codex')
  assert.equal((await hit(handler, { url: '/conductor/group?id=g-999', headers: { host: HOST } })).status, 404)
})

test('posting a message records it and delivers to the lead session', async () => {
  const { handler, leadCalls } = makeGroupHandler()
  const { id } = await createGroup(handler)
  const sent = await hit(handler, {
    method: 'POST', url: '/conductor/group/message', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, text: '各位报个到' }),
  })
  assert.equal(sent.status, 200)
  assert.equal(sent.json.message.author, 'user')
  assert.equal(sent.json.delivery.code, 'DELIVERED')
  assert.deepEqual(leadCalls, [{ sessionId: 'sess-lead', text: '各位报个到' }])

  const view = await hit(handler, { url: `/conductor/group?id=${id}`, headers: { host: HOST } })
  assert.equal(view.json.group.messages.at(-1).text, '各位报个到')
})

test('a bot joins the group with its session id and a system message', async () => {
  const { handler } = makeGroupHandler()
  const { id } = await createGroup(handler)
  const bot = await hit(handler, {
    method: 'POST', url: '/conductor/bot', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, name: '千问', role: '文员', provider: 'p', model: 'm' }),
  })
  assert.equal(bot.status, 200)
  assert.equal(bot.json.sessionId, 'sess-1')
  assert.equal(bot.json.member.kind, 'native')
  assert.equal(bot.json.member.sessionId, 'sess-1')

  const view = await hit(handler, { url: `/conductor/group?id=${id}`, headers: { host: HOST } })
  const joined = view.json.group.members.find((m) => m.name === '千问')
  assert.equal(joined.sessionId, 'sess-1')
  assert.equal(view.json.group.messages.at(-1).kind, 'system')
})

test('a failed bot creation does not add a member', async () => {
  const { handler } = makeGroupHandler({
    bots: { createBot: async () => ({ ok: false, code: 'NO_AGENTS', message: '宿主没有 agents 服务' }) },
  })
  const { id } = await createGroup(handler)
  const bot = await hit(handler, {
    method: 'POST', url: '/conductor/bot', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, name: '千问' }),
  })
  assert.equal(bot.status, 400)
  assert.equal(bot.json.code, 'NO_AGENTS')
  const view = await hit(handler, { url: `/conductor/group?id=${id}`, headers: { host: HOST } })
  assert.equal(view.json.group.members.length, 1)
})

test('task cards are created and advanced through the group route', async () => {
  const { handler } = makeGroupHandler()
  const { id } = await createGroup(handler)
  const created = await hit(handler, {
    method: 'POST', url: '/conductor/group/task', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, task: { title: '查成因', assignee: 'm-001' } }),
  })
  assert.equal(created.status, 200)
  assert.equal(created.json.task.status, 'queued')
  const advanced = await hit(handler, {
    method: 'POST', url: '/conductor/group/task', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, action: 'update', taskId: created.json.task.id, patch: { status: 'running' } }),
  })
  assert.equal(advanced.json.task.status, 'running')
  const illegal = await hit(handler, {
    method: 'POST', url: '/conductor/group/task', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, action: 'update', taskId: created.json.task.id, patch: { status: 'done' } }),
  })
  assert.equal(illegal.status, 400)
})

test('removing a group makes it unavailable', async () => {
  const { handler } = makeGroupHandler()
  const { id } = await createGroup(handler)
  const removed = await hit(handler, {
    method: 'POST', url: '/conductor/group/remove', headers: { host: HOST },
    body: JSON.stringify({ groupId: id }),
  })
  assert.equal(removed.status, 200)
  assert.equal((await hit(handler, { url: `/conductor/group?id=${id}`, headers: { host: HOST } })).status, 404)
})

test('@mention routes to that member and @所有人 broadcasts', async () => {
  const { handler, leadCalls } = makeGroupHandler()
  const created = await createGroup(handler, { members: [] })
  const id = created.id
  await hit(handler, { method: 'POST', url: '/conductor/bot', headers: { host: HOST }, body: JSON.stringify({ groupId: id, name: '千问' }) })
  await hit(handler, { method: 'POST', url: '/conductor/bot', headers: { host: HOST }, body: JSON.stringify({ groupId: id, name: 'Codex' }) })

  await hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text: '@千问 查一下' }) })
  assert.deepEqual(leadCalls, [{ sessionId: 'sess-1', text: '@千问 查一下' }])

  await hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text: '@所有人 报个到' }) })
  assert.deepEqual(leadCalls.slice(1).map((call) => call.sessionId), ['sess-1', 'sess-2'])

  leadCalls.length = 0
  await hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text: '@所有人' }) })
  assert.deepEqual(leadCalls.map(call => call.sessionId), ['sess-1', 'sess-2'])
  const unknown = await hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text: '@不在群里 你好' }) })
  assert.equal(unknown.json.delivery.ok, false)
  assert.equal(leadCalls.length, 2)
  await hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text: '各位好' }) })
  assert.equal(leadCalls.at(-1).sessionId, 'sess-lead')
})

test('creating a group without a lead hires one for the conversation', async () => {
  const { handler } = makeGroupHandler()
  const created = await hit(handler, {
    method: 'POST', url: '/conductor/group/create', headers: { host: HOST },
    body: JSON.stringify({ title: '自动主管', members: [] }),
  })
  assert.equal(created.status, 200)
  assert.equal(created.json.group.leadSessionId, 'sess-1')
  const view = await hit(handler, { url: `/conductor/group?id=${created.json.group.id}`, headers: { host: HOST } })
  assert.equal(view.json.group.messages[0].kind, 'system')
})

test('catalog serves models and the current selection', async () => {
  const catalog = async () => ({
    providers: [{ id: 'deepseek-official', name: 'DeepSeek' }],
    models: [{ provider: 'deepseek-official', id: 'deepseek-v4.1-flash', name: 'V4.1 Flash' }],
    current: { provider: 'deepseek-official', model: 'deepseek-v4.1-flash' },
  })
  const handler = createConductorHandler({ connection, store: createRunStore(), catalog })
  const response = await hit(handler, { url: '/conductor/catalog', headers: { host: HOST } })
  assert.equal(response.status, 200)
  assert.equal(response.json.models[0].id, 'deepseek-v4.1-flash')
  assert.equal(response.json.current.model, 'deepseek-v4.1-flash')
})

test('bot creation keeps the DSH Agent and forwards the chosen model', async () => {
  let seen = null
  const { handler } = makeGroupHandler({
    bots: {
      createBot: async (options) => {
        seen = options
        return { ok: true, code: 'CREATED', sessionId: 'sess-9' }
      },
    },
  })
  const { id } = await createGroup(handler)
  const response = await hit(handler, {
    method: 'POST', url: '/conductor/bot', headers: { host: HOST },
    body: JSON.stringify({ groupId: id, name: '千问', preset: 'crew-writer', provider: 'deepseek-official', model: 'deepseek-v4.1-flash' }),
  })
  assert.equal(response.status, 200)
  assert.equal(seen.preset, undefined)
  assert.equal(seen.provider, 'deepseek-official')
  assert.equal(seen.model, 'deepseek-v4.1-flash')
})

test('a failed lead creation leaves no empty group', async () => {
  const { handler, groups } = makeGroupHandler({ bots: {
    createBot: async () => ({ ok: false, code: 'MODEL_UNAVAILABLE', message: '模型不可用' }),
  } })
  const result = await hit(handler, { method: 'POST', url: '/conductor/group/create', headers: { host: HOST }, body: '{}' })
  assert.equal(result.status, 400)
  assert.equal(result.json.code, 'MODEL_UNAVAILABLE')
  assert.equal(groups.snapshot().groups.length, 0)
})

test('inline mentions route once per named member, including names with spaces', async () => {
  const { handler, leadCalls } = makeGroupHandler()
  const { id } = await createGroup(handler, { members: [
    { name: '小 A', sessionId: 'a' }, { name: 'Pro鱼', sessionId: 'b' },
  ] })
  const send = text => hit(handler, { method: 'POST', url: '/conductor/group/message', headers: { host: HOST }, body: JSON.stringify({ groupId: id, text }) })
  await send('请 @小 A 和 @Pro鱼，各自确认。@小 A')
  assert.deepEqual(leadCalls.map(call => call.sessionId), ['a', 'b'])
  await send('邮箱 test@Pro鱼.com')
  assert.equal(leadCalls.at(-1).sessionId, 'sess-lead')
})

test('choosing the first portrait for a later member survives reloading the group store', async () => {
  const { handler, groups } = makeGroupHandler()
  const { id } = await createGroup(handler, { members: [{ name: '甲' }, { name: '乙' }] })
  const memberId = groups.getGroup(id).group.members[1].id
  const change = avatarIndex => hit(handler, { method: 'POST', url: '/conductor/group/avatar', headers: { host: HOST }, body: JSON.stringify({ groupId: id, memberId, avatarIndex }) })
  assert.equal((await change(120)).status, 400)
  assert.equal((await change(0)).json.member.avatarChosen, true)
  const restored = createGroupStore({ state: groups.exportState() }).getGroup(id).group.members[1]
  assert.equal(restored.avatarIndex, 0)
  assert.equal(restored.avatarChosen, true)
})

test('workspace and group state belongs to the host owner', async () => {
  const { handler } = makeHandler()
  const response = await hit(handler, { method: 'GET', url: '/conductor/groups', headers: { host: HOST }, peer: { principal: { kind: 'guest' } } })
  assert.equal(response.status, 403)
})

test('the desktop catalog follows DSH modelController and still supports older session controllers', async () => {
  let handler
  const current = { provider: 'opencode-go', model: 'deepseek-v4.1-flash' }
  const groups = [{ id: current.provider, models: [{ id: current.model, name: 'DeepSeek V4.1 Flash' }] }]
  const services = {
    modelController: { async catalog() { return { default: current, groups, failures: [] } } },
    sessionController: {},
  }
  apply({
    tools: { register() {} },
    get: name => services[name],
    inject(_deps, callback) {
      callback({ connection, effect(effect) { effect() },
        webServer: { register(route) { handler = route.handler; return () => {} } } })
    },
  })
  const catalog = () => hit(handler, { url: '/conductor/catalog', headers: { host: HOST } })
  const modern = await catalog()
  assert.equal(modern.status, 200)
  assert.deepEqual(modern.json.current, current)
  assert.equal(modern.json.models[0].name, groups[0].models[0].name)
  services.sessionController.modelCatalog = services.modelController.catalog
  services.modelController.catalog = async () => { throw Error('temporarily unavailable') }
  assert.equal((await catalog()).status, 500, 'do not hide a live service failure with stale data')
  delete services.modelController
  assert.deepEqual((await catalog()).json, modern.json)
  delete services.sessionController
  assert.equal((await catalog()).status, 500)
})

test('availability recognizes non-executable program locations reported by the desktop host', async () => {
  const handler = createConductorHandler({ connection, store: createRunStore(),
    probeAgents: [{ id: 'local', argv: ['program'] }],
    getSubprocess: () => ({ resolveExecutable() { throw Error('program is not an executable file') } }),
  })
  const response = await hit(handler, { url: '/conductor/availability', headers: { host: HOST } })
  assert.equal(response.json.agents[0].status, 'missing')
})

test('a Codex retry decision cannot consume a ticket after the owner session expires while reading the body', async () => {
  const session = new AbortController()
  let calls = 0
  const handler = createConductorHandler({
    connection: { admit: () => ({ peer: { ...owner, signal: session.signal } }) },
    native: { command() { calls++ } },
  })
  const req = makeReq({ method: 'POST', url: '/conductor/native/codex-folder-decision', headers: { host: HOST } })
  req[Symbol.asyncIterator] = async function* () {
    yield Buffer.from('{"decision":')
    session.abort()
    yield Buffer.from('"allow-once"}')
  }
  const res = makeRes()
  await handler(req, res, owner)
  assert.equal(res.statusCode, 401)
  assert.equal(calls, 0)
})
