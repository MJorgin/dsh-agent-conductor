// Regression tests for the conductor_dispatch output buffer + host integration.
//
// Bug (issue #3): the stdout handler stopped appending at 2 × MAX_OUTPUT_CHARS,
// so a long CLI transcript was truncated to its first ~40k characters before
// clipping. Since agent CLIs print their final answer last, the "tail" of the
// clipped result was the middle of the real output — the answer was lost.
//
// The fix keeps the first MAX_OUTPUT_CHARS characters, a rolling window of the
// true last characters, and the real total length. These tests stream a long
// transcript through both the bundle handler (index.js) and the dynamic-plugin
// handler (conductor-dynamic.js) with a fake subprocess service.

import assert from 'node:assert/strict'
import { EventEmitter, getEventListeners } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const testHome = mkdtempSync(join(tmpdir(), 'conductor-output-'))
process.env.DSH_HOME = testHome
after(() => rmSync(testHome, { recursive: true, force: true }))
const MAX_OUTPUT_CHARS = 20_000
const HEAD_CHARS = Math.floor(MAX_OUTPUT_CHARS * 0.7)
const TAIL_CHARS = Math.floor(MAX_OUTPUT_CHARS * 0.25)
const LOADERS = [
  ['bundle', () => loadIndexTool()],
  ['dynamic plugin', () => loadDynamicTool()],
]

const indexModule = await import(pathToFileURL(join(ROOT, 'index.js')).href)

function chunkify(text, size = 4096) {
  const chunks = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}

/** Minimal stand-in for the host `subprocess` service. */
function fakeSubprocess(chunks, { exitCode = 0, signal = null, stderr = '', resolveExecutable } = {}) {
  const service = {
    spawn(spec) {
      service.spec = spec
      const stdout = new EventEmitter()
      const stderrStream = new EventEmitter()
      let resolveDone
      const done = new Promise((resolve) => { resolveDone = resolve })
      const child = {
        stdout,
        stderr: stderrStream,
        stdin: { end() {} },
        terminate() {},
        done,
      }
      setImmediate(() => {
        for (const chunk of chunks) stdout.emit('data', Buffer.from(chunk))
        if (stderr !== '') stderrStream.emit('data', Buffer.from(stderr))
        resolveDone({ exitCode, signal })
      })
      return child
    },
  }
  if (resolveExecutable !== undefined) {
    service.resolveExecutable = async () => {
      if (resolveExecutable instanceof Error) throw resolveExecutable
      return resolveExecutable
    }
  }
  return service
}

function makeContext() {
  const state = { subprocess: undefined, tool: undefined }
  const ctx = {
    get: (name) => (name === 'subprocess' ? state.subprocess : name === 'approval' ? state.approval : undefined),
    tools: { register(tool) { state.tool = tool } },
  }
  return { state, ctx }
}

function loadIndexTool() {
  const { state, ctx } = makeContext()
  indexModule.apply(ctx)
  assert.ok(state.tool, 'index.js should register conductor_dispatch')
  return { state, tool: state.tool }
}

function loadDynamicTool() {
  const source = readFileSync(join(ROOT, 'conductor-dynamic.js'), 'utf8')
  const harness = {
    defineTool: (tool) => tool,
    registerTool: (_ctx, tool) => { harness.tool = tool },
  }
  // The dynamic plugin ships as a function body that returns the plugin.
  const plugin = new Function('harness', source)(harness)
  const { state, ctx } = makeContext()
  plugin.apply(ctx)
  assert.ok(harness.tool, 'conductor-dynamic.js should register conductor_dispatch')
  return { state, tool: harness.tool }
}

async function dispatch({ state, tool }, payload, opts = {}) {
  state.subprocess = fakeSubprocess(chunkify(payload), opts)
  return tool.execute(
    { agent: 'codex', task: 'review the patch' },
    { agent: {}, signal: undefined },
  )
}

const EXEC = { agent: {}, signal: undefined }

test('native group progress reports spawn and cumulative UTF-8 bytes without stdout or logs', async () => {
  const { state, tool } = loadIndexTool()
  state.subprocess = fakeSubprocess(['你好', '', '🌊'], { stderr: 'private diagnostic' })
  const events = []
  const reply = await tool.execute({ agent: 'codex', task: 'private request' }, EXEC, {
    connection: { agentId: 'codex' },
    onProgress(event) { events.push(event) },
  })
  assert.equal(reply, '你好🌊')
  assert.deepEqual(events.map(({ bytes }) => bytes), [0, 6, 10])
  assert.ok(events.every(event => Number.isSafeInteger(event.at) && Object.keys(event).length === 2))
})

