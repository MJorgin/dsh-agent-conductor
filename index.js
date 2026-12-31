/**
 * dsh-agent-conductor (host half, bundle form).
 *
 * Two surfaces share one package:
 *   1. the `conductor_dispatch` tool — dispatch a self-contained task to one of
 *      the supported external agent CLIs and bring the result back into the conversation;
 *   2. the 大肥鱼指挥官 panel (client.js) — group chats, Bot management and
 *      CLI dispatch controls, served over the authenticated
 *      `/conductor` prefix route.
 *
 * The route is registered lazily through `ctx.inject(['webServer', 'connection', 'connection.authentication'], ...)` so
 * headless CLI profiles without a web server still load the tool normally.
 *
 * The same agent registry powers skills/conductor/scripts/dispatch.py — keep
 * the two in sync when adding CLIs.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createRunStore, normalizeHistoryLimit } from './conductor-store.js'
import { createGroupStore } from './conductor-groups.js'
import { createLeadDelivery } from './conductor-lead.js'
import { createBotFactory, getBotCatalog } from './conductor-bots.js'
import { PROVIDER_LOGO_IDS, providerLogoSpec, providerSvgXml } from './vendor/ds-bot/provider-logo-data.js'
import { APPROVAL_WAIT_MS } from './conductor-approval.js'
import { createNativeGroups } from './conductor-native.js'
import { discoverCli, installPlan, resolveCliLaunch } from './conductor-setup.js'
import { createGroupBridge } from './conductor-bridge.js'

export const name = 'dsh-agent-conductor'
export const inject = ['tools', 'subprocess']

export const AGENTS = [
  { id: 'codex', name: 'Codex', argv: ['codex', 'exec', '{task}'] },
  { id: 'claude-code', name: 'Claude Code', argv: ['claude', '-p', '{task}', '--output-format', 'text'] },
  { id: 'trae', name: 'TraeCode', argv: ['traecli', 'exec', '{task}'] },
  { id: 'opencode', name: 'OpenCode', argv: ['opencode', 'run', '{task}'] },
  { id: 'gemini', name: 'Gemini CLI', argv: ['gemini', '-p', '{task}'] },
  { id: 'antigravity', name: 'Antigravity CLI', argv: ['agy', '-p', '{task}'], modelsArgv: ['agy', 'models'] },
  { id: 'cursor', name: 'Cursor CLI', argv: ['cursor-agent', '-p', '{task}'] },
  { id: 'kimi', name: 'Kimi CLI', argv: ['kimi', '--prompt', '{task}'] },
  { id: 'qwen', name: 'Qwen Code', argv: ['qwen', '--prompt', '{task}'] },
  { id: 'copilot', name: 'Copilot CLI', argv: ['copilot', '-p', '{task}', '--allow-all-tools'] },
  { id: 'workbuddy', name: 'WorkBuddy', argv: ['codebuddy', '-p', '{task}'] },
  { id: 'grok', name: 'Grok CLI', argv: ['grok', '-p', '{task}'] },
  { id: 'omp', name: 'Oh My Pi', argv: ['omp', '-p', '{task}'] },
].map(agent => {
  // The legacy fleet and advanced editor should give the same advice as
  // setup. Avoid obsolete package names, manual symlinks and shell pipes.
  const plan = installPlan(agent, process.platform, 'zh')
  return { ...agent, install: plan.command || plan.url }
})

const DISPATCH_TIMEOUT_MINUTES = [30, 60, 120]
const MAX_DISPATCH_MS = Math.max(...DISPATCH_TIMEOUT_MINUTES) * 60_000
// DSH's outer tool deadline runs even while a member is awaiting approval.
const ASSIGNMENT_TIMEOUT_MS = MAX_DISPATCH_MS + APPROVAL_WAIT_MS + 8 * 60_000
/** Cap the result text handed back to the model so a chatty CLI can't blow up the context. */
const MAX_OUTPUT_CHARS = 20_000
/** Streaming buffer shape: keep the first MAX chars plus a rolling tail window. */
const OUTPUT_HEAD_RATIO = 0.7
const OUTPUT_TAIL_RATIO = 0.25
const OUTPUT_HEAD_CHARS = Math.floor(MAX_OUTPUT_CHARS * OUTPUT_HEAD_RATIO)
const OUTPUT_TAIL_CHARS = Math.floor(MAX_OUTPUT_CHARS * OUTPUT_TAIL_RATIO)
/** stderr is diagnostics only: keep a bounded head + rolling tail (the real error prints last). */
const STDERR_HEAD_CHARS = 4_000
const STDERR_TAIL_CHARS = 2_000
/** Cap the error snippet embedded in an Error message (first + last part of it). */
const ERROR_DETAIL_CHARS = 500

const CONDUCTOR_PREFIX = '/conductor'
const SETTINGS_FILE = 'conductor-crew.json'
// Allow 200 retained records with both output tails, including JSON escaping.
const MAX_SETTINGS_BYTES = 16_000_000
const ASSETS = Object.freeze({
  '/assets/crew-atlas.webp': 'crew-atlas.webp',
  '/assets/crew-extra.webp': 'crew-extra.webp',
  '/assets/captain.webp': 'captain.webp',
  '/assets/models/chibi.webp': 'models/chibi.webp',
  '/assets/modes/bite-0.svg': 'modes/bite-0.svg',
  '/assets/modes/bite-1.svg': 'modes/bite-1.svg',
  '/assets/modes/bite-2.svg': 'modes/bite-2.svg',
  '/assets/modes/bite-3.svg': 'modes/bite-3.svg',
  '/assets/modes/burger.svg': 'modes/burger.svg',
  '/assets/modes/potato.svg': 'modes/potato.svg',
  '/assets/modes/both.svg': 'modes/both.svg',
  '/assets/guide/captain.svg': 'guide/captain.svg',
  '/assets/guide/potato.svg': 'guide/potato.svg',
  '/assets/guide/coast.svg': 'guide/coast.svg',
})
const CLIENT_FILES = Object.freeze({
  '/client.css': new URL('./client.css', import.meta.url),
  '/conductor-recipients.js': new URL('./conductor-recipients.js', import.meta.url),
  '/vendor/ds-bot/mentions.js': new URL('./vendor/ds-bot/mentions.js', import.meta.url),
})

function readPackageVersion() {
  try {
    const parsed = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
    return typeof parsed?.version === 'string' && parsed.version !== '' ? parsed.version : '0.6.0'
  } catch {
    return '0.6.0'
  }
}

const PACKAGE_VERSION = readPackageVersion()

function settingsPath() {
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  return join(home, SETTINGS_FILE)
}

function readSettings() {
  try {
    const file = settingsPath()
    if (statSync(file).size > MAX_SETTINGS_BYTES) return {}
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    const historyLimit = normalizeHistoryLimit(parsed?.historyLimit)
    return {
      ...(historyLimit === null ? {} : { historyLimit }),
      ...(Array.isArray(parsed?.history) ? { history: parsed.history } : {}),
    }
  } catch {
    return {}
  }
}

