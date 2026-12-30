import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { createAssistantTrial } from '../conductor-trial.js'
import { createNativeGroups } from '../conductor-native.js'

const ids = { botId: 'bot', connectionId: 'saved' }
const send = (preview, extra) => ({ ...ids, trialId: preview.trialId, confirmed: true, ...extra })

function subprocess(reply = '收到', { error = '', exitCode = 0, signal, done } = {}) {
  const calls = []
  const host = {
    async resolveExecutable(name) { return '/example/' + name },
    spawn({ argv, cwd }) {
      const call = { argv, cwd, files: readdirSync(cwd), terminated: false }
      calls.push(call)
      const stdout = new PassThrough()
      const stderr = new PassThrough()
      return {
        stdout, stderr, terminate() { call.terminated = true },
        stdin: { end() { stdout.end(reply); stderr.end(error) } },
        done: done || Promise.resolve({ exitCode, signal }),
      }
    },
  }
  const cli = {
    agents: [{ id: 'codex', name: 'Codex' }], timeouts: [30],
    getSubprocess: () => host,
    trialArgv: (conn, text) => [conn.executable || conn.agentId, '-m', conn.model, text],
    run: () => assert.fail('trials never enter ordinary dispatch'),
    probeModels: () => assert.fail('the trial must not launch a second command'),
  }
  return { calls, host, cli }
}

test('assistant trial previews a fixed message and runs only once in an empty directory outside conversations', async t => {
  const root = mkdtempSync(join(tmpdir(), 'trial-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'groups.json')
  const before = JSON.stringify({
    rooms: [], projects: {}, directs: [],
    bots: [{ id: 'bot', kind: 'cli', preference: 'private preference', role: 'private role',
      connectionId: 'saved', cliModel: 'bot-model', nickname: 'private nickname' }],
    cliConnections: [{ id: 'saved', name: 'private name', agentId: 'codex', model: 'default', timeoutMinutes: 30 }],
  })
  writeFileSync(file, before)
  const { cli, calls } = subprocess()
  const native = createNativeGroups({ file, cli })
  const preview = await native.command('assistant-trial-preview', ids)
  assert.equal(preview.status, 'ready')
  assert.match(preview.prompt, /收到/)
  assert.equal(calls.length, 0)
  const run = data => native.command('assistant-trial', data)
  assert.deepEqual(await run(send(preview, { confirmed: false })), { status: 'confirmation' })
  assert.deepEqual(await run(send(preview, { task: 'custom' })), { status: 'confirmation' })
  assert.equal(calls.length, 0)
  assert.deepEqual(await run(send(preview)), { status: 'success' })
  assert.deepEqual(await run(send(preview)), { status: 'stale' })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].argv, ['/example/codex', '-m', 'bot-model', preview.prompt])
  assert.doesNotMatch(JSON.stringify([preview, calls[0].argv]), /private/)
  assert.deepEqual(calls[0].files, [])
  assert.equal(existsSync(calls[0].cwd), false)
  assert.equal(readFileSync(file, 'utf8'), before)
})

function fixture(options = {}) {
  const { reply, agentId = 'codex', ...settings } = options
  const { host, calls, cli } = subprocess(reply, settings)
  if (agentId !== 'codex') cli.agents.push({ id: agentId, name: agentId })
  const profile = { id: 'bot', kind: 'cli', connectionId: 'saved', cliModel: 'm' }
  const connection = { id: 'saved', agentId, model: 'm' }
  const trial = createAssistantTrial({
    botOf: id => id === profile.id ? profile : undefined,
    connectionOf: id => id === connection.id ? connection : undefined,
    cliAgent: id => cli.agents.find(agent => agent.id === id),
    cli, resolveEffectiveCliConnection: async c => ({ ...c }),
    timeoutMs: settings.timeoutMs, now: settings.now, platform: settings.platform,
  })
  const preview = (extra, signal) => trial.preview({ ...ids, ...extra }, signal)
  const run = (ticket = preview(), signal) => trial.send(send(ticket), signal)
  return { host, calls, profile, connection, preview, run }
}

test('preview is scoped to an existing CLI Bot, single-use and expires without writing a session', async () => {
  let now = 0
  const f = fixture({ now: () => now })
  assert.equal(f.preview({ botId: 'other' }).status, 'stale')
  assert.equal(f.preview({ connectionId: 'other' }).status, 'stale')
  assert.equal(f.preview({ task: 'custom' }).status, 'confirmation')
  assert.equal(f.preview({}, AbortSignal.abort()).status, 'cancelled')
  const old = f.preview()
  now += 10 * 60_000
  assert.deepEqual(await f.run(old), { status: 'stale' })
  const ticket = f.preview()
  f.profile.cliModel = 'another'
  assert.deepEqual(await f.run(ticket), { status: 'stale' })
  f.profile.kind = 'model'
  assert.equal(f.preview().status, 'stale')
  assert.equal(f.calls.length, 0)
})