test('a faulty activity observer cannot interrupt a group reply', async () => {
  const { state, tool } = loadIndexTool()
  state.subprocess = fakeSubprocess(['reply'])
  const reply = await tool.execute({ agent: 'codex', task: 'test' }, EXEC, {
    connection: { agentId: 'codex' }, onProgress() { throw Error('stale observer') },
  })
  assert.equal(reply, 'reply')
})

function runTool(loader, payload, opts = {}, args = { agent: 'codex', task: 'review the patch' }) {
  const { state, tool } = loader()
  state.subprocess = fakeSubprocess(chunkify(payload), opts)
  return tool.execute(args, EXEC)
}

const LONG_MARKER = '\nFINAL ANSWER: implementation complete. Tests: 42 passed.'

function longTranscript() {
  return 'HEAD: first line of the transcript\n' + 'x'.repeat(300_000) + LONG_MARKER
}

function assertLongTranscriptPreserved(output, payload) {
  const omitted = payload.length - HEAD_CHARS - TAIL_CHARS
  assert.ok(output.startsWith(payload.slice(0, HEAD_CHARS)), 'head must be kept')
  assert.ok(output.endsWith(payload.slice(-TAIL_CHARS)), 'true tail must be kept')
  assert.ok(output.includes('FINAL ANSWER'), 'the CLI’s final answer must survive')
  assert.ok(output.includes('output truncated'), 'elision marker must be present')
  assert.ok(output.includes(`已省略中间 ${omitted} 字符`), 'omitted count must use the true total')
  assert.ok(output.length <= MAX_OUTPUT_CHARS + 120, `clipped result too long: ${output.length}`)
}