function writeSettings(settings) {
  let temporary
  try {
    const file = settingsPath()
    mkdirSync(dirname(file), { recursive: true })
    const body = `${JSON.stringify({ historyLimit: settings.historyLimit, history: settings.history ?? [] }, null, 2)}\n`
    temporary = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
    writeFileSync(temporary, body, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    renameSync(temporary, file)
  } catch (error) {
    if (temporary) { try { unlinkSync(temporary) } catch { /* no temporary file */ } }
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[conductor] crew settings write skipped: ${message}`)
  }
}

/**
 * Read the persisted group registry. Groups are the ledger (see
 * docs/PLAN-commander.md §4.5): task cards and members must survive a restart,
 * chat bubbles are a view. Corrupt or oversized files degrade to an empty
 * registry instead of failing the host.
 */
function readGroups() {
  try {
    const file = groupsPath()
    if (statSync(file).size > 4_000_000) return null
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** Atomically persist the group registry with owner-only permissions. */
function writeGroups(state) {
  let temporary
  try {
    const file = groupsPath()
    mkdirSync(dirname(file), { recursive: true })
    const body = `${JSON.stringify(state, null, 2)}\n`
    temporary = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
    writeFileSync(temporary, body, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    renameSync(temporary, file)
  } catch (error) {
    if (temporary) { try { unlinkSync(temporary) } catch { /* no temporary file */ } }
    const detail = error instanceof Error ? error.message : String(error)
    console.error(`[conductor] group registry write skipped: ${detail}`)
  }
}

function groupsPath() {
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  return join(home, 'conductor-groups.json')
}

/**
 * Keep the head and tail of an over-long output with an elision marker in
 * between. Built from the streaming buffers rather than the whole text:
 * `head` holds the first MAX_OUTPUT_CHARS characters, `tail` the rolling last
 * OUTPUT_TAIL_CHARS, and `total` the true stdout length. Agent CLIs print their
 * final answer last, so the tail is exactly what must not be lost.
 */
function clipOutput(head, tail, total, max = MAX_OUTPUT_CHARS) {
  if (total <= max) return head.trim()
  const headChars = Math.min(head.length, OUTPUT_HEAD_CHARS)
  const tailChars = Math.min(tail.length, OUTPUT_TAIL_CHARS)
  let headText = head.slice(0, headChars)
  // Never hand the model half of a surrogate pair when a cut lands inside an emoji.
  if (/[\uD800-\uDBFF]$/.test(headText)) headText = headText.slice(0, -1)
  let tailText = tail.slice(-tailChars)
  if (/^[\uDC00-\uDFFF]/.test(tailText)) tailText = tailText.slice(1)
  const omitted = Math.max(0, total - headText.length - tailText.length)
  return `${headText}\n\n…[输出过长，已省略中间 ${omitted} 字符 / output truncated]…\n${tailText}`.trim()
}

function shellQuote(part) {
  if (/^[A-Za-z0-9_./=-]+$/.test(part)) return part
  return `'${part.replaceAll("'", "'\\''")}'`
}

function resolveCwd(exec) {
  const sessionCwd = exec?.agent?.session?.header?.cwd
  return (typeof sessionCwd === 'string' && sessionCwd.trim())
    || process.env.CONDUCTOR_CWD?.trim()
    || process.cwd()
}

// Only an explicit startup refusal can ask for a retry. Never treat model text,
// an ambiguous exit, or partial work as an invitation to run the task again.
function codexGitRefusal(agent, outcome, stderr, bytes) {
  return agent.id === 'codex' && outcome.exitCode === 1 && !outcome.signal && !bytes &&
    /^(?:error:\s*)?Not inside a (?:trusted directory|Git repository) and --skip-git-repo-check was not specified\.?$/i.test(stderr.split(/\r?\n/).at(-1))
}

// The tool schema has no approval switch. The native chat layer owns its own
// confirmation card. Standalone calls use the host's authenticated approval UI.
function withCodexApproval(ctx, dispatchOnce) {
  return async (args, exec, internal) => {
    if (internal?.connection) return dispatchOnce(args, exec, internal)
    const request = { ...args }
    try {
      return await dispatchOnce(request, exec)
    } catch (error) {
      if (error?.code !== 'CODEX_GIT_REQUIRED' || exec.signal?.aborted) throw error
      const approval = ctx.get('approval')
      if (!approval?.request || !exec.agent || !exec.callId) throw error
      const cwd = error.cwd
      const { realpathSync, statSync } = await import('node:fs')
      const { isAbsolute } = await import('node:path')
      if (!isAbsolute(cwd)) throw error
      const inspect = () => {
        const path = realpathSync(cwd)
        const { dev, ino } = statSync(path, { bigint: true })
        return { path, dev, ino }
      }
      const directory = inspect()
      const decision = await approval.request({
        agent: exec.agent, callId: exec.callId, toolName: 'conductor_dispatch', signal: exec.signal,
        reason: 'Codex 无法确认此工作目录。仅在信任该文件夹时，允许本次任务跳过 Git 目录检查并重试一次。沙箱权限不变。\n' + directory.path,
      })
      if (decision !== 'allowed-once') throw Error('未获本次文件夹许可，Codex 未重试。')
      const checkGrant = () => {
        exec.signal?.throwIfAborted()
        const current = inspect()
        if (resolveCwd(exec) !== cwd || current.path !== directory.path ||
            current.dev !== directory.dev || current.ino !== directory.ino) {
          throw Error('文件夹已变更，请重新派工。')
        }
      }
      checkGrant()
      return dispatchOnce(request, exec, { confirmedCodexCwd: cwd, checkGrant })
    }
  }
}

/**
 * Template argv for one agent. Codex reads its model from a shared
 * ~/.codex/config.toml, which may name a model the current account cannot use;
 * CONDUCTOR_CODEX_MODEL overrides it without touching that file.
 *
 * options.workspaceWrite grants the CLI write access to its working directory
 * using the narrowest native switch verified for each CLI:
 *   - Codex: --sandbox workspace-write (writes confined to cwd and temp)
 *   - Claude Code: --permission-mode acceptEdits (auto-accept file edits only)
 * Antigravity CLI's print mode already accepts workspace edits, so it needs no
 * extra flag. Other CLIs are left on their native defaults.
 */
export function buildArgv(agent, task, env = process.env, options = {}) {
  const argv = agent.argv.map((a) => a.split('{task}').join(task))
  const workspaceWrite = options?.workspaceWrite === true
  if (agent.id === 'codex') {
    const model = env?.CONDUCTOR_CODEX_MODEL?.trim()
    if (model) argv.splice(2, 0, '-m', model) // codex exec -m <model> <task>
    if (workspaceWrite) argv.splice(2, 0, '--sandbox', 'workspace-write')
    if (task.startsWith('-')) argv.splice(-1, 0, '--')
  } else if (agent.id === 'claude-code') {
    if (workspaceWrite) argv.push('--permission-mode', 'acceptEdits')
  } else if (agent.id === 'gemini') {
    const model = env?.CONDUCTOR_GEMINI_MODEL?.trim()
    if (model) argv.splice(1, 0, '-m', model) // gemini -m <model> -p <task>
  } else if (agent.id === 'antigravity') {
    // Antigravity CLI (agy): optional model and reasoning effort go before -p.
    const model = env?.CONDUCTOR_AGY_MODEL?.trim()
    const effort = env?.CONDUCTOR_AGY_EFFORT?.trim()
    const options = []
    if (model) options.push('--model', model)
    if (['low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) options.push('--effort', effort)
    if (options.length) argv.splice(1, 0, ...options) // agy --model <model> --effort <level> -p <task>
  }
  return argv
}

function connectionArgv(agent, task, connection, options = {}) {
  const argv = buildArgv(agent, task, {
    CONDUCTOR_CODEX_MODEL: connection.model,
    CONDUCTOR_GEMINI_MODEL: connection.model,
    CONDUCTOR_AGY_MODEL: connection.model,
    CONDUCTOR_AGY_EFFORT: connection.effort,
  }, options)
  if (connection.executable) argv[0] = connection.executable
  // Enabling a Bot in chat does not grant Copilot unattended tool approval.
  if (agent.id === 'copilot') argv.pop()
  return argv
}

function trialArgv(connection, task) {
  const agent = AGENTS.find(entry => entry.id === connection.agentId)
  const argv = connectionArgv(agent, task, connection)
  // Trials use an empty temporary directory, outside the user's project.
  if (agent.id === 'codex') argv.splice(2, 0, '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only')
  return argv
}

/**
 * Resolve argv[0] through the host subprocess service before spawning. Node's
 * spawn does not apply Windows PATHEXT, so npm-installed .CMD shims would
 * otherwise look "not installed" even though they are on PATH. The host
 * subprocess service never shell-interprets argv, so .CMD/.BAT shims cannot be
 * launched at all — report that instead of a confusing spawn failure.
 */
export async function resolveArgv0(subprocess, agent, argv, platform = process.platform, env, checkScript) {
  if (typeof subprocess.resolveExecutable !== 'function') return argv
  let prefix
  try {
    prefix = await resolveCliLaunch(agent, subprocess, argv[0], platform, { env, checkScript })
  } catch (error) {
    if (error?.code === 'CLI_UNSUPPORTED') throw error
    if (error?.code === 'CLI_LOOKUP_UNAVAILABLE') throw new Error(`${agent.name} 暂时无法检查程序位置，请稍后重试。`)
    if (argv[0] !== agent.argv?.[0]) {
      throw Object.assign(Error(`未找到 ${agent.name} 可执行文件，请检查指定的程序位置。`), { code: 'CLI_PATH_MISSING' })
    }
    throw new Error(`${agent.name} 未安装（或不在 PATH）。安装：${agent.install}`)
  }
  const [executable] = prefix
  if (typeof executable !== 'string' || !executable.trim()) throw new Error(`${agent.name} 暂时无法检查程序位置，请稍后重试。`)
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(executable)) {
    throw new Error(`${agent.name} 只提供了 Windows npm shim（${executable}），宿主 subprocess 不能直接启动 .cmd/.bat；请改用 conductor skill 的 dispatch.py（已支持 PATHEXT），或安装该 CLI 的原生可执行版本。`)
  }
  return [...prefix, ...argv.slice(1)]
}

/* ------------------------------------------------------------------ */
/* CLI model discovery (declare modelsArgv on an AGENTS entry)          */
/* ------------------------------------------------------------------ */

/** Canonical order for Antigravity reasoning effort suffixes. */
const AGY_EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max']
// Real `agy models` startup/network latency measured at ~9.1s on success and
// ~21.5s before reporting a login error; keep one bounded default above both.
const MODEL_PROBE_TIMEOUT_MS = 30_000
const MODEL_PROBE_TTL_MS = 30 * 60_000
const MODEL_PROBE_FAILURE_TTL_MS = 60_000
const MODEL_PROBE_STDOUT_LIMIT = 64_000
const MODEL_PROBE_STDERR_LIMIT = 8_000
const MODEL_PROBE_CACHE = new Map()
const MODEL_PROBE_FAILURE_CACHE = new Map()
const MODEL_PROBE_INFLIGHT = new Map()
const ANSI_ESCAPE = /\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g
const MODEL_TOKEN = /[A-Za-z][A-Za-z0-9]*(?:[._/-][A-Za-z0-9]+)+/g
const MODEL_HEADER_WORDS = new Set([
  'model', 'models', 'model-id', 'model-ids', 'model-name', 'model-names', 'model_id', 'model_name',
  'id', 'ids', 'slug', 'slugs', 'identifier', 'name', 'names', 'label', 'labels', 'provider', 'providers',
  'description', 'descriptions', 'effort', 'efforts', 'reasoning', 'reasoning-effort', 'reasoning-efforts',
  'status', 'available', 'default', 'notes', 'comment', 'comments', 'supported', 'thinking', 'context',
])

/** Remove terminal styling without touching regular model identifiers. */
function stripModelAnsi(text) {
  return String(text).replace(ANSI_ESCAPE, '').replace(/\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g, '')
}

/**
 * Parse `agy models` output into deduplicated model records. Accepts plain
 * slugs, list bullets, markdown emphasis and table rows; a trailing effort
 * suffix (low|medium|high|xhigh|max) is folded into the base model's efforts.
 * Unrecognised prose and headers produce no entries, so error text yields [].
 *
 * @param {string} stdout
 * @returns {Array<{ id: string, label: string, efforts: string[] }>}
 */
export function parseAgyModelsOutput(stdout) {
  if (typeof stdout !== 'string' || stdout.trim() === '') return []
  const found = new Map()
  const add = (token) => {
    const suffix = /^(.*?)[-_.](low|medium|xhigh|high|max)$/i.exec(token)
    const id = suffix ? suffix[1] : token
    const effort = suffix ? suffix[2].toLowerCase() : null
    if (!id || AGY_EFFORT_ORDER.includes(id.toLowerCase())) return
    const key = id.toLowerCase()
    let item = found.get(key)
    if (!item) {
      item = { id, label: id, efforts: new Set() }
      found.set(key, item)
    }
    if (effort) item.efforts.add(effort)
  }
  for (const raw of stdout.split(/\r?\n/)) {
    let line = stripModelAnsi(raw).replace(/[*`]/g, ' ').trim()
    if (line === '') continue
    // Long description cells must not trigger pathological regex backtracking.
    if (line.length > 4096) line = line.slice(0, 4096)
    // Comments and diagnostics can mention model-looking words; never surface them.
    if (/^(?:#|\/\/)/.test(line)) continue
    if (/^[|\s+\-=_─━═┄┅┈┉┌┐└┘├┤┬┴┼╭╮╰╯│┃┏┓┗┛┡┩┲┳┻┣┫]+$/.test(line)) continue
    if (/^(?:error|fatal|panic|failed|failure|warning|warn|unavailable|please|no models?)\b/i.test(line)) continue
    line = line.replace(/^[-*•·›>]+\s*/, '')
    let picked = null
    for (const match of line.matchAll(MODEL_TOKEN)) {
      const token = match[0].replace(/[._-]+$/, '')
      if (token.length > 160) continue
      if (MODEL_HEADER_WORDS.has(token.toLowerCase())) continue
      if (/^v\d+(?:\.\d+)+$/i.test(token)) continue
      picked = token
      break
    }
    if (!picked) {
      // Also allow a bare single-token model id such as `gpt4` (must carry a digit).
      for (const word of line.split(/\s+/)) {
        const token = word.replace(/^[([{'"]+|[)\]}'",;:]+$/g, '')
        if (/^[A-Za-z][A-Za-z0-9]*\d[A-Za-z0-9]*$/.test(token) && !MODEL_HEADER_WORDS.has(token.toLowerCase())) {
          picked = token
          break
        }
      }
    }
    if (picked) add(picked)
  }
  return [...found.values()].map(({ id, label, efforts }) => ({
    id, label, efforts: AGY_EFFORT_ORDER.filter(level => efforts.has(level)),
  }))
}

function cloneModelProbe(result) {
  return {
    ...result,
    models: (result.models || []).map(model => ({ ...model, efforts: [...(model.efforts || [])] })),
  }
}

function modelProbeFailure(agent, error) {
  return { ok: false, supported: true, error, models: [] }
}

function describeModelProbeException(agent, error) {
  const message = error instanceof Error ? error.message : String(error)
  if (error?.code === 'CLI_PATH_MISSING') return `未找到 ${agent.name} 可执行文件，请检查指定的程序位置。`
  if (/Windows npm shim|\.cmd|\.bat/i.test(message) && /shim|PATHEXT|cannot|不能直接启动/i.test(message)) {
    return 'Windows 的 .cmd/.bat shim 无法用于模型探测，请使用原生可执行文件或配置绝对路径'
  }
  if (/未安装|不在 PATH|ENOENT|not found|cannot find|not installed/i.test(message)) {
    return `未找到 ${agent.name} 可执行文件，请确认已安装并在 PATH 中`
  }
  return `无法获取 ${agent.name} 模型列表，请手动输入模型名称`
}

function classifyModelProbeFailure(agent, stdout, stderr, outcome, error) {
  const diagnostic = `${stderr}\n${stdout}\n${error instanceof Error ? error.message : String(error ?? '')}`
  if (/(?:please\s+sign\s+in|sign\s+in|not\s+logged\s+in|login\s+required|not\s+authenticated|unauthenticated|unauthorized|authentication|请先登录|未登录)/i.test(diagnostic)) {
    return `未登录 ${agent.name}，请先在终端登录后刷新模型列表`
  }
  if (/ENOENT|not found|not installed/i.test(diagnostic)) {
    return `未找到 ${agent.name} 可执行文件，请确认已安装并在 PATH 中`
  }
  if (outcome?.signal) return `${agent.name} 模型探测进程被终止（${outcome.signal}）`
  if (typeof outcome?.exitCode === 'number') return `获取 ${agent.name} 模型列表失败（退出码 ${outcome.exitCode}），请检查登录状态或手动输入`
  return `获取 ${agent.name} 模型列表失败，请手动输入模型名称`
}

/**
 * Discover models for a CLI whose AGENTS entry declares `modelsArgv`.
 * Never throws: callers receive a structured result suitable for the panel.
 * Successful live results are cached in-process by agent + executable;
 * concurrent non-refresh probes share one in-flight process; when
 * `failureTtlMs` is positive, failures are negatively cached without replacing
 * a still-valid success cache entry.
 */
export async function probeCliModels(agent, {
  executable, subprocess, platform = process.platform, timeoutMs = MODEL_PROBE_TIMEOUT_MS, refresh = false, ttlMs = MODEL_PROBE_TTL_MS, failureTtlMs = 0,
} = {}) {
  if (!agent || typeof agent.id !== 'string' || agent.id === '') {
    return { ok: false, supported: false, error: '未知的 CLI 类型', models: [] }
  }
  if (!Array.isArray(agent.modelsArgv) || agent.modelsArgv.length === 0) {
    return { ok: true, supported: false, models: [] }
  }
  const override = typeof executable === 'string' ? executable.trim() : ''
  const defaultExecutable = Array.isArray(agent.argv) && agent.argv[0] ? agent.argv[0] : agent.modelsArgv[0]
  const key = `${agent.id}::${override || defaultExecutable}`
  const now = Date.now()
  const ttl = Number.isFinite(Number(ttlMs)) && Number(ttlMs) >= 0 ? Number(ttlMs) : MODEL_PROBE_TTL_MS
  const failTtl = Number.isFinite(Number(failureTtlMs)) && Number(failureTtlMs) >= 0 ? Number(failureTtlMs) : 0
  if (!refresh) {
    const cached = MODEL_PROBE_CACHE.get(key)
    if (cached && cached.expiresAt > now) {
      return { ...cloneModelProbe(cached.result), source: 'cache' }
    }
    if (cached && cached.expiresAt <= now) MODEL_PROBE_CACHE.delete(key)
    if (failTtl > 0) {
      const failed = MODEL_PROBE_FAILURE_CACHE.get(key)
      if (failed && failed.expiresAt > now) {
        return { ...cloneModelProbe(failed.result), source: 'cache' }
      }
      if (failed && failed.expiresAt <= now) MODEL_PROBE_FAILURE_CACHE.delete(key)
    }
  }
  if (!subprocess || typeof subprocess.spawn !== 'function') {
    return modelProbeFailure(agent, '宿主未提供子进程服务，无法获取模型列表')
  }
  if (!refresh) {
    const inflight = MODEL_PROBE_INFLIGHT.get(key)
    if (inflight) {
      return cloneModelProbe(await inflight)
    }
  }
  const waitMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Math.floor(Number(timeoutMs)) : MODEL_PROBE_TIMEOUT_MS
  const runProbe = async () => {
    const template = [...agent.modelsArgv]
    if (override) template[0] = override
    let child
    let timer
    try {
      const spawnArgv = await resolveArgv0(subprocess, agent, template, platform)
      child = subprocess.spawn({
        argv: spawnArgv,
        cwd: process.cwd(),
        stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' },
        graceMs: Math.min(waitMs, 2000),
      })
      if (!child) return modelProbeFailure(agent, `无法启动 ${agent.name} 探测模型列表`)
      const out = { text: '', total: 0 }
      const err = { text: '', total: 0 }
      const capture = (target, limit, chunk) => {
        const text = typeof chunk === 'string' ? chunk : String(chunk)
        if (text === '') return
        target.total += text.length
        if (target.text.length >= limit) return
        target.text += text.length <= limit - target.text.length ? text : text.slice(0, limit - target.text.length)
      }
      child.stdout?.setEncoding?.('utf8')
      child.stdout?.on('data', chunk => capture(out, MODEL_PROBE_STDOUT_LIMIT, chunk))
      child.stderr?.setEncoding?.('utf8')
      child.stderr?.on('data', chunk => capture(err, MODEL_PROBE_STDERR_LIMIT, chunk))
      try { child.stdin?.end() } catch { /* stdin may already be closed */ }
      const settled = await Promise.race([
        Promise.resolve(child.done).then(outcome => ({ kind: 'done', outcome }), error => ({ kind: 'error', error })),
        new Promise(resolve => { timer = setTimeout(() => resolve({ kind: 'timeout' }), waitMs) }),
      ])
      clearTimeout(timer)
      timer = null
      if (settled.kind === 'timeout') {
        try { child.terminate?.() } catch { /* process already gone */ }
        return modelProbeFailure(agent, `获取 ${agent.name} 模型列表超时（${waitMs} 毫秒），请检查网络或手动输入模型名称`)
      }
      if (settled.kind === 'error' || !settled.outcome || settled.outcome.exitCode !== 0) {
        try { child.terminate?.() } catch { /* process already gone */ }
        return modelProbeFailure(agent, classifyModelProbeFailure(agent, out.text, err.text, settled.outcome, settled.error))
      }
      const models = parseAgyModelsOutput(out.text)
      if (models.length === 0) return modelProbeFailure(agent, `未从 ${agent.name} 输出中解析到模型，请手动输入模型名称`)
      return { ok: true, supported: true, source: 'live', fetchedAt: new Date().toISOString(), models }
    } catch (error) {
      if (timer) clearTimeout(timer)
      try { child?.terminate?.() } catch { /* process already gone */ }
      return modelProbeFailure(agent, describeModelProbeException(agent, error))
    }
  }
  const task = runProbe()
  MODEL_PROBE_INFLIGHT.set(key, task)
  try {
    const result = await task
    // A manual refresh can overtake a slower probe. Only the latest request
    // for this executable may update either cache.
    if (MODEL_PROBE_INFLIGHT.get(key) === task) {
      if (result.ok) {
        MODEL_PROBE_CACHE.set(key, { result, expiresAt: Date.now() + ttl })
        MODEL_PROBE_FAILURE_CACHE.delete(key)
      } else if (failTtl > 0) {
        MODEL_PROBE_FAILURE_CACHE.set(key, { result, expiresAt: Date.now() + failTtl })
      }
    }
    return cloneModelProbe(result)
  } finally {
    if (MODEL_PROBE_INFLIGHT.get(key) === task) MODEL_PROBE_INFLIGHT.delete(key)
  }
}

/**
 * Read-only discovery: resolving a binary proves only that it can be found,
 * not that the provider is authenticated or that a dispatch will succeed.
 * Never execute the CLI or expose its absolute filesystem path to the panel.
 */
async function probeAgentAvailability(agent, subprocess, platform = process.platform, executable, all = true) {
  const result = {
    id: agent.id, name: agent.name, status: 'unknown', authentication: 'unknown',
    command: agent.argv[0], install: agent.install,
  }
  const target = executable ? { ...agent, argv: [executable] } : agent
  const { status, candidates, incomplete } = await discoverCli(target, subprocess, { platform, all })
  result.status = status
  if (incomplete) result.incomplete = true
  if (!executable && candidates.length && (candidates.length > 1 || candidates[0].source !== 'path')) {
    result.source = candidates[0].source
    result.count = candidates.length
  }
  return result
}

/** Rebuild a bounded stderr transcript as head + optional elision marker + tail. */
function formatStderr(head, tail, total) {
  if (total === 0 || head === '') return ''
  const tailStart = total - tail.length
  if (head.length > tailStart) return head + tail.slice(head.length - tailStart)
  const omitted = Math.max(0, total - head.length - tail.length)
  return `${head}\n\n…[stderr 已省略 ${omitted} 字符 / stderr truncated]…\n${tail}`
}

/** Keep the first and last part of a diagnostic so the real (trailing) error survives. */
function errorDetail(text) {
  const trimmed = text.trim()
  if (trimmed === '') return '(无输出)'
  if (trimmed.length <= ERROR_DETAIL_CHARS) return trimmed
  const half = Math.floor(ERROR_DETAIL_CHARS / 2)
  let head = trimmed.slice(0, half).trimEnd()
  if (/[\uD800-\uDBFF]$/.test(head)) head = head.slice(0, -1)
  let tail = trimmed.slice(-half).trimStart()
  if (/^[\uDC00-\uDFFF]/.test(tail)) tail = tail.slice(1)
  return `${head} … ${tail}`
}

function renderPlan({ agent, task, cwd, argv, timeoutMinutes, workspaceWrite }) {
  return [
    'Conductor Dry-run · 调度预览（未执行）',
    `  Target agent    : ${agent.name}`,
    `  Working dir     : ${cwd}`,
    `  Time limit      : ${timeoutMinutes} 分钟`,
    `  Workspace write : ${workspaceWrite ? 'allowed (workspace only)' : 'read-only'}`,
    `  Arguments       : ${JSON.stringify(argv)}`,
    `  Shell-equivalent: ${argv.map(shellQuote).join(' ')}`,
    `  Task length     : ${task.length} chars`,
    '  Safety          : argv is passed directly; no shell is used',
    '',
    '确认目标、工作目录和任务无误后，将 dryRun 设为 false 正式派活。',
  ].join('\n')
}

/* ------------------------------------------------------------------ */
/* Panel data route (/conductor)                                       */
/* ------------------------------------------------------------------ */

/** Reject cross-site callers: the panel is same-origin, a web page is not. */
function originAllowed(req) {
  const host = req?.headers?.host
  if (typeof host !== 'string' || host === '') return false
  const origin = req.headers.origin ?? req.headers.referer
  if (origin === undefined) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

// GET uses weak comparison, so a client can also revalidate a W/"..." tag.
function matchesAssetTag(value, etag) {
  return typeof value === 'string' && (value.trim() === '*' ||
    value.split(',').some(tag => tag.trim().replace(/^W\//, '') === etag))
}

async function readJsonBody(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += String(chunk)
    if (raw.length > 180_000) throw Error('请求内容过大')
  }
  try {
    return JSON.parse(raw || '{}')
  } catch {
    return {}
  }
}

// Only pending assistant setup and trials stop when the owner leaves the panel.
async function runAssistantCommand(action, res, peer, admitted, command) {
  const client = new AbortController()
  const close = () => client.abort()
  res.once?.('close', close)
  if (res.destroyed) close()
  try {
    const signal = AbortSignal.any([client.signal, peer.signal, admitted.signal].filter(Boolean))
    return await command(signal)
  } catch (error) {
    if (action !== 'assistant-trial' && action !== 'assistant-trial-preview') throw error
    // Never put a host or CLI error into the route's normal JSON error message.
    return { status: 'failed' }
  } finally {
    res.off?.('close', close)
  }
}

/**
 * Same-origin JSON API for the panel:
 *   GET  /conductor/state            -> registry snapshot
 *   GET  /conductor/availability     -> binary availability (not authentication)
 *   GET  /conductor/run?id=...       -> one run with full tails
 *   POST /conductor/cancel {id}      -> request process-tree termination
 *   POST /conductor/settings {historyLimit} -> persist retention
 */
export function createConductorHandler({ connection, store, version = PACKAGE_VERSION, agents = [], assetDirectory = new URL('./assets/', import.meta.url), persistSettings = writeSettings, getSubprocess = () => null, probeAgents = AGENTS, platform = process.platform, groups = null, lead = null, bots = null, catalog = null, native = null } = {}) {
  // Only bundled, fixed paths are eligible. Share in-flight reads until plugin reload.
  const bundleFiles = new Map()
  return async function conductorHandler(req, res, peer) {
    // Require the host's source and credential checks on every path, including assets.
    let admission
    try {
      admission = await connection.admit(req)
    } catch {
      // Never forward verifier errors or credentials to the browser.
      sendJson(res, 503, { ok: false, message: 'DSH authentication unavailable' })
      return
    }
    if (!admission?.peer || 'rejection' in admission) {
      const status = [401, 403].includes(admission?.rejection) ? admission.rejection : 503
      sendJson(res, status, { ok: false, message: 'DSH admission denied' })
      return
    }
    if (admission.peer.signal?.aborted || peer?.signal?.aborted) {
      sendJson(res, 401, { ok: false, message: 'DSH session expired' })
      return
    }
    try {
      if (admission.peer.principal?.kind !== 'owner' || peer?.principal?.kind !== 'owner') {
        sendJson(res, 403, { ok: false, message: '仅工作区所有者可以访问指挥官。' })
        return
      }
      if (!originAllowed(req)) {
        sendJson(res, 403, { ok: false, message: 'cross-site request refused' })
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = url.pathname.slice(CONDUCTOR_PREFIX.length) || '/'
      if (route === '/bot-avatar' && req.method === 'GET' && native) {
        const image = native.avatar(url.searchParams.get('id'))
        if (!image) { sendJson(res, 404, { ok: false }); return }
        res.writeHead(200, { 'content-type': image.mediaType, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' })
        res.end(image.body)
        return
      }
      if (route.startsWith('/logo/') && req.method === 'GET') {
        const id = route.slice(6)
        if (!PROVIDER_LOGO_IDS.includes(id)) { sendJson(res, 404, { ok: false }); return }
        const svg = providerSvgXml(id)
        const png = svg ? null : /^data:image\/png;base64,(.+)$/.exec(providerLogoSpec(id)?.src || '')
        if (!svg && !png) { sendJson(res, 404, { ok: false }); return }
        res.writeHead(200, { 'content-type': svg ? 'image/svg+xml' : 'image/png', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' })
        res.end(svg || Buffer.from(png[1], 'base64'))
        return
      }
      if (route.startsWith('/native/') && native) {
        const action = route.slice('/native/'.length)
        if ((action === 'list' && req.method === 'GET') || (action !== 'list' && req.method === 'POST')) {
          const data = req.method === 'POST' ? await readJsonBody(req) : {}
          // Reading the body can outlive the original owner session.
          if (admission.peer.signal?.aborted || peer.signal?.aborted || (res.destroyed && action === 'codex-folder-decision')) {
            if (!res.destroyed) sendJson(res, 401, { ok: false, message: 'DSH session expired' })
            return
          }
          if (action === 'assistant-setup') {
            // Only the authenticated setup sheet needs paths. Do not accept
            // arbitrary filenames or commands as input to this lookup.
            const selected = data?.agentId === undefined ? AGENTS : AGENTS.filter(a => a.id === data.agentId)
            if (!data || typeof data !== 'object' || Array.isArray(data) || !selected.length ||
                Object.keys(data).some(key => !['agentId', 'lang'].includes(key))) {
              sendJson(res, 400, { ok: false, message: 'Invalid setup request' })
              return
            }
            const lang = data.lang === 'en' ? 'en' : 'zh'
            let subprocess
            try { subprocess = getSubprocess() } catch { /* service unavailable */ }
            const setup = await runAssistantCommand(action, res, peer, admission.peer, async signal => {
              const items = await Promise.all(selected.map(async agent => {
                const { status, candidates, incomplete } = await discoverCli(agent, subprocess, { platform, lang, signal })
                return { id: agent.id, name: agent.name, status, candidates, ...(incomplete && { incomplete }), plan: installPlan(agent, platform, lang) }
              }))
              return signal.aborted ? null : items
            })
            if (!setup) {
              if (!res.destroyed) sendJson(res, 401, { ok: false, message: 'DSH session expired' })
              return
            }
            if (!res.destroyed) sendJson(res, 200, { ok: true, agents: setup })
            return
          }
          const result = ['assistant-add', 'assistant-trial', 'assistant-trial-preview', 'cli-relink'].includes(action)
            ? await runAssistantCommand(action, res, peer, admission.peer, signal => native.command(action, data, signal))
            : await native.command(action, data)
          if (!res.destroyed) sendJson(res, 200, { ok: true, ...result })
          return
        }
      }
      // Fixed names only: never resolve a path supplied by the request.
      const clientPath = Object.hasOwn(CLIENT_FILES, route) ? CLIENT_FILES[route] : null
      if (req.method === 'GET' && (clientPath || Object.hasOwn(ASSETS, route))) {
        let asset
        try {
          if (!bundleFiles.has(route)) {
            const file = clientPath || new URL(ASSETS[route], assetDirectory)
            bundleFiles.set(route, readFile(file).then(body => ({
              body, etag: '"' + createHash('sha256').update(body).digest('base64url') + '"',
            })))
          }
          asset = await bundleFiles.get(route)
        } catch {
          bundleFiles.delete(route)
          sendJson(res, 404, { ok: false, message: 'conductor asset not found' })
          return
        }
        const { body, etag } = asset
        const headers = { etag, 'cache-control': 'private, no-cache', vary: 'Cookie, Authorization' }
        if (matchesAssetTag(req.headers['if-none-match'], etag)) {
          res.writeHead(304, headers)
          res.end()
          return
        }
        res.writeHead(200, {
          ...headers,
          'content-type': route === '/client.css' ? 'text/css; charset=utf-8' :
            clientPath ? 'text/javascript; charset=utf-8' : route.endsWith('.svg') ? 'image/svg+xml' : 'image/webp',
          'content-length': body.length,
          'x-content-type-options': 'nosniff',
        })
        res.end(body)
        return
      }
      if (req.method === 'GET' && route === '/availability') {
        const id = url.searchParams.get('id')
        const selected = id === null ? probeAgents : probeAgents.filter((agent) => agent.id === id)
        if (selected.length === 0) {
          sendJson(res, 404, { ok: false, message: 'unknown agent' })
          return
        }
        let subprocess = null
        try { subprocess = getSubprocess() } catch { /* service unavailable */ }
        const availability = await Promise.all(selected.map((agent) => probeAgentAvailability(agent, subprocess, platform)))
        sendJson(res, 200, { ok: true, agents: availability })
        return
      }
      if (req.method === 'GET' && route === '/state') {
        sendJson(res, 200, { ...store.snapshot(), version, agents })
        return
      }
      if (req.method === 'GET' && route === '/run') {
        const result = store.detail(url.searchParams.get('id') ?? '')
        sendJson(res, result.ok ? 200 : 404, result)
        return
      }
      if (req.method === 'POST' && route === '/cancel') {
        const payload = await readJsonBody(req)
        const result = store.requestCancel(typeof payload.id === 'string' ? payload.id : '')
        sendJson(res, result.ok ? 200 : 404, result)
        return
      }
      if (req.method === 'POST' && route === '/settings') {
        const payload = await readJsonBody(req)
        const historyLimit = store.setHistoryLimit(payload.historyLimit)
        // The production store persists on every change, including this one.
        // Standalone handlers can provide their own settings persistence.
        persistSettings?.({ historyLimit, history: store.exportHistory() })
        sendJson(res, 200, { ok: true, settings: { historyLimit } })
        return
      }
      if (route === '/catalog' && req.method === 'GET') {
        if (!catalog) { sendJson(res, 503, { ok: false, message: '目录未启用' }); return }
        try {
          sendJson(res, 200, { ok: true, ...(await catalog()) })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          sendJson(res, 500, { ok: false, message })
        }
        return
      }
      /* ---- 群聊（指挥室） ---- */
      if (route === '/groups' && req.method === 'GET') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        sendJson(res, 200, groups.snapshot())
        return
      }
      if (route === '/group' && req.method === 'GET') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const result = groups.getGroup(url.searchParams.get('id') ?? '', {
          since: url.searchParams.get('since') ?? undefined,
        })
        sendJson(res, result.ok ? 200 : 404, result)
        return
      }
      if (route === '/group/create' && req.method === 'POST') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const payload = await readJsonBody(req)
        let leadSessionId = typeof payload.leadSessionId === 'string' ? payload.leadSessionId.trim() : ''
        // 建群顺手招一位主管：没有它，群里的消息无处可投。
        if (leadSessionId === '') {
          if (!bots) { sendJson(res, 503, { ok: false, message: '主管会话服务不可用。' }); return }
          const created = await bots.createBot({})
          if (!created.ok) { sendJson(res, 400, created); return }
          leadSessionId = created.sessionId
        }
        const group = groups.createGroup({
          title: payload.title,
          members: payload.members,
          leadSessionId,
        })
        if (leadSessionId !== '') {
          groups.appendMessage(group.id, { author: 'system', kind: 'system', text: '主管已就位' })
        }
        sendJson(res, 200, { ok: true, group })
        return
      }
      if (route === '/group/remove' && req.method === 'POST') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const payload = await readJsonBody(req)
        const result = groups.removeGroup(typeof payload.groupId === 'string' ? payload.groupId : '')
        sendJson(res, result.ok ? 200 : 404, result)
        return
      }
      if (route === '/group/message' && req.method === 'POST') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const payload = await readJsonBody(req)
        const groupId = typeof payload.groupId === 'string' ? payload.groupId : ''
        const text = typeof payload.text === 'string' ? payload.text : ''
        const view = groups.getGroup(groupId)
        if (!view.ok) { sendJson(res, 404, view); return }
        const message = groups.appendMessage(groupId, { author: 'user', kind: 'text', text })
        // `@名字` 直投该成员，`@所有人` 广播；没有点名就交给主管。
        const members = view.group.members ?? []
        const names = ['所有人', ...members.map(member => member.name)].sort((a, b) => b.length - a.length)
        const mentioned = new Set()
        // Match roster names literally, including spaces. Ignore email addresses.
        for (const at of text.matchAll(/@/gu)) {
          if (/[a-z\d._%+-]/i.test(text.charAt(at.index - 1))) continue
          const rest = text.slice(at.index + 1)
          const name = names.find(item => rest.startsWith(item) &&
            (rest.length === item.length || /[\s\p{P}]/u.test(rest[item.length])))
          if (name) mentioned.add(name)
        }
        const deliveries = []
        if (lead) {
          const broadcast = mentioned.has('所有人')
          for (const member of members) {
            if (!broadcast && !mentioned.has(member.name)) continue
            if (member.sessionId) {
              deliveries.push({ to: member.name, ...(await lead.deliver(member.sessionId, text)) })
            } else if (!broadcast) {
              deliveries.push({ to: member.name, ok: false, message: '这位成员尚未绑定会话。' })
            }
          }
          if (!deliveries.length) {
            const unknown = /^@(\S+)/u.exec(text.trimStart())
            if (broadcast || unknown) {
              deliveries.push({ to: broadcast ? '所有人' : unknown[1], ok: false, message: '没有可接收消息的匹配成员。' })
            } else {
              deliveries.push({ to: 'lead', ...(await lead.deliver(view.group.leadSessionId, text)) })
            }
          }
        }
        sendJson(res, 200, { ok: true, message, deliveries, delivery: deliveries[0] ?? null })
        return
      }
      if (route === '/group/avatar' && req.method === 'POST') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const { groupId, memberId, avatarIndex } = await readJsonBody(req)
        if (!Number.isInteger(avatarIndex) || avatarIndex < 0 || avatarIndex >= AGENTS.length) {
          sendJson(res, 400, { ok: false, message: '请选择列表里的头像。' })
          return
        }
        const updated = groups.updateMember(groupId, memberId, { avatarIndex })
        sendJson(res, 200, { ok: true, member: updated.members.find(m => m.id === memberId) })
        return
      }
      if (route === '/bot' && req.method === 'POST') {
        if (!groups || !bots) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const payload = await readJsonBody(req)
        const groupId = typeof payload.groupId === 'string' ? payload.groupId : ''
        const view = groups.getGroup(groupId)
        if (!view.ok) { sendJson(res, 404, view); return }
        const name = typeof payload.name === 'string' ? payload.name.trim() : ''
        if (name === '') { sendJson(res, 400, { ok: false, message: '给这位成员起个名字。' }); return }
        const created = await bots.createBot({
          provider: payload.provider,
          model: payload.model,
          cwd: payload.cwd,
        })
        if (!created.ok) { sendJson(res, 400, created); return }
        const updated = groups.addMember(groupId, {
          name,
          kind: 'native',
          role: payload.role,
          brief: payload.brief,
          avatarIndex: payload.avatarIndex,
          avatarChosen: Number.isInteger(payload.avatarIndex),
          sessionId: created.sessionId,
          model: created.model || payload.model,
        })
        groups.appendMessage(groupId, { author: 'system', kind: 'system', text: `${name} 入群` })
        const member = updated.members.find((m) => m.name === name) ?? null
        sendJson(res, 200, { ok: true, sessionId: created.sessionId, member })
        return
      }
      if (route === '/group/task' && req.method === 'POST') {
        if (!groups) { sendJson(res, 503, { ok: false, message: '群聊未启用' }); return }
        const payload = await readJsonBody(req)
        const groupId = typeof payload.groupId === 'string' ? payload.groupId : ''
        if (payload.action === 'update') {
          const task = groups.updateTask(groupId, payload.taskId, payload.patch ?? {})
          sendJson(res, 200, { ok: true, task })
          return
        }
        const task = groups.createTask(groupId, payload.task ?? {})
        sendJson(res, 200, { ok: true, task })
        return
      }
      sendJson(res, 404, { ok: false, message: 'unknown conductor route' })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      try {
        sendJson(res, 400, { ok: false, message })
      } catch { /* response already gone */ }
    }
  }
}

export function apply(ctx) {
  const saved = readSettings()
  const store = createRunStore({
    historyLimit: saved.historyLimit,
    history: saved.history,
    onHistoryChange: (history, historyLimit) => writeSettings({ historyLimit, history }),
  })

  // 指挥室：群聊是视图，任务卡是账本（docs/PLAN-commander.md §4.5）。
  const groups = createGroupStore({
    state: readGroups(),
    onChange: (state) => writeGroups(state),
  })
  const getController = () => ctx.get('sessionController')
  const lead = createLeadDelivery({ getController })
  const getCatalog = () => getBotCatalog(getController(), ctx.get('modelController'))
  const bots = createBotFactory({ getController, getAgents: () => ctx.get('agents'), getCatalog })

  const native = createNativeGroups({
    file: join(dirname(groupsPath()), 'conductor-native.json'), controller: getController, catalog: getCatalog, legacy: groups,
    cli: {
      agents: AGENTS.map(agent => ({
        id: agent.id, name: agent.name, bin: agent.argv[0], install: agent.install,
        modelsDiscovery: Boolean(agent.modelsArgv),
      })),
      timeouts: DISPATCH_TIMEOUT_MINUTES,
      getSubprocess() {
        const host = ctx.get('subprocess')
        if (!host?.resolveExecutable || !host.spawn) return host
        // Keep the host receiver intact and use the same resolver for the
        // fixed, user-confirmed trial as for regular dispatch.
        return {
          resolveExecutable: cmd => host.resolveExecutable(cmd),
          resolveLaunch: (id, cmd, signal) => resolveCliLaunch(AGENTS.find(item => item.id === id), host, cmd, process.platform, { signal }),
          spawn: spec => host.spawn(spec),
        }
      },
      trialArgv,
      async probeModels(options = {}) {
        const agent = AGENTS.find(entry => entry.id === options.agentId)
        if (!agent) return { ok: false, supported: false, error: '未知的 CLI 类型', models: [] }
        let subprocess = null
        try { subprocess = ctx.get('subprocess') } catch { /* service unavailable */ }
        return probeCliModels(agent, {
          executable: options.executable, subprocess, platform: process.platform, refresh: options.refresh === true,
          failureTtlMs: options.failureTtlMs ?? MODEL_PROBE_FAILURE_TTL_MS,
        })
      },
      check(connection) {
        const agent = AGENTS.find(entry => entry.id === connection.agentId)
        // Adding/checking one connection needs only its first usable program.
        return probeAgentAvailability(agent, ctx.get('subprocess'), process.platform, connection.executable, false)
      },
      run({ connection, cwd, task, signal, checkGrant, onProgress, confirmedCodexCwd, workspaceWrite }) {
        if (!cwd) throw Error('无法确定 CLI Bot 的会话工作目录')
        return tool.execute({ agent: connection.agentId, task, timeoutMinutes: connection.timeoutMinutes }, { signal }, { connection, cwd, checkGrant, onProgress, confirmedCodexCwd, workspaceWrite })
      },
    },
    workspaceRegistry: () => ctx.get('workspaceRegistry'),
    async teamWorkspace(path) {
      const registry = ctx.get('workspaceRegistry')
      if (!registry) return null
      return ((await registry.resolveByPath(path)) || (await registry.create(path, '指挥官群聊'))).id
    },
    async modelInfo({ provider, model }) {
      try { return await ctx.get('llm')?.resolveModelInfo(provider, model) }
      catch { return undefined }
    },
  })

  // 成员与主管的回合写回群：群消息是视图，这一层负责把视图喂饱。
  const bridge = createGroupBridge({
    groups,
    onError: (error) => console.error(`[conductor] group bridge skipped: ${error instanceof Error ? error.message : error}`),
  })
  // Minimal test contexts and headless compositions may not expose the event
  // bus; the bridge is optional, the tool and routes still work without it.
  if (typeof ctx.effect === 'function' && typeof ctx.on === 'function') {
    ctx.effect(() => ctx.on('llm/stream', (options, next) => native.stream(options, next)), 'conductor: native room relay')
    ctx.effect(() => ctx.on('session/event', (session, event) => {
      native.event(session?.id, event)
      bridge.handle(session?.id, event)
    }), 'dsh-agent-conductor: group bridge')
  }

  const tool = {
    name: 'conductor_dispatch',
    description:
      '派一件自包含的任务给外部 agent CLI（包括 Codex、Claude Code、Oh My Pi）在无头模式下执行，并把结果带回会话；支持 dryRun 先预览目标、工作目录和命令。CLI 未安装或未登录时会报错并附安装提示。适合：让另一家的编码代理做独立的研究、实现或分析。执行消耗对应 CLI 的登录额度。',
    parameters: {
      type: 'object',
      properties: {
        agent: {
          type: 'string',
          description: `目标 CLI 的 id：${AGENTS.map((e) => e.id).join(' / ')}`,
        },
        task: { type: 'string', description: '完整的自包含任务描述（对方看不到本会话上下文）。' },
        timeoutMinutes: { type: 'integer', enum: DISPATCH_TIMEOUT_MINUTES, description: '单次派遣时限（分钟），默认 30，长任务可指定 60 或 120。' },
        dryRun: { type: 'boolean', description: 'true 时只返回调度预览，不启动外部 CLI。' },
        workspaceWrite: { type: 'boolean', description: '设为 true 时允许本次任务在 CLI 工作目录内写入文件：Codex 使用 --sandbox workspace-write，Claude Code 使用 --permission-mode acceptEdits；默认 false（只读）。Antigravity CLI 打印模式本就可写。' },
      },
      required: ['agent', 'task'],
    },
    output: {
      schema: { type: 'string' },
      render(_args, value) { return [{ type: 'text', text: value }] },
    },
    timeoutMs: MAX_DISPATCH_MS + 30_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic',
      title: `指挥家 → ${args?.agent ?? '?'}`,
      kind: args?.dryRun === true ? 'read' : 'execute',
      rawInput: args,
    }),
    execute: withCodexApproval(ctx, async (args, exec, { connection, cwd: workingDirectory, checkGrant, onProgress, confirmedCodexCwd, workspaceWrite } = {}) => {
      if (native.inWorkflow(exec.agent?.id)) throw Error('协作期间不能额外派发 CLI 任务')
      if (typeof args?.task !== 'string' || args.task.trim() === '') {
        throw new Error('conductor_dispatch 需要非空 "task"。')
      }
      const { timeoutMinutes = 30 } = args
      if (!DISPATCH_TIMEOUT_MINUTES.includes(timeoutMinutes)) {
        throw new Error(`timeoutMinutes 可选：${DISPATCH_TIMEOUT_MINUTES.join(', ')}。`)
      }
      const agent = AGENTS.find((e) => e.id === args.agent)
      if (!agent) {
        throw new Error(`未知 agent "${args.agent}"；可用：${AGENTS.map((e) => e.id).join(', ')}`)
      }
      const allowWorkspaceWrite = connection ? workspaceWrite === true : args.workspaceWrite === true
      const argv = connection
        ? connectionArgv(agent, args.task, connection, { workspaceWrite: allowWorkspaceWrite })
        : buildArgv(agent, args.task, process.env, { workspaceWrite: allowWorkspaceWrite })
      const cwd = workingDirectory || resolveCwd(exec)
      if (confirmedCodexCwd !== undefined) {
        if (agent.id !== 'codex' || confirmedCodexCwd !== cwd || !checkGrant) throw Error('文件夹确认已失效。')
        argv.splice(2, 0, '--skip-git-repo-check')
      }
      if (args.dryRun === true) {
        const subprocess = ctx.get('subprocess')
        let previewArgv = argv
        if (subprocess && typeof subprocess.resolveExecutable === 'function') {
          try {
            previewArgv = await resolveArgv0(subprocess, agent, argv)
          } catch { /* preview keeps the template argv; real dispatch reports the install hint */ }
        }
        return renderPlan({ agent, task: args.task, cwd, argv: previewArgv, timeoutMinutes, workspaceWrite: allowWorkspaceWrite })
      }

      // Track every real dispatch for the 大肥鱼指挥官 panel; dry-runs are not runs.
      const run = store.begin({ agentId: agent.id, agentName: agent.name,
        task: connection ? 'CLI Bot 对话任务' : args.task, cwd, argv: connection ? [] : argv })
      const subprocess = ctx.get('subprocess')
      if (!subprocess) {
        store.finish(run.id, 'failed', { error: '宿主 subprocess 服务不可用' })
        throw new Error('宿主 subprocess 服务不可用')
      }
      let spawnArgv
      try {
        if (exec.signal?.aborted) throw new Error('已取消')
        spawnArgv = await resolveArgv0(subprocess, agent, argv)
        // Path lookup may yield while an owner changes the worker binding or grant.
        checkGrant?.()
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (exec.signal?.aborted || run.cancelRequested) {
          store.finish(run.id, 'cancelled')
          throw new Error(run.cancelRequested ? `${agent.name} 已被指挥官面板终止。` : '已取消')
        }
        store.finish(run.id, 'failed', { error: message })
        throw error
      }
      // Resolution can be asynchronous; do not start a CLI after cancellation.
      if (exec.signal?.aborted || run.cancelRequested) {
        store.finish(run.id, 'cancelled')
        throw new Error(run.cancelRequested ? `${agent.name} 已被指挥官面板终止。` : '已取消')
      }
      if (!connection) store.setArgv(run.id, spawnArgv)
      let child
      try {
        child = subprocess.spawn({
          argv: spawnArgv,
          cwd,
          stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' },
          graceMs: 15000,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const detail = `${agent.name} 启动失败：${message}。安装：${agent.install}`
        store.finish(run.id, 'failed', { error: detail })
        throw new Error(detail)
      }
      // Bound in-memory buffering without dropping the end of the stream: keep
      // the first MAX_OUTPUT_CHARS characters plus a rolling window of the last
      // OUTPUT_TAIL_CHARS, and count the true length. Agent CLIs print their
      // final answer last, so the tail is exactly the part that must survive.
      let out = ''
      let tail = ''
      let total = 0
      let errHead = ''
      let errTail = ''
      let errTotal = 0
      // Observation is optional and cannot affect execution. Only stdout counts
      // as output; account and tool diagnostics often arrive on stderr.
      let outputBytes = 0
      const progress = connection && typeof onProgress === 'function' && ((text) => {
        outputBytes += Buffer.byteLength(text)
        try { onProgress({ at: Date.now(), bytes: outputBytes }) } catch { /* detached view */ }
      })
      if (progress) progress('')
      child.stdout?.setEncoding?.('utf8')
      child.stdout?.on('data', (chunk) => {
        const text = typeof chunk === 'string' ? chunk : String(chunk)
        if (text === '') return
        total += text.length
        if (progress) progress(text)
        if (out.length < MAX_OUTPUT_CHARS) {
          const room = MAX_OUTPUT_CHARS - out.length
          out += text.length <= room ? text : text.slice(0, room)
        }
        tail = (tail + text).slice(-OUTPUT_TAIL_CHARS)
        store.noteOutput(run.id, 'stdout', text)
      })
      child.stderr?.setEncoding?.('utf8')
      child.stderr?.on('data', (chunk) => {
        const text = typeof chunk === 'string' ? chunk : String(chunk)
        if (text === '') return
        errTotal += text.length
        if (errHead.length < STDERR_HEAD_CHARS) {
          const room = STDERR_HEAD_CHARS - errHead.length
          errHead += text.length <= room ? text : text.slice(0, room)
        }
        errTail = (errTail + text).slice(-STDERR_TAIL_CHARS)
        store.noteOutput(run.id, 'stderr', text)
      })
      try { child.stdin?.end() } catch { /* 忽略 */ }
      // Tear down the whole process tree on cancel or when the time limit expires
      // so a hung agent CLI cannot outlive the tool call.
      const kill = () => { try { child.terminate?.() } catch { /* 忽略 */ } }
      store.attachCancel(run.id, kill)
      let timer
      const timedOut = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('TIMEOUT')), timeoutMinutes * 60_000)
      })
      let onAbort
      const aborted = new Promise((_, reject) => {
        if (!exec.signal) return
        onAbort = () => { kill(); reject(new Error('已取消')) }
        exec.signal.addEventListener('abort', onAbort, { once: true })
        if (exec.signal.aborted) onAbort()
      })
      try {
        const outcome = await Promise.race([child.done, aborted, timedOut])
        // The panel's 终止 button terminates the tree, but that still looks like
        // a normal exit; prefer the explanation the operator actually requested.
        if (run.cancelRequested) {
          store.finish(run.id, 'cancelled')
          throw new Error('CONDUCTOR_CANCELLED_BY_PANEL')
        }
        if (outcome && outcome.exitCode === null) {
          const signal = outcome.signal ? ` ${outcome.signal}` : ''
          const message = `${agent.name} 被信号${signal} 终止。`
          store.finish(run.id, 'terminated', { error: message })
          throw new Error(message)
        }
        if (outcome && outcome.exitCode !== 0) {
          const stderrText = formatStderr(errHead, errTail, errTotal).trim()
          if (confirmedCodexCwd === undefined && codexGitRefusal(agent, outcome, stderrText, total)) {
            const message = 'Codex 拒绝了当前工作目录。请选择受信任的 Git 项目或确认本次文件夹。\n' + stderrText.split(/\r?\n/).at(-1)
            throw Object.assign(Error(message), { code: 'CODEX_GIT_REQUIRED', cwd })
          }
          const detail = stderrText || clipOutput(out, tail, total)
          const message = `${agent.name} 退出码 ${outcome.exitCode}：${errorDetail(detail)}`
          store.finish(run.id, 'failed', { exitCode: outcome.exitCode, error: message })
          throw new Error(message)
        }
        store.finish(run.id, 'done', { exitCode: outcome?.exitCode ?? 0 })
      } catch (error) {
        kill()
        const message = error instanceof Error ? error.message : String(error)
        if (message === 'CONDUCTOR_CANCELLED_BY_PANEL' || run.cancelRequested) {
          store.finish(run.id, 'cancelled')
          throw new Error(`${agent.name} 已被指挥官面板终止。`)
        }
        if (message === '已取消') {
          store.finish(run.id, 'cancelled')
          throw error
        }
        if (message === 'TIMEOUT') {
          const summary = `${agent.name} 超时（${timeoutMinutes} 分钟），已请求终止进程。`
          const stdout = clipOutput(out, tail, total)
          const stderr = formatStderr(errHead, errTail, errTotal).trim()
          store.finish(run.id, 'timeout', { error: summary })
          const partialOutput = [
            stdout && `超时前 stdout：\n${stdout}`,
            stderr && `超时前 stderr：\n${stderr}`,
          ].filter(Boolean).join('\n\n')
          throw Object.assign(new Error([summary, partialOutput].filter(Boolean).join('\n\n')), { summary, partialOutput })
        }
        if (error?.code === 'CODEX_GIT_REQUIRED') {
          store.finish(run.id, 'failed', { exitCode: 1, error: message })
          throw error
        }
        if (/exitCode|退出码/.test(message)) {
          // `child.done` itself may reject with an exit-code diagnostic. The
          // explicit non-zero path has already settled, so finish is a no-op
          // there; otherwise ensure the panel does not retain a phantom run.
          store.finish(run.id, 'failed', { error: message })
          throw error
        }
        if (/ENOENT|not found/i.test(message)) {
          const hint = `${agent.name} 未安装（或不在 PATH）。安装：${agent.install}`
          store.finish(run.id, 'failed', { error: hint })
          throw new Error(hint)
        }
        store.finish(run.id, 'failed', { error: message })
        throw error
      } finally {
        clearTimeout(timer)
        if (onAbort) exec.signal?.removeEventListener?.('abort', onAbort)
      }
      return clipOutput(out, tail, total)
    }),
  }

  try {
    ctx.tools.register(tool)
  } catch (error) {
    console.error(`[conductor] conductor_dispatch registration skipped: ${error}`)
  }

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_suggest_preference',
    description: '在群成员会话中向用户建议一条可跨项目复用的偏好。只写提炼的规则，须用户确认后生效。',
    parameters: { type: 'object', properties: { rule: { type: 'string' } }, required: ['rule'] },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute(args, exec) { native.suggest(exec.agent?.id, args.rule); return '已提交本群确认' },
  })

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_review_paragraph',
    description: '读取当前群审校稿中由用户点名的段落。仅在用户给出段落编号时使用。',
    parameters: { type: 'object', properties: { paragraphId: { type: 'string' } }, required: ['paragraphId'] },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: (args, exec) => native.reviewTool(exec.agent?.id, args),
  }, { when: ({ agent }) => native.canReview(agent.id) })

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_review_note',
    description: '把意见写入本群审校稿指定段落的旁批。revision 使用读取段落时的版本，replacement 是可选的完整替换段落。',
    parameters: { type: 'object',
      properties: { paragraphId: { type: 'string' }, revision: { type: 'integer' }, text: { type: 'string' }, replacement: { type: 'string' } },
      required: ['paragraphId', 'revision', 'text'] },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: (args, exec) => native.reviewTool(exec.agent?.id, args, true),
  }, { when: ({ agent }) => native.canReview(agent.id) })

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_delegate',
    description: '主管在当前群指派一批明确的子任务。成员并行完成，工具返回每人的结果或失败原因。随后向用户汇总。',
    parameters: {
      type: 'object',
      required: ['assignments'],
      properties: {
        assignments: {
          type: 'array', minItems: 1, maxItems: 7,
          items: { type: 'object', required: ['memberId', 'goal'], properties: {
            memberId: { type: 'string', description: '本群可委派成员的 ID' },
            goal: { type: 'string', description: '该成员要完成的一项具体任务' },
            acceptanceCriteria: { type: 'string', description: '可选：该任务的明确验收标准，用于后续核验' },
            maxAttempts: { type: 'integer', minimum: 1, maximum: 5, description: '可选：本项提交次数上限（含首稿），只能调低本群上限。' },
          } },
        },
      },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    timeoutMs: ASSIGNMENT_TIMEOUT_MS,
    execute: (args, exec) => native.delegate(exec.agent?.id, args.assignments, exec.signal),
  }, { when: ({ agent }) => native.canDelegate(agent.id) })

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_review_assignment',
    description: '主管逐项核验最新稿。approve 表示通过，reject 记录修改意见。建议模式只给出意见，自动模式按群内权限和次数限制返工。需要确认或达到上限时请停止新增派工并汇总。',
    parameters: {
      type: 'object',
      required: ['taskId', 'verdict', 'reviewNote'],
      properties: {
        taskId: { type: 'string', description: '要核验的分工任务 ID（来自 conductor_delegate 返回值）' },
        verdict: { type: 'string', enum: ['approve', 'reject'], description: 'approve 通过，reject 提出修改要求' },
        reviewNote: { type: 'string', description: '核验通过依据或未通过原因' },
        fixInstructions: { type: 'string', description: '当 verdict 为 reject 时必填：给执行成员的具体修改要求' },
        reassignTo: { type: 'string', description: '自动返工时可改派给本群另一位成员。CLI 自动返工需用户在群设置中单独开启。' },
      },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    timeoutMs: ASSIGNMENT_TIMEOUT_MS,
    execute: (args, exec) => native.reviewAssignment(exec.agent?.id, args, exec.signal),
  }, { when: ({ agent }) => native.canReviewAssignment(agent.id) })

  if (ctx.on && ctx.effect) ctx.tools.register({
    name: 'conductor_read_assignment',
    description: '分页读取本轮某项分工任务已保存的输出（最多保存 20000 字；当 conductor_delegate 预览超过 4800 字被截断时使用）。',
    parameters: {
      type: 'object',
      required: ['taskId'],
      properties: {
        taskId: { type: 'string', description: '分工任务 ID' },
        offset: { type: 'integer', description: '起始字符偏移，默认 0' },
        limit: { type: 'integer', description: '读取字符数上限，默认 4800，最大 20000' },
      },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: (args, exec) => native.readAssignment(exec.agent?.id, args),
  }, { when: ({ agent }) => native.canDelegate(agent.id) })

  // Panel data route is optional: a CLI-only profile has no web server, and the
  // bundle must still load so conductor_dispatch keeps working there.
  if (typeof ctx.inject === 'function') {
    // Cordis resolves this.authentication inside connection.admit in the caller's scope.
    ctx.inject(['webServer', 'connection', 'connection.authentication'], (webCtx) => {
      webCtx.effect(() => {
        const handler = createConductorHandler({
          connection: webCtx.connection,
          store,
          groups,
          lead,
          bots,
          catalog: getCatalog, native,
          version: PACKAGE_VERSION,
          agents: AGENTS.map((agent) => ({ id: agent.id, name: agent.name })),
          persistSettings: null,
          getSubprocess: () => ctx.get('subprocess'),
        })
        const unregister = webCtx.webServer.register({ kind: 'prefix', path: CONDUCTOR_PREFIX, auth: 'required', handler })
        const stopQuestions = ctx.on?.('user-questions/request',
          (request, next) => native.askGroupQuestion(request, next), { global: true, prepend: true })
        const stopApprovals = ctx.on?.('approval/request',
          (request, next) => native.observeApproval(request, next), { global: true, prepend: true })
        return () => { stopApprovals?.(); stopQuestions?.(); unregister() }
      }, 'dsh-agent-conductor: /conductor routes')
    })
  }
}