test('an English preview and reply agree even when the sender omits the locale', async () => {
  const f = fixture({ reply: '\x1b[32mReceived.\x1b[0m\n' })
  const ticket = f.preview({ lang: 'en' })
  assert.match(ticket.prompt, /Received/)
  assert.deepEqual(await f.run(ticket), { status: 'success' })
  assert.equal(f.calls[0].argv.at(-1), ticket.prompt)
})

test('rejects stale binding after an async executable lookup, cancellation and unsupported launchers', async () => {
  const f = fixture()
  f.host.resolveExecutable = async () => {
    f.connection.executable = '/edited'
    return '/old'
  }
  assert.deepEqual(await f.run(), { status: 'stale' })
  assert.deepEqual(await f.run(f.preview(), AbortSignal.abort()), { status: 'cancelled' })
  f.host.resolveExecutable = async () => null
  assert.deepEqual(await f.run(), { status: 'missing' })
  f.host.resolveExecutable = async () => { throw Error('not found on PATH') }
  assert.deepEqual(await f.run(), { status: 'missing' })
  assert.equal(f.calls.length, 0)
  const win = fixture({ platform: 'win32' })
  win.host.resolveExecutable = async () => 'C:\\bin\\codex.CMD'
  assert.deepEqual(await win.run(), { status: 'unsupported' })
  assert.equal(win.calls.length, 0)
})

test('a duplicate or second confirmation cannot dispatch concurrently, and cancellation kills the process', async () => {
  const pending = Promise.withResolvers()
  const f = fixture({ done: pending.promise })
  const controller = new AbortController()
  const ticket = f.preview()
  const running = f.run(ticket, controller.signal)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.calls.length, 1)
  assert.equal(f.preview().status, 'busy')
  assert.notEqual((await f.run(ticket)).status, 'success')
  controller.abort()
  assert.deepEqual(await running, { status: 'cancelled' })
  assert.equal(f.calls[0].terminated, true)
  assert.equal(existsSync(f.calls[0].cwd), false)
  pending.resolve({ exitCode: 0 })
  assert.equal(f.calls.length, 1)
})

test('the trial deadline also covers resolution and never allows a late launch', async () => {
  const lookup = Promise.withResolvers()
  const f = fixture({ timeoutMs: 20 })
  f.host.resolveExecutable = () => lookup.promise
  assert.deepEqual(await f.run(), { status: 'timeout' })
  lookup.resolve('/late')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.calls.length, 0)
  const running = fixture({ done: new Promise(() => {}), timeoutMs: 20 })
  assert.deepEqual(await running.run(), { status: 'timeout' })
  assert.equal(running.calls[0].terminated, true)
  assert.equal(existsSync(running.calls[0].cwd), false)
})

const mcpNotice = 'codex_mcp_server_startup: MCP server example: authentication required. Sign in to the MCP server.'

test('a successful Codex trial is independent of optional MCP server sign-in', async () => {
  const error = '\x1b[33m' + mcpNotice + '\x1b[0m\r\n'
  assert.deepEqual(await fixture({ error }).run(), { status: 'success' })
  const en = fixture({ reply: 'Received.', error: 'ERROR rmcp::transport::worker: Auth required' })
  assert.deepEqual(await en.run(en.preview({ lang: 'en' })), { status: 'success' })
})

test('a Codex MCP warning cannot hide a separate CLI failure or bypass the reply check', async () => {
  for (const [message, status] of [
    ['401 Unauthorized', 'login'], ['quota exceeded', 'quota'], ['ETIMEDOUT', 'timeout'],
  ]) {
    const f = fixture({ error: mcpNotice + '\n' + message })
    assert.deepEqual(await f.run(), { status })
  }
  for (const options of [
    { exitCode: 1 }, { signal: 'SIGTERM' }, { reply: '' }, { reply: '收到\nextra' },
    { reply: '收到' + ' '.repeat(5000) },
  ]) {
    assert.notEqual((await fixture({ ...options, error: mcpNotice }).run()).status, 'success')
  }
  assert.deepEqual(await fixture({ agentId: 'opencode', error: mcpNotice }).run(), { status: 'login' })
})