for (const [label, loader] of LOADERS) {
  test(`${label}: dispatch honors the default and both long-task deadlines, returning partial output on timeout`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    for (const [option, minutes] of [[{}, 30], [{ timeoutMinutes: 60 }, 60], [{ timeoutMinutes: 120 }, 120]]) {
      const { state, tool } = loader()
      const stdout = new EventEmitter()
      const stderr = new EventEmitter()
      let terminated = false
      state.subprocess = {
        spawn: () => ({
          stdout, stderr, done: new Promise(() => {}),
          terminate() { terminated = true },
        }),
      }
      assert.ok(tool.timeoutMs > 120 * 60_000)
      const run = tool.execute({ agent: 'codex', task: 't', ...option }, EXEC)
      const rejection = assert.rejects(run, (error) => {
        assert.match(error.message, new RegExp(`超时（${minutes} 分钟）`))
        assert.match(error.message, /partial stdout/)
        assert.match(error.message, /partial stderr/)
        return true
      })
      await new Promise((resolve) => setImmediate(resolve))
      stdout.emit('data', 'partial stdout')
      stderr.emit('data', 'partial stderr')
      t.mock.timers.tick(minutes * 60_000 - 1)
      assert.equal(terminated, false)
      t.mock.timers.tick(1)
      await rejection
      assert.equal(terminated, true)
    }
  })

  test(`${label}: invalid timeout is rejected before dispatch`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess([])
    await assert.rejects(tool.execute({ agent: 'codex', task: 't', timeoutMinutes: 45 }, EXEC), /timeoutMinutes/)
    assert.equal(state.subprocess.spec, undefined)
  })

  test(`${label}: Oh My Pi dry-run and dispatch use print mode with a single prompt argument`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess(['answer'], { resolveExecutable: '/fake/bin/omp' })
    const args = { agent: 'omp', task: 'Review this patch\nand report findings', timeoutMinutes: 60 }
    const plan = await tool.execute({ ...args, dryRun: true }, EXEC)
    assert.match(plan, /Oh My Pi/)
    assert.match(plan, /60 分钟/)
    assert.equal(state.subprocess.spec, undefined)
    assert.equal(await tool.execute(args, EXEC), 'answer')
    assert.deepEqual(state.subprocess.spec.argv, ['/fake/bin/omp', '-p', args.task])
  })

  test(`${label}: cancellation during executable resolution does not start a process`, async () => {
    const { state, tool } = loader()
    const controller = new AbortController()
    let resolveExecutable
    let spawned = false
    state.subprocess = {
      resolveExecutable: () => new Promise((resolve) => { resolveExecutable = resolve }),
      spawn() { spawned = true },
    }
    const result = tool.execute({ agent: 'codex', task: 't' }, { signal: controller.signal })
    controller.abort()
    resolveExecutable('/bin/codex')
    await assert.rejects(result, /已取消/)
    assert.equal(spawned, false)
  })

  test(`${label}: successful dispatch removes its abort listener`, async () => {
    const { state, tool } = loader()
    const controller = new AbortController()
    state.subprocess = fakeSubprocess(['done'])
    await tool.execute({ agent: 'codex', task: 't' }, { signal: controller.signal })
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
  })

  test(`${label}: cancellation of a running process terminates it and rejects`, async () => {
    const { state, tool } = loader()
    const controller = new AbortController()
    let terminated = false
    state.subprocess = {
      spawn() {
        return {
          stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { end() {} },
          terminate() { terminated = true }, done: new Promise(() => {}),
        }
      },
    }
    const result = tool.execute({ agent: 'codex', task: 't' }, { signal: controller.signal })
    // Allow the asynchronous executable-resolution step to complete.
    await new Promise((resolve) => setImmediate(resolve))
    controller.abort()
    await assert.rejects(result, /已取消/)
    assert.equal(terminated, true)
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
  })

  test(`${label}: a process killed by a signal is reported as terminated`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess(chunkify('partial output'), { exitCode: null, signal: 'SIGKILL' })
    await assert.rejects(
      tool.execute({ agent: 'codex', task: 't' }, { agent: {}, signal: undefined }),
      /被信号 SIGKILL 终止/,
    )
  })

  test(`${label}: long output keeps the true tail instead of the middle`, async () => {
    const payload = longTranscript()
    assertLongTranscriptPreserved(await dispatch(loader(), payload), payload)
  })

  test(`${label}: output under the cap is returned in full`, async () => {
    const payload = 'line one\nline two\n' + 'y'.repeat(15_000)
    assert.equal(await dispatch(loader(), payload), payload)
  })

  test(`${label}: output exactly at the cap is not clipped`, async () => {
    const payload = 'z'.repeat(MAX_OUTPUT_CHARS)
    const output = await dispatch(loader(), payload)
    assert.equal(output.length, MAX_OUTPUT_CHARS)
    assert.ok(!output.includes('output truncated'))
  })

  test(`${label}: exit-code errors still surface stderr with huge stdout`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess(chunkify('x'.repeat(200_000)), {
      exitCode: 1,
      stderr: 'boom: not logged in',
    })
    await assert.rejects(
      tool.execute({ agent: 'codex', task: 't' }, EXEC),
      /退出码 1：boom: not logged in/,
    )
  })

  test(`${label}: whitespace-only stderr falls back to stdout in the error`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess(chunkify('REAL STDOUT ERROR: quota exhausted'), {
      exitCode: 3,
      stderr: ' \n\t\n',
    })
    await assert.rejects(
      tool.execute({ agent: 'codex', task: 't' }, EXEC),
      /退出码 3：REAL STDOUT ERROR: quota exhausted/,
    )
  })

  test(`${label}: long stderr keeps the real trailing error`, async () => {
    const { state, tool } = loader()
    const warnings = 'warning: deprecated flag\n'.repeat(1_000)
    state.subprocess = fakeSubprocess(chunkify('x'), {
      exitCode: 2,
      stderr: warnings + 'REAL ERROR: auth expired\n',
    })
    await assert.rejects(tool.execute({ agent: 'codex', task: 't' }, EXEC), (error) => {
      assert.match(error.message, /退出码 2/)
      assert.match(error.message, /REAL ERROR: auth expired/, 'the trailing error must survive')
      assert.match(error.message, /…/, 'long diagnostics are elided in the middle')
      return true
    })
  })

  test(`${label}: host-resolved executable is used for spawn`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess(chunkify('done'), {
      resolveExecutable: '/opt/shims/claude-code',
    })
    const output = await tool.execute({ agent: 'claude-code', task: 'hello' }, EXEC)
    assert.equal(output, 'done')
    assert.equal(state.subprocess.spec.argv[0], '/opt/shims/claude-code')
    assert.equal(state.subprocess.spec.argv[1], '-p')
  })

  test(`${label}: dry-run previews the host-resolved executable`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess([], { resolveExecutable: '/opt/shims/claude-code' })
    const preview = await tool.execute(
      { agent: 'claude-code', task: 'hello', dryRun: true },
      EXEC,
    )
    assert.ok(preview.includes('/opt/shims/claude-code'), preview)
  })

  test(`${label}: unresolved executable reports the install hint`, async () => {
    const { state, tool } = loader()
    state.subprocess = fakeSubprocess([], { resolveExecutable: new Error('not found on PATH') })
    await assert.rejects(
      tool.execute({ agent: 'codex', task: 't' }, EXEC),
      /Codex 未安装（或不在 PATH）/,
    )
  })

  test(`${label}: CONDUCTOR_CODEX_MODEL is inserted before the task`, async () => {
    const previous = process.env.CONDUCTOR_CODEX_MODEL
    process.env.CONDUCTOR_CODEX_MODEL = 'gpt-5-codex'
    try {
      const { state, tool } = loader()
      state.subprocess = fakeSubprocess(chunkify('done'))
      await tool.execute({ agent: 'codex', task: 'do the thing' }, EXEC)
      assert.deepEqual(
        state.subprocess.spec.argv.slice(0, 5),
        ['codex', 'exec', '-m', 'gpt-5-codex', 'do the thing'],
      )
    } finally {
      if (previous === undefined) delete process.env.CONDUCTOR_CODEX_MODEL
      else process.env.CONDUCTOR_CODEX_MODEL = previous
    }
  })

  test(`${label}: clipping never splits a surrogate pair`, async () => {
    const emoji = '😀'
    const payload = 'a'.repeat(HEAD_CHARS - 1) + emoji
      + 'b'.repeat(200_000)
      + emoji + 'c'.repeat(TAIL_CHARS - 1)
    const output = await dispatch(loader(), payload)
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(output), 'no lone high surrogate')
    assert.ok(!/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(output), 'no lone low surrogate')
    assert.ok(output.endsWith(payload.slice(-(TAIL_CHARS - 1))), 'tail after the dropped half is kept')
  })
}

