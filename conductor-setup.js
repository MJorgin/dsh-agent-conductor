// Local setup is a read-only operation. Candidate locations are fixed by the
// plugin, and DSH's subprocess service validates every executable. No provider
// command (including --version), shell, login file or model is involved.
import { realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'

const isShim = (platform, file) => platform === 'win32' && /\.(cmd|bat)$/i.test(file)
const isMissing = error => error?.code === 'ENOENT' ||
  /ENOENT|not found|cannot find|not installed|is not an executable file|未找到|不存在|未安装/i.test(error?.message ?? String(error))
const pathFor = platform => platform === 'win32' ? win32 : posix

// The directory list is intentionally bounded. Never enumerate a workspace
// (including node_modules/.bin), a package cache or the user's home directory.
function* binaryLocations(agent, platform, home) {
  const bin = agent.argv[0]
  yield ['path', bin]
  if (!Object.hasOwn(guides, agent.id) || !/^[a-z0-9-]+$/.test(bin)) return
  const path = pathFor(platform)
  const user = path.isAbsolute(home) ? home : null
  if (platform === 'win32') {
    if (!user) return
    for (const dir of ['.local/bin', '.bun/bin', 'AppData/Local/Microsoft/WinGet/Links', 'scoop/shims',
      'AppData/Local/Microsoft/WindowsApps', 'AppData/Roaming/npm']) {
      yield ['user', path.join(user, dir, bin + '.exe')]
    }
    if (agent.id === 'opencode') yield ['user', path.join(user, '.opencode/bin/opencode.exe')]
    if (agent.id === 'kimi') yield ['user', path.join(user, '.kimi-code/bin/kimi.exe')]
    return
  }
  if (platform === 'darwin' && agent.id === 'codex') {
    for (const root of ['/Applications', ...(user ? [path.join(user, 'Applications')] : [])]) {
      for (const app of ['Codex.app', 'ChatGPT.app']) {
        for (const part of ['codex', 'codex-cli/bin/codex', 'codex-cli/CodexCLI.app/Contents/MacOS/codex']) {
          yield ['app', path.join(root, app, 'Contents/Resources', part)]
        }
      }
    }
  }
  if (user) {
    const dirs = ['.local/bin', '.npm-global/bin', '.bun/bin', '.volta/bin',
      platform === 'darwin' ? 'Library/pnpm' : '.local/share/pnpm']
    if (agent.id === 'opencode') dirs.push('.opencode/bin')
    if (agent.id === 'kimi') dirs.push('.kimi-code/bin')
    for (const dir of dirs) yield ['user', path.join(user, dir, bin)]
  }
  if (platform === 'darwin') yield ['system', '/opt/homebrew/bin/' + bin]
  for (const dir of ['/usr/local/bin', '/usr/bin']) yield ['system', path.join(dir, bin)]
}

// An npm shim is not a program. Persist the selected package script, never
// node.exe itself, so changing PATH cannot silently rebind a saved assistant.
const codeBuddyScript = ['node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy']
const scriptSuffix = /[\\/]node_modules[\\/]@tencent-ai[\\/]codebuddy-code[\\/]bin[\\/]codebuddy$/i
const isScript = async file => (await stat(file)).isFile()

function* locations(agent, platform, home, env) {
  const bin = agent.argv[0]
  const windowsBuddy = platform === 'win32' && agent.id === 'workbuddy'
  if (windowsBuddy && win32.isAbsolute(bin) && scriptSuffix.test(bin)) {
    yield ['path', bin, true]
    return
  }
  yield* binaryLocations(agent, platform, home)
  if (agent.id !== 'workbuddy' || bin !== 'codebuddy') return
  if (windowsBuddy) {
    yield ['path', 'codebuddy.exe']
    // npm's Windows prefix need not be on the desktop host's PATH.
    const dirs = new Map()
    function add(dir, source, child = '') {
      const root = dir?.trim().replace(/^"|"$/g, '')
      if (!root || !win32.isAbsolute(root) || dirs.size >= 64) return
      const path = root.startsWith('/') && process.platform !== 'win32' ? posix : win32
      const script = path.join(root, child, ...codeBuddyScript)
      if (!dirs.has(script.toLowerCase())) dirs.set(script.toLowerCase(), [source, script, true])
    }
    add(env.APPDATA, 'user', 'npm')
    add(env.ProgramFiles, 'system', 'nodejs')
    add(env.ProgramW6432, 'system', 'nodejs')
    for (const dir of (env.PATH ?? env.Path ?? '').split(';')) add(dir, 'path')
    yield* dirs.values()
  }
  yield* binaryLocations({ ...agent, argv: ['workbuddy'] }, platform, home)
}

async function codeBuddyLaunch(file, subprocess, signal, checkScript) {
  if (!win32.isAbsolute(file)) return
  const script = scriptSuffix.test(file) ? file
    : /^(codebuddy|codebuddy-code|cbc)(?:\.cmd|\.ps1)?$/i.test(win32.basename(file))
      ? win32.join(win32.dirname(file), ...codeBuddyScript) : null
  if (!script || !await checkScript(script)) return
  signal.throwIfAborted()
  const node = await subprocess.resolveExecutable('node', undefined, signal)
  if (typeof node !== 'string' || !win32.isAbsolute(node) || !/^node\.exe$/i.test(win32.basename(node))) return
  return { script, node }
}

const labels = {
  zh: { path: '系统默认', app: '应用自带', user: '当前用户', system: '系统目录' },
  en: { path: 'Default', app: 'Bundled with app', user: 'Current user', system: 'System directory' },
}

async function lookup(agent, subprocess, { platform, home, lang, all, signal, candidates, env, checkScript }) {
  const seen = new Set()
  let unsupported, unknown = false
  for (const [source, command, script] of locations(agent, platform, home, env)) {
    signal.throwIfAborted()
    let executable, node
    try {
      executable = script ? command : await subprocess.resolveExecutable(command, undefined, signal)
      if (platform === 'win32' && agent.id === 'workbuddy' && typeof executable === 'string' && executable) {
        // npm also writes extensionless and PowerShell shims. Never mistake
        // any shim, or Node on its own, for the selected native CLI.
        const name = win32.basename(executable)
        if (!/\.exe$/i.test(name) || /^node\.exe$/i.test(name)) {
          if (!script) unsupported ||= executable
          const launch = await codeBuddyLaunch(executable, subprocess, signal, checkScript)
          if (!launch) continue
          executable = launch.script
          node = launch.node
        }
      }
    } catch (error) {
      if (isMissing(error)) continue
      // A failed provider is not permission to choose a different program.
      unknown = true
      break
    }
    if (typeof executable !== 'string' || !executable.trim()) {
      unknown = true
      break
    }
    if (isShim(platform, executable)) {
      unsupported ||= executable
      continue
    }
    if (!all) return { executable, ...(node && { node }), status: pathFor(platform).isAbsolute(executable) ? 'available' : 'unknown', candidates }
    if (!pathFor(platform).isAbsolute(executable)) {
      unknown = true
      break
    }
    // The first result is usable even if resolving aliases on another
    // volume stalls. Deduplication is only needed for additional choices.
    const candidate = { executable, source, label: labels[lang][source] }
    const first = !candidates.length
    if (first) candidates.push(candidate)
    const target = platform === process.platform ? await realpath(executable).catch(() => executable) : executable
    signal.throwIfAborted()
    // The macOS bundle ships a shell launcher alongside its nested binary.
    // They share one installation even though realpath cannot unwrap scripts.
    // Preserve the first usable entry (normally PATH) and keep apps distinct.
    const key = platform === 'darwin' && agent.id === 'codex'
      ? target.replace(/(\/(?:ChatGPT|Codex)\.app\/Contents\/Resources\/codex-cli)\/CodexCLI\.app\/Contents\/MacOS\/codex$/, '$1/bin/codex')
      : platform === 'win32' ? target.toLowerCase() : target
    if (seen.has(key)) continue
    seen.add(key)
    if (!first) candidates.push(candidate)
  }
  const status = candidates.length ? 'available' : unsupported ? 'unsupported' : unknown ? 'unknown' : 'missing'
  return { candidates, executable: unsupported, status, ...(unknown && candidates.length && { incomplete: true }) }
}

export async function discoverCli(agent, subprocess, {
  platform = process.platform, home = homedir(), env = process.env, checkScript = isScript, lang = 'zh', all = true, timeoutMs = 3000, signal,
} = {}) {
  const unknown = { status: 'unknown', candidates: [] }
  if (!subprocess?.resolveExecutable || signal?.aborted) return unknown
  const controller = new AbortController()
  const stop = AbortSignal.any(signal ? [signal, controller.signal] : [controller.signal])
  const candidates = []
  let timer
  const timeout = new Promise(resolve => {
    // A caller cancellation invalidates the entire request. Only our own
    // deadline may return a snapshot of previously verified locations.
    stop.addEventListener('abort', () => resolve(!signal?.aborted && candidates.length
      ? { status: 'available', candidates: candidates.slice(), incomplete: true }
      : unknown), { once: true })
    timer = setTimeout(() => controller.abort(), timeoutMs)
  })
  try {
    const result = await Promise.race([lookup(agent, subprocess, { platform, home, lang, all, signal: stop, candidates, env, checkScript }), timeout])
    return signal?.aborted ? unknown : result
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

// Trials, previews and dispatch use the same validated argv prefix. Shell
// wrappers are never run, and an explicit path never searches other prefixes.
export async function resolveCliLaunch(agent, subprocess, command, platform = process.platform, options = {}) {
  if (platform !== 'win32' || agent?.id !== 'workbuddy') {
    return [await resolveCliProgram(agent, subprocess, command, platform)]
  }
  const target = { ...agent, argv: [command] }
  const { executable, node, status } = await discoverCli(target, subprocess, { ...options, platform, all: false })
  if (status === 'available') return node ? [node, executable] : [executable]
  if (status === 'unsupported') throw Object.assign(Error('未找到可用的 CodeBuddy 程序，请检查 Node.js 和官方 CLI。'), { code: 'CLI_UNSUPPORTED' })
  if (status === 'missing') throw Error('program not found on PATH or in known locations')
  throw Object.assign(Error('program lookup unavailable'), { code: 'CLI_LOOKUP_UNAVAILABLE' })
}

// The normal PATH success case costs exactly one host lookup. An explicit
// connection never falls through to another installation if its path breaks.
export async function resolveCliProgram(agent, subprocess, command, platform = process.platform) {
  if (!agent || command !== agent.argv?.[0] || pathFor(platform).isAbsolute(command)) {
    return subprocess.resolveExecutable(command)
  }
  const { executable, status } = await discoverCli(agent, subprocess, { platform, all: false })
  if (executable) return executable
  if (status === 'missing') throw Error('program not found on PATH or in known locations')
  throw Object.assign(Error('program lookup unavailable'), { code: 'CLI_LOOKUP_UNAVAILABLE' })
}

// The reference and the package must stay tied to the same CLI. A vendor
// without a confirmed package for this platform gets a manual handoff.
// These are display-only instructions. Nothing here accepts installer input.
const guides = {
  codex: { url: 'https://github.com/openai/codex#installing-and-running-codex-cli', npm: '@openai/codex' },
  'claude-code': { url: 'https://code.claude.com/docs/en/quickstart', brew: '--cask claude-code', winget: 'Anthropic.ClaudeCode' },
  trae: { url: 'https://docs.trae.cn/cli_get-started-with-trae-cli?lang=zh' },
  opencode: { url: 'https://opencode.ai/docs/', npm: '@opencode/cli' },
  gemini: { url: 'https://geminicli.com/docs/get-started/installation/', npm: '@google/gemini-cli' },
  antigravity: { url: 'https://antigravity.google/docs/getting-started/?app=antigravity&tab=cli' },
  cursor: { url: 'https://prod.cursor.com/blog/cli' },
  kimi: { url: 'https://moonshotai.github.io/kimi-code/en/guides/getting-started.html', npm: '@moonshot-ai/kimi-code' },
  qwen: { url: 'https://github.com/QwenLM/qwen-code', npm: '@qwen-code/qwen-code' },
  copilot: { url: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli',
    npm: '@github/copilot', winget: 'GitHub.Copilot' },
  workbuddy: { url: 'https://www.codebuddy.cn/docs/cli/quickstart', npm: '@tencent-ai/codebuddy-code' },
  grok: { url: 'https://x.ai/cli' },
  omp: { url: 'https://github.com/can1357/oh-my-pi', brew: 'can1357/tap/omp', bun: '@oh-my-pi/pi-coding-agent' },
}

export function installPlan(agent, platform, lang) {
  const { url, npm, brew, winget, bun } = guides[agent.id]
  const os = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[platform] || platform
  const bin = agent.argv[0]
  const zh = lang === 'zh'
  const say = (cn, en) => zh ? cn : en
  let source = new URL(url).hostname
  let command = ''
  let location = say('先在官方安装说明中确认位置', 'Confirm the destination in the official instructions first')
  if (agent.id === 'workbuddy' && platform === 'win32') {
    source = 'npm · ' + npm
    command = 'npm install --global ' + npm
    location = say('当前用户的 npm 全局目录', 'Current user’s global npm directory')
  } else if (npm && (platform === 'darwin' || platform === 'linux')) {
    source = 'npm · ' + npm
    command = 'npm install --global --prefix "$HOME/.local" ' + npm
    location = '~/.local/bin/' + bin
  } else if (brew && platform === 'darwin') {
    source = 'Homebrew · ' + brew.replace('--cask ', '')
    command = 'brew install ' + brew
    location = say('Homebrew 的 bin 目录', 'Homebrew bin directory')
  } else if (winget && platform === 'win32') {
    source = 'WinGet · ' + winget
    command = 'winget install --id ' + winget + ' --exact'
    location = say('确认 WinGet 包和目标位置', 'Confirm the WinGet package and destination')
  } else if (bun && platform === 'linux') {
    source = 'Bun · ' + bun
    command = 'bun install -g ' + bun
    location = say('默认在 ~/.bun/bin 目录', 'Usually in ~/.bun/bin')
  } else if (agent.id === 'antigravity' && ['darwin', 'linux'].includes(platform)) {
    location = '~/.local/bin/agy'
  }
  let steps = command
    ? say('先核对 ' + os + ' 的系统要求、依赖和已有版本，再确认安装。', 'Check ' + os + ' requirements, dependencies and existing versions before confirming.')
    : say('在官方页面核对 ' + os + ' 版的 ' + bin + '，按说明获取程序。如果名称不符，请先停止。',
      'Check the official ' + os + ' instructions for ' + bin + '. Stop if the executable name does not match.')
  if (agent.id === 'antigravity') {
    steps = say('在官网选择 CLI 和 ' + os + '。先核对安装脚本和保存位置，安装后查找 agy。',
      'Choose CLI and ' + os + ' on the official site. Review the installer and destination, then look for agy.')
  }
  if (agent.id === 'workbuddy') {
    steps += say('安装后运行 codebuddy，输入 /login 登录。', ' Run codebuddy and enter /login after installation.')
    if (platform === 'win32') {
      steps += say('指挥官会查找原生程序，或用 Node.js 启动官方脚本。', ' Commander can use the native program or launch the official script with Node.js.')
    }
  } else if (platform === 'win32') {
    steps += say('请选择原生 .exe 程序，无法直接启动 .cmd 或 .bat。', ' Use a native .exe file. The host cannot launch .cmd or .bat files directly.')
  }
  const permission = say('使用当前用户权限。需要提权时先停止。', 'Use the current account and stop if elevation is required.')
  const impact = say('可能下载依赖、运行安装脚本及写入程序文件。不得覆盖已有配置。', 'May download dependencies, run install scripts and write program files. Preserve existing settings.')
  const verify = say('回到「添加本机助手」查找 ' + bin + '。核对位置后添加，可选试聊。', 'Return to Local assistants, look for ' + bin + ', verify its location, then add it. A trial is optional.')
  const prompt = say(
    '请帮我在 ' + os + ' 上接入 ' + agent.name + '（' + bin + '）。先只读检查本机已有的程序和应用内置版本。如已安装，告诉我如何接入，别重复安装。' +
      '若确实缺少，请核对官方指南（' + url + '）。' + (command ? '候选命令为「' + command + '」。' : '') +
      '先说明来源、版本、命令、目标位置、权限和影响，等待我确认后再安装。不要读取登录凭证、提权、覆盖文件或改动其他工具。完成后告诉我怎样验证。',
    'Help me connect ' + agent.name + ' (' + bin + ') on ' + os + '. First check installed and bundled tools read-only. Reuse existing software. ' +
      'If missing, verify the official guide (' + url + '). ' + (command ? 'Consider using `' + command + '`. ' : '') +
      'Explain the source, version, command, destination, permissions and impact. Wait for me to confirm before installing. Never read credentials, elevate, overwrite files or change other tools. Explain how to verify.')
  return { url, command, source, location, permission, impact, verify, steps, prompt }
}