test('only exact acknowledgements from a successful CLI count, output and diagnostics stay local', async () => {
  for (const [reply, error, exitCode, status, signal] of [
    ['收到。', '', 0, 'success'],
    ['收到', 'Using saved login. Quota remaining: 75%.', 0, 'success'],
    ['收到', 'private data', 1, 'failed'],
    ['收到', '', 0, 'failed', 'SIGTERM'],
    ['收到', '401 Unauthorized: private data', 0, 'login'],
    ['你好，请只回复「收到」。', '', 0, 'unexpected'],
    ['收到\nprivate data', '', 0, 'unexpected'],
    ['', 'private data', 0, 'empty'],
    ['', 'not logged in: private data', 1, 'login'],
    ['', '401 Invalid API key: private data', 1, 'login'],
    ['', 'Free usage limit reached. private data', 1, 'quota'],
    ['余额不足', '', 0, 'quota'],
    ['', 'credit balance is too low', 1, 'quota'],
    ['', 'authentication_error: private data', 1, 'login'],
    ['', 'private data'.repeat(1000) + ' authentication failed', 1, 'login'],
    ['收到', '', null, 'failed'],
    ['收到' + ' '.repeat(10000) + 'private data', '', 0, 'unexpected'],
  ]) {
    const f = fixture({ reply, error, exitCode, signal })
    assert.deepEqual(await f.run(), { status }, status)
    assert.equal(existsSync(f.calls[0].cwd), false)
  }
  const f = fixture()
  f.host.spawn = () => { throw Error('ENOENT: private data') }
  assert.deepEqual(await f.run(), { status: 'missing' })
  f.host.spawn = () => { throw Object.assign(Error('private data'), { code: 'ENOENT' }) }
  assert.deepEqual(await f.run(), { status: 'missing' })
})


test('the HTTP trial requires both owner checks, aborts on logout, and saves no run history', async t => {
  const root = mkdtempSync(join(tmpdir(), 'trial-http-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(root, { recursive: true, force: true })
  })
  const file = join(root, 'conductor-native.json')
  const before = JSON.stringify({
    rooms: [], projects: {}, directs: [],
    bots: [
      { id: 'bot', kind: 'cli', connectionId: 'saved' },
      { id: 'second', kind: 'cli', connectionId: 'second-cli', cliModel: 'bot-model' },
    ],
    cliConnections: [
      { id: 'saved', name: 'Copilot', agentId: 'copilot', timeoutMinutes: 30 },
      { id: 'second-cli', agentId: 'codex', executable: 'custom-codex', model: 'default', timeoutMinutes: 30 },
    ],
  })
  writeFileSync(file, before)
  const { apply } = await import('../index.js')
  const owner = { principal: { kind: 'owner' } }
  const guest = { principal: { kind: 'guest' } }
  let admitted = owner, handler
  let service = subprocess()
  apply({
    get: key => key === 'subprocess' ? service.host : undefined,
    tools: { register() {} },
    inject(_deps, cb) {
      cb({
        connection: { admit: () => ({ peer: admitted }) },
        effect(fn) { fn() },
        webServer: { register(route) { handler = route.handler; return () => {} } },
      })
    },
  })
  async function post(action, data, peer = owner) {
    const res = Object.assign(new EventEmitter(), {
      writeHead(code) { this.code = code },
      end(body) { this.data = JSON.parse(body) },
    })
    await handler({
      method: 'POST', url: '/conductor/native/' + action, headers: { host: '127.0.0.1:56109' },
      async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(data)) },
    }, res, peer)
    return res
  }
  const preview = (await post('assistant-trial-preview', ids)).data
  const data = send(preview)
  assert.equal((await post('assistant-trial', data, guest)).code, 403)
  admitted = guest
  assert.equal((await post('assistant-trial', data)).code, 403)
  assert.equal(service.calls.length, 0)
  admitted = owner
  assert.deepEqual((await post('assistant-trial', data)).data, { ok: true, status: 'success' })
  assert.deepEqual(service.calls[0].argv, ['/example/copilot', '-p', preview.prompt])

  const codex = { botId: 'second', connectionId: 'second-cli' }
  const check = (await post('assistant-trial-preview', codex)).data
  assert.equal((await post('assistant-trial', send(check, codex))).data.status, 'success')
  assert.deepEqual(service.calls[1].argv, [
    '/example/custom-codex', 'exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '-m', 'bot-model', check.prompt,
  ])

  const pending = Promise.withResolvers()
  service = subprocess('', { done: pending.promise })
  const controller = new AbortController()
  const next = (await post('assistant-trial-preview', ids)).data
  const response = post('assistant-trial', send(next), { ...owner, signal: controller.signal })
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  pending.resolve({ exitCode: 0 })
  assert.deepEqual((await response).data, { ok: true, status: 'cancelled' })
  assert.equal(service.calls[0].terminated, true)
  assert.deepEqual(readdirSync(root), ['conductor-native.json'])
  assert.equal(readFileSync(file, 'utf8'), before)
})