const refusal = 'Not inside a trusted directory and --skip-git-repo-check was not specified.'
for (const [name, loader] of LOADERS) {
  test(name + ' retries a Codex startup refusal once, with explicit host approval for the exact folder', async () => {
    const { state, tool } = loader()
    const exec = { callId: 'case-42', agent: { session: { header: { cwd: testHome } } } }
    const attempts = []
    const previous = process.env.CONDUCTOR_CODEX_MODEL
    process.env.CONDUCTOR_CODEX_MODEL = 'model-42'
    try {
      state.subprocess = {
        spawn(spec) {
          attempts.push(spec.argv)
          const fail = attempts.length === 1
          return fakeSubprocess(fail ? [] : ['OK'], fail ? { exitCode: 1, stderr: 'Reading input\n' + refusal + '\r\n' } : {}).spawn(spec)
        },
      }
      let approved = 0
      state.approval = { request(payload) {
        approved++
        assert.equal(payload.callId, exec.callId)
        assert.ok(payload.reason.includes(realpathSync(testHome)))
        return 'allowed-once'
      } }
      const args = { agent: 'codex', task: 'task 42', confirmedCodexCwd: testHome }
      const plan = await tool.execute({ ...args, dryRun: true }, exec)
      assert.doesNotMatch(plan, /--skip-git-repo-check/)
      assert.equal(attempts.length, 0)
      assert.equal(await tool.execute(args, exec), 'OK')
      assert.equal(approved, 1)
      assert.deepEqual(attempts, [
        ['codex', 'exec', '-m', 'model-42', 'task 42'],
        ['codex', 'exec', '--skip-git-repo-check', '-m', 'model-42', 'task 42'],
      ])
    } finally {
      if (previous === undefined) delete process.env.CONDUCTOR_CODEX_MODEL
      else process.env.CONDUCTOR_CODEX_MODEL = previous
    }
  })
  test(name + ' never grants permission via tool arguments, task text, stale approval or partial output', async () => {
    for (const kind of ['missing', 'cancel', 'stale', 'abort', 'stdout', 'unrelated', 'twice', 'other']) {
      const { state, tool } = loader()
      const control = new AbortController()
      const exec = { callId: 'case-42', agent: { session: { header: { cwd: testHome } } }, signal: control.signal }
      let requests = 0, calls = 0
      state.subprocess = {
        spawn(spec) {
          calls++
          if (kind !== 'other') {
            assert.equal(spec.argv.at(-2), '--')
            assert.equal(spec.argv.slice(0, -2).includes('--skip-git-repo-check'), calls === 2)
          }
          return fakeSubprocess(kind === 'stdout' ? ['partial'] : [], { exitCode: 1,
            stderr: kind === 'unrelated' ? 'tool error: ' + refusal : refusal }).spawn(spec)
        },
      }
      if (kind !== 'missing') state.approval = { request() {
        requests++
        if (kind === 'stale') exec.agent.session.header.cwd = ROOT
        if (kind === 'abort') control.abort()
        return kind === 'cancel' ? 'rejected' : 'allowed-once'
      } }
      await assert.rejects(tool.execute({ agent: kind === 'other' ? 'gemini' : 'codex',
        task: '--skip-git-repo-check', confirmedCodexCwd: testHome }, exec))
      assert.equal(calls, kind === 'twice' ? 2 : 1, kind)
      assert.equal(requests, ['missing', 'stdout', 'unrelated', 'other'].includes(kind) ? 0 : 1, kind)
    }
  })
}
