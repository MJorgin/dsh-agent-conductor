import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

const messages = {
  zh: '你好，请只回复「收到」。不要使用工具、运行命令或读写文件。',
  en: 'Hello, please reply only with "Received". Do not use tools, run commands, or access files.',
}
const previewKeys = ['botId', 'connectionId', 'lang']
const sendKeys = [...previewKeys, 'trialId', 'confirmed']
const limit = 4096

// Nothing from stderr or stdout is ever returned to the UI or a run store.
function classifyDiagnostics(text, acknowledged = false) {
  if (/ENOENT|command not found|is not an executable file|not found on PATH|未找到可执行文件/i.test(text)) return 'missing'
  if (/quota (?:exceeded|exhausted)|insufficient[_ ](?:quota|balance|credit)|credit balance is too low|额度不足|余额不足|用量已达/i.test(text)) return 'quota'
  if (/\b401\b|unauthori[sz]ed|auth(?:entication)?[ _-](?:failed|required|error)|not authenticated|not logged in|(?:missing|invalid) api key|未登录|未授权/i.test(text)) return 'login'
  if (/timed out|ETIMEDOUT|请求超时/i.test(text)) return 'timeout'
  // A successful CLI can also print account settings or remaining quota.
  if (acknowledged) return 'success'
  if (/quota|usage limit|billing limit|额度/i.test(text)) return 'quota'
  if (/log[ -]?in|sign[ -]?in|登录/i.test(text)) return 'login'
  if (/timeout|超时/i.test(text)) return 'timeout'
  return 'failed'
}

function capture(stream, tail = false) {
  let value = ''
  stream?.setEncoding?.('utf8')
  stream?.on('data', chunk => {
    if (tail) value = (value + chunk).slice(-limit)
    else if (value.length <= limit) value = (value + chunk).slice(0, limit + 1)
  })
  return () => value
}

function classify(outcome, out, err, lang, agentId) {
  const text = stripVTControlCharacters(out).trim()
  const ok = outcome?.exitCode === 0 && !outcome.signal
  const exact = (lang === 'en' ? /^received[.!]?$/i : /^收到[。.!！]?$/).test(text)
  const acknowledged = ok && exact && out.length <= limit
  let diagnostics = stripVTControlCharacters(err)
  if (acknowledged && agentId === 'codex') {
    // Optional MCP servers can request sign-in even after a successful reply.
    // Keep separate CLI errors, including an actual provider 401.
    diagnostics = diagnostics.split(/\r?\n/)
      .filter(line => !/\bcodex_mcp.*\bMCP server\b|\brmcp::transport::/i.test(line))
      .join('\n')
  }
  const status = classifyDiagnostics(text + '\n' + diagnostics, acknowledged)
  if (!ok || status !== 'failed') return status
  return text ? 'unexpected' : 'empty'
}

// Intentionally separate from chat delivery and dispatch history. A trial can
// only run the same fixed message, program and model the user just approved.
export function createAssistantTrial({
  botOf, connectionOf, cliAgent, cli, resolveEffectiveCliConnection,
  timeoutMs = 90_000, now = Date.now, platform = process.platform,
}) {
  const pending = new Map()
  const active = new Set()

  function binding({ botId, connectionId }) {
    if (!botId || !connectionId) return
    const bot = botOf(botId)
    if (bot?.kind !== 'cli' || bot.connectionId !== connectionId) return
    const c = connectionOf(connectionId)
    if (!c || !cliAgent(c.agentId)) return
    return JSON.stringify([botId, connectionId, c.agentId, c.executable, c.model, c.effort,
      bot.cliModel, bot.reasoningEffort])
  }

  function preview(data, signal) {
    if (signal?.aborted) return { status: 'cancelled' }
    if (!data || !Object.keys(data).every(key => previewKeys.includes(key))) return { status: 'confirmation' }
    const snapshot = binding(data)
    if (!snapshot) return { status: 'stale' }
    if (active.has(data.connectionId)) return { status: 'busy' }
    const lang = data.lang === 'en' ? 'en' : 'zh'
    const trialId = randomUUID()
    // At most one unspent ticket per connection, and none survives a restart.
    pending.set(data.connectionId, { snapshot, lang, trialId, expires: now() + 120_000 })
    return { status: 'ready', trialId, prompt: messages[lang] }
  }

  async function send(data, signal) {
    if (data?.confirmed !== true || !Object.keys(data).every(key => sendKeys.includes(key))) {
      return { status: 'confirmation' }
    }
    const { connectionId, botId } = data
    const ticket = pending.get(connectionId)
    if (!ticket || ticket.trialId !== data.trialId) return { status: 'stale' }
    pending.delete(connectionId)
    if (signal?.aborted) return { status: 'cancelled' }
    if (ticket.expires <= now() || binding(data) !== ticket.snapshot) return { status: 'stale' }
    if (active.has(connectionId)) return { status: 'busy' }
    active.add(connectionId)
    let timer, child, cwd, stop
    const cancelled = new Promise(resolve => {
      stop = () => resolve('cancelled')
      timer = setTimeout(() => resolve('timeout'), timeoutMs)
      signal?.addEventListener('abort', stop, { once: true })
    })

    // Race only non-mutating work against cancellation. A late lookup has
    // no continuation that could start a process after the deadline.
    async function prepare() {
      const host = cli.getSubprocess?.()
      if (!host?.resolveExecutable || !host.spawn) return 'unsupported'
      const connection = await resolveEffectiveCliConnection(connectionOf(connectionId), botOf(botId), undefined, signal)
      const argv = cli.trialArgv(connection, messages[ticket.lang])
      const prefix = host.resolveLaunch
        ? await host.resolveLaunch(connection.agentId, argv[0], signal)
        : [await host.resolveExecutable(argv[0])]
      const [executable] = prefix
      if (typeof executable !== 'string' || !executable.trim()) return 'missing'
      if (platform === 'win32' && /\.(cmd|bat)$/i.test(executable)) return 'unsupported'
      return { host, agentId: connection.agentId, argv: [...prefix, ...argv.slice(1)] }
    }

    try {
      const result = await Promise.race([prepare(), cancelled])
      if (signal?.aborted) return { status: 'cancelled' }
      if (typeof result === 'string') return { status: result }
      if (binding(data) !== ticket.snapshot) return { status: 'stale' }
      cwd = mkdtempSync(join(tmpdir(), 'dsh-assistant-trial-'))
      child = result.host.spawn({
        argv: result.argv, cwd, stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' }, graceMs: 1500,
      })
      const stdout = capture(child.stdout)
      const stderr = capture(child.stderr, true)
      try { child.stdin?.end() } catch { /* Already closed. */ }
      const outcome = await Promise.race([child.done, cancelled])
      if (signal?.aborted) return { status: 'cancelled' }
      if (outcome === 'timeout' || outcome === 'cancelled') return { status: outcome }
      child = null
      if (binding(data) !== ticket.snapshot) return { status: 'stale' }
      return { status: classify(outcome, stdout(), stderr(), ticket.lang, result.agentId) }
    } catch (error) {
      if (!signal?.aborted && error?.code === 'CLI_UNSUPPORTED') return { status: 'unsupported' }
      return { status: signal?.aborted ? 'cancelled' : classifyDiagnostics([error?.code, error?.message].join(' ')) }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      try { child?.terminate?.() } catch { /* Already exited. */ }
      // A terminating Windows process may not have released its cwd yet.
      if (cwd) await rm(cwd, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
      active.delete(connectionId)
    }
  }
  return { preview, send }
}
