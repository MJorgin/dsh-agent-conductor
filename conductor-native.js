import { collaboration, modeName, newWorkflow, prefixPattern, runWorkflow, workflowView } from './conductor-collaboration.js'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { matchProviderId } from './vendor/ds-bot/provider-logo-data.js'
import { modelPortrait, MODEL_PORTRAITS } from './conductor-portraits.js'
import { nameProblem } from './vendor/ds-bot/mentions.js'
import { displayName, recipients, selectedLabel } from './conductor-recipients.js'
import { APPROVAL_WAIT_MS, deliveryClock, trackApprovals } from './conductor-approval.js'
import { contextTail } from './conductor-history.js'
import { assignmentAttention, assignmentRecovery, repeatPrompt } from './conductor-assignment.js'
import { createAssistantTrial } from './conductor-trial.js'
import { createRoomMonitor, deliveryFlags, deliveryTarget, latestTasks, pendingSuggestion, previewLine, reviewAttention, reviewSummary, roomFeed, settledTasks, workDetails } from './conductor-room-view.js'
import { MAX_DELEGATE_CALLS, MAX_TASKS_PER_ROUND, TASK_REPLY_STORAGE_LIMIT, buildReworkPrompt, createTaskRecord, formatReviewCard, normalizeMaxAttempts, readTaskOutput, recentWork, reviewModeOf, reviewSettings, serializeTaskResult } from './conductor-review-loop.js'

export { displayName, recipients } from './conductor-recipients.js'

const clean = (value, limit = 120) => String(value ?? '').trim().slice(0, limit)
/** Reasoning effort levels accepted by the native Antigravity CLI (agy --effort). */
const CLI_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']

function raceWithSignal(promise, signal) {
  if (!signal) return promise
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
    signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value) },
      error => { signal.removeEventListener('abort', onAbort); reject(error) },
    )
  })
}

/**
 * Merge a CLI connection's defaults with a Bot's overrides, then drop an
 * inherited Antigravity effort when discovery confirms the final effective
 * model does not support it. Unknown/offline models and explicit Bot overrides
 * are never blocked or silently discarded.
 */
async function resolveEffectiveCliConnection(connection, profile, probeModels, signal) {
  const botModel = typeof profile?.cliModel === 'string' ? profile.cliModel.trim() : ''
  const botEffort = typeof profile?.reasoningEffort === 'string' ? profile.reasoningEffort.trim() : ''
  const effectiveConnection = {
    ...connection,
    ...(botModel ? { model: botModel } : {}),
    ...(botEffort ? { effort: botEffort } : {}),
  }
  const effectiveModel = typeof effectiveConnection.model === 'string' ? effectiveConnection.model.trim() : ''
  const effectiveEffort = typeof effectiveConnection.effort === 'string' ? effectiveConnection.effort.trim() : ''
  const effortInherited = !botEffort && effectiveEffort !== ''
  if (
    connection.agentId === 'antigravity' &&
    effectiveModel !== '' &&
    effortInherited &&
    typeof probeModels === 'function'
  ) {
    signal?.throwIfAborted()
    let discovery
    try {
      const probe = Promise.resolve().then(() => probeModels({
        agentId: connection.agentId,
        executable: connection.executable || '',
        refresh: false,
      }))
      probe.catch(() => {})
      discovery = await raceWithSignal(probe, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      // Offline or failed discovery must never block dispatch or manual values.
    }
    signal?.throwIfAborted()
    if (discovery?.ok === true && discovery.supported !== false && Array.isArray(discovery.models)) {
      const key = effectiveModel.toLowerCase()
      const entry = discovery.models.find(item => typeof item?.id === 'string' && item.id.trim().toLowerCase() === key)
      const offered = Array.isArray(entry?.efforts)
        ? entry.efforts
          .map(level => typeof level === 'string' ? level.trim().toLowerCase() : '')
          .filter(level => CLI_EFFORT_LEVELS.includes(level))
        : []
      if (offered.length > 0 && !offered.includes(effectiveEffort.toLowerCase())) {
        effectiveConnection.effort = ''
      }
    }
  }
  return effectiveConnection
}
const REVIEW_LIMIT = 24_000
function validateAvatar(value) {
  const match = typeof value === 'string' && value.length < 150000 && /^data:image\/(webp|png);base64,([a-z0-9+/]+={0,2})$/i.exec(value)
  if (!match) throw Error('头像需要为有效的 PNG 或 WebP')
  const [, type, data] = match
  const bytes = Buffer.from(data, 'base64')
  const valid = type === 'webp'
    ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    : bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  if (!valid) throw Error('头像数据无效')
  return value
}

function openDatabase(file) {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { bots: [], rooms: [], projects: {} }
  function save(snapshot = state) {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = file + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 })
    renameSync(tmp, file)
  }
  return { state, save }
}

const DELIVERY_IDLE_MS = 5 * 60_000
const DELIVERY_MAX_MS = 120 * 60_000
const span = ms => ms >= 60_000 ? Math.round(ms / 60_000) + ' 分钟' : Math.round(ms / 1000) + ' 秒'

// A binding is a period in a group's life, not a workspace ID. Even A → B → A
// starts fresh. The DSH transcript remains in the same user-facing session.
const sameProject = (room, item) => room.direct || item.projectEpoch === room.projectEpoch
const currentRows = (room, items) => (items || []).filter(item => sameProject(room, item))
const projectInfo = ({ projectEpoch, projectChangedAt, projectChangedReason, projectChangedFrom }) =>
  ({ projectEpoch, projectChangedAt, projectChangedReason, projectChangedFrom })
const oldDelivery = '这条消息属于之前的项目，不能在当前项目重试'
const expiredDelivery = '这条消息的投递记录已过期，请重新发送'
const retryChanged = '投递状态已变更，请重新确认'
const singleRetryPrefix = '仅重试失败投递 · '
const batchRetryPrefix = '重试已确认的失败投递 · '
const botMarker = (room, id, summaryId) => '[conductor-bot:' + id +
  (room.projectChangedAt || summaryId ? ':' + room.projectEpoch : '') + (summaryId ? ':' + summaryId : '') + ']: #\n\n'

function rotateProject(room, reason) {
  delete room.previewSource
  room.projectChangedFrom = room.workspaceId || ''
  room.projectChangedAt = Date.now()
  room.projectChangedReason = reason
  room.projectEpoch = randomUUID()
  room.allowCliRework = false
  delete room.cliReworkGrant
  room.cliWriteAccess = false
  delete room.cliWriteAccessAt
  for (const member of room.members) {
    if (member.sessionId) (room.previousSessions ??= []).push(member.sessionId)
    delete member.sessionId
    delete member.lastSeen
  }
}

export function createNativeGroups({ file, controller, catalog, legacy, modelInfo, workspaceRegistry, teamWorkspace, cli, delivery = {} }) {
  const { state, save: persist } = openDatabase(file)
  // Version reads, never writes. Transient status (questions, retries, workers)
  // changes between saves. A new instance must also invalidate browser tokens.
  const instance = randomUUID()
  let revision = 0
  function invalidateViews() { revision++ }
  function save() {
    invalidateViews()
    persist()
  }
  const directs = state.directs ??= []
  const connections = state.cliConnections ??= []
  // One lock per conversation and Bot. Keep only the binding at dispatch
  // time so a later Bot edit cannot move a live task to another connection.
  const runningCli = new Map()
  const openingDirect = new Map()
  const migrating = new Set()
  const creating = new Set()
  const pending = new Map()
  const groupQuestions = new Map()
  // This is not a DSH tool approval. It only resumes a single live Codex
  // invocation, never a saved task, a later turn, or a batch retry.
  const codexFolders = new Map()
  const folderRequests = room => [...codexFolders.values()].filter(item => item.room === room &&
    item.entry.projectEpoch === room.projectEpoch)
  const approvals = trackApprovals(pending, invalidateViews)
  const approvalMs = delivery.approvalMs ?? APPROVAL_WAIT_MS
  const active = new Map()
  // A retry retains the previous error until it settles. Neither that error
  // nor a Bot doing unrelated work tells us whether this target is running.
  const delivering = new WeakSet()
  const retrying = new WeakSet()
  const modeTickets = new WeakMap()
  // Ordinary one-off sends have no workflow. Keep their avatar override
  // only for the live delivery, never in room settings or saved rounds.
  const standardOverrides = new WeakSet()
  const stageGuards = new WeakMap()
  const retryTickets = new WeakMap()
  const monitor = createRoomMonitor({ delivering, waitingFor, latestRetry, deliveryId, taskReviewStatus })
  const deliveryIdleMs = delivery.idleMs ?? DELIVERY_IDLE_MS
  const deliveryMaxMs = delivery.maxMs ?? DELIVERY_MAX_MS
  let creatingTeamWorkspace
  let recovered = false
  // Older versions didn't record which binding produced a round. Keep the
  // data for the owner, but never guess its origin or resume a worker.
  for (const room of state.rooms) if (!room.projectEpoch) {
    if (room.rounds.length || room.admissions?.length || room.members.some(m => m.sessionId) ||
        room.reviews?.length || room.suggestions?.length || room.cliReworkGrant || room.allowCliRework) {
      rotateProject(room, 'upgrade')
    } else room.projectEpoch = randomUUID()
    recovered = true
  }
  for (const room of [...state.rooms, ...directs]) for (const round of room.rounds) for (const target of round.targets) {
    if (round.workflow?.state === 'running') {
      const reason = '上次协作中断，请先核对已交付的内容和外部执行情况。'
      Object.assign(round.workflow, { state: 'interrupted', reason, endedAt: Date.now() })
      for (const entry of round.workflow.entries) if (!entry.endedAt) entry.error = reason
      target.reply = reason
      recovered = true
    }
    if (!target.reply && target.requestId && !target.error) {
      target.error = '群聊上次中断，可从群详情重试'
      recovered = true
    }
    // 失败过的投递不再复用上一次的 requestId：重试必须算一次新投递，否则成员会话里
    // 上一轮的 turn/end 会在历史回放时被当成这一轮的结局，重试当场失败。
    if (target.error && (target.requestId || target.contextId)) {
      delete target.requestId
      delete target.contextId
      recovered = true
    }
    for (const task of target.tasks || []) if (task.status === 'running' || task.status === 'queued') {
      task.status = 'interrupted'
      task.error ||= '上次执行中断，请先核对外部执行情况'
      recovered = true
    }
  }
  if (recovered) save()
  const groupOf = id => state.rooms.find(room => room.id === id)
  const conversationOf = id => groupOf(id) || directs.find(room => room.id === id)
  const botOf = id => state.bots.find(bot => bot.id === id)
  const connectionOf = id => connections.find(connection => connection.id === id)
  const cliAgent = id => cli?.agents.find(agent => agent.id === id)
  const trial = createAssistantTrial({ botOf, connectionOf, cliAgent, cli, resolveEffectiveCliConnection })
  const cliKey = (room, botId) => room.id + '/' + botId
  const recovery = assignmentRecovery({ botOf, connectionOf, cliAgent, delivering, assertWorkspaceCurrent,
    isBusy: (room, id) => runningCli.has(cliKey(room, id)) || pending.has(room.members.find(item => item.id === id)?.sessionId),
    save, run: retryAssignment })
  // A profile can appear in many rooms. Resolve artwork once, until it is edited.
  const artwork = new WeakMap()
  function visibleBot(profile) {
    const { image, ...bot } = profile
    if (!artwork.has(profile)) artwork.set(profile, {
      logo: matchProviderId({ ...bot, name: bot.modelName, prefer: 'model' }),
      portrait: bot.kind === 'cli' ? null : modelPortrait(bot.model, bot.modelName),
    })
    const connection = bot.kind === 'cli' ? connectionOf(bot.connectionId) : undefined
    return { ...bot, ...artwork.get(profile), ...(connection ? { agentId: connection.agentId } : {}),
      avatarUrl: image ? '/conductor/bot-avatar?id=' + encodeURIComponent(bot.id) + '&v=' + bot.imageVersion : undefined }
  }
  function avatar(id) {
    const image = botOf(id)?.image
    if (!image) return null
    const [header, data] = image.split(',')
    return { mediaType: header.slice(5, -7), body: Buffer.from(data, 'base64') }
  }
  function waitingFor(room, botId, target) {
    if (codexFolders.size) {
      const item = folderRequests(room).find(item => item.entry.botId === botId && (!target || item.target === target))
      if (item) return { waiting: 'approval', attentionId: item.entry.id }
    }
    if (!pending.size) return
    const wait = pending.get(room.members.find(member => member.id === botId)?.sessionId)
    if (!wait || wait.finished || (target && wait.target !== target)) return
    const approval = approvals.forRoom(room).find(entry => entry.botId === botId)
    if (approval) return { waiting: 'approval', attentionId: approval.id }
    for (const item of groupQuestions.values()) {
      if (item.roomId === room.id && item.botId === botId && sameProject(room, item)) return { waiting: 'question', attentionId: item.id }
    }
  }
  function roster(room) {
    return room.members.map(member => {
      const bot = botOf(member.id)
      return { ...visibleBot(bot), name: displayName(bot), mention: selectedLabel(bot), role: member.role ?? bot.role,
        waiting: waitingFor(room, member.id)?.waiting,
        working: pending.has(member.sessionId) || runningCli.has(cliKey(room, member.id)) || recovery.busy(room, { memberId: member.id }) }
    })
  }
  function memberSummary({ id, name, nickname, mention, avatar, avatarUrl, modelName, role, logo, portrait, kind, agentId }) {
    return { id, name, nickname, mention, avatar, avatarUrl, modelName, role, logo, portrait, kind, agentId }
  }

  function record(room, text) {
    room.activity = [...(room.activity || []), { id: randomUUID(), at: Date.now(), text, projectEpoch: room.projectEpoch }].slice(-30)
  }

  function retryTargets(room, round) {
    if (round.workflow) return []
    return round.targets.filter(target => target.error && room.members.some(member => member.id === target.id))
  }

  // Select the latest round before checking for errors. A newer success or
  // pending delivery should clear the previous round's retry prompt.
  function latestRetry(room) {
    const round = room.rounds.findLast(item => sameProject(room, item))
    if (!round || recovery.busy(room, { round })) return
    const failed = retryTargets(room, round)
    if (failed.length && !failed.some(target => delivering.has(target))) return { round, failed }
  }

  // The order in which concurrent replies arrive is not the roster order.
  // Store a pointer, not a second copy of the Bot's answer. A successful
  // retry of an older round is also the newest visible message.
  function markReply(room, round, target, task) {
    if (room.direct || !sameProject(room, round)) return
    room.updatedAt = Date.now()
    room.previewSource = { key: round.key, targetId: target.id, taskId: task?.id }
  }

  function projectPreview(room) {
    const source = room.previewSource
    const round = room.rounds.findLast(item => sameProject(room, item) && (!source || source.key === item.key))
    if (!round) return
    // Prior releases did not record completion order.
    const target = source ? round.targets.find(item => item.id === source.targetId)
      : round.targets.findLast(item => item.reply && !item.error)
    const reply = source?.taskId ? target?.tasks?.find(task => task.id === source.taskId && task.status === 'done') : target
    if (!reply?.reply || reply.error) return previewLine(round.text)
    const name = botOf(reply.memberId || reply.id)?.nickname || reply.name
    const answer = previewLine(reply.reply)
    return answer ? previewLine(name ? name + '：' + answer : answer) : previewLine(round.text)
  }

  // Target IDs identify a Bot, not an individual delivery. Use an opaque
  // per-target key so a stale click cannot highlight another failed round.
  const deliveryIds = new WeakMap()
  function deliveryId(target) {
    if (!deliveryIds.has(target)) deliveryIds.set(target, randomUUID())
    return deliveryIds.get(target)
  }

  function matchesFailures(failed, ids) {
    return Array.isArray(ids) && ids.length === failed.length &&
      failed.every((target, index) => deliveryId(target) === ids[index])
  }

  // A Bot profile can be edited in place, or the same Bot can leave and
  // rejoin with a different member session. Check both identities after waits.
  function guardRecipient(room, member) {
    const epoch = room.projectEpoch
    const binding = recovery.binding(room, member.id)
    return () => {
      if (room.projectEpoch !== epoch || !room.members.includes(member) ||
          recovery.binding(room, member.id) !== binding) throw Error(retryChanged)
    }
  }

  // The visible queue message is only a label. The host request id binds a
  // one-shot selection to this room, epoch, exact failures and worker binding.
  // A stale or replayed selection must never turn into a batch retry.
  function queueSelection(room, retry, data, requestId) {
    const single = data.onlyDeliveryId !== undefined
    const target = single ? retry.failed.find(item => deliveryId(item) === data.onlyDeliveryId) : undefined
    if ((single && !target) || !data.expectedEpoch || !data.expectedDeliveryIds) throw Error(retryChanged)
    const tickets = retryTickets.get(room) || new Map()
    const superseded = []
    for (const [id, ticket] of tickets) {
      if (ticket.round !== retry.round) tickets.delete(id)
      else if (!target || !ticket.target || ticket.target === target) superseded.push(id)
    }
    const text = target ? singleRetryPrefix + (botOf(target.id)?.nickname || target.name)
      : batchRetryPrefix + retry.failed.length + ' 项'
    const guards = (target ? [target] : retry.failed).map(({ id }) =>
      guardRecipient(room, room.members.find(item => item.id === id)))
    tickets.set(requestId, { round: retry.round, target, text, ids: [...data.expectedDeliveryIds], guards })
    retryTickets.set(room, tickets)
    // The host may acknowledge a queued request well before it is consumed.
    // Keep accepted selections usable until a replacement is also accepted.
    return { text, accept() { for (const id of superseded) tickets.delete(id) } }
  }

  function validateSelection(room, ticket) {
    const retry = latestRetry(room)
    if (retry?.round !== ticket.round || !matchesFailures(retry.failed, ticket.ids) ||
        active.has(room.id + '/' + ticket.round.key)) throw Error(retryChanged)
    for (const check of ticket.guards) check()
    assertWorkspaceCurrent(room)
  }

  function attention(room) {
    const approval = approvals.forRoom(room)[0] || folderRequests(room)[0]?.entry
    if (approval) return { attention: 'approval', attentionId: approval.id,
      attentionName: botOf(approval.botId)?.nickname || approval.botName }
    for (const item of groupQuestions.values()) if (item.roomId === room.id && sameProject(room, item)) {
      return { attention: 'question', attentionId: item.id, attentionName: botOf(item.botId)?.nickname || item.botName }
    }
    const failed = latestRetry(room)?.failed[0]
    if (failed) return { attention: 'delivery', attentionId: deliveryId(failed), attentionName: botOf(failed.id)?.nickname || failed.name,
      ...deliveryFlags(failed) }
    const round = room.rounds.findLast(item => sameProject(room, item))
    if (round?.coordinatorId && round.targets.length === 1 && round.targets[0].id === round.coordinatorId) {
      const item = assignmentAttention(round.targets[0], taskReviewStatus, botOf)
      if (item) return { ...item, roundKey: round.key }
    }
    const review = reviewAttention(currentRows(room, room.reviews))
    if (review) return review
    const preference = room.suggestions?.find(item => sameProject(room, item))
    if (preference) {
      const bot = botOf(preference.botId)
      return { attention: 'preference', attentionId: preference.id, attentionName: bot && (bot.nickname || displayName(bot)) }
    }
  }

  // A grant belongs to a specific opt-in. Revoking it also invalidates queued
  // rework and retries, even after the user switches the feature back on.
  function configureReview(room, data) {
    const settings = reviewSettings(room, data)
    if (!settings.allowCliRework) delete room.cliReworkGrant
    else if (!room.cliReworkGrant) room.cliReworkGrant = randomUUID()
    Object.assign(room, settings)
    delete room.autoReview
  }

  function reviewSnapshot(room) {
    const { reviewMode, maxAttempts, allowCliRework } = reviewSettings(room)
    return { reviewMode, reviewLimit: reviewMode === 'auto' ? maxAttempts : 1,
      ...(allowCliRework && room.cliReworkGrant ? { cliReworkGrant: room.cliReworkGrant } : {}) }
  }

  function taskReviewStatus(task) {
    if (task.autoReview && task.status === 'done' && task.reviewStatus === 'pending') {
      for (const wait of pending.values()) {
        if (!wait.finished && wait.coordination?.target.tasks?.includes(task)) return 'pending'
      }
      return 'unreviewed'
    }
    return task.reviewStatus || 'pending'
  }

  function acceptAssignment(room, taskId) {
    const round = room.rounds.findLast(item => sameProject(room, item))
    for (const target of round?.targets || []) {
      const tasks = target.tasks || []
      const task = tasks.find(item => item.id === taskId)
      if (!task) continue
      if (latestSubmission(tasks, task) !== task || task.status !== 'done' || !task.autoReview) {
        throw Error('仅可接受分工的最新已完成稿件')
      }
      if (task.acceptedByUser) return
      if (!['suggested', 'cli_confirmation', 'escalated', 'unreviewed'].includes(taskReviewStatus(task))) {
        throw Error('该分工当前无需确认')
      }
      task.reviewStatus = 'approved'
      task.acceptedByUser = true
      return task.id
    }
    throw Error('找不到对应的分工任务')
  }

  // Only roles explicitly marked at creation can move between members.
  // Older groups and hand-written overrides never depend on string matching.
  function leadPlan(room, nextId) {
    const current = room.members.find(m => m.id === room.leadId)
    const next = room.members.find(m => m.id === nextId)
    if (!current || !next) throw Error('主管必须是本群成员')
    if (botOf(next.id)?.kind === 'cli') throw Error('请选择模型 Bot 担任主管')
    return [current, next].map(member => {
      const profileRole = botOf(member.id)?.role || ''
      const before = member.role ?? profileRole
      const custom = member.role != null && !member.templateRole
      const suggestion = member === next ? room.templateLeadRole : next.templateRole ? next.role : ''
      if (custom) return { id: member.id, before, after: before, source: 'custom' }
      if (suggestion) return { id: member.id, before, after: suggestion, source: 'template' }
      return { id: member.id, before, after: profileRole, source: 'profile' }
    })
  }

  function modeBinding(room, mode) {
    if (!mode) return room.leadId
    const team = [room.leadId, ...(mode.burger ? [mode.executorId, mode.reviewerId] : [])]
    return JSON.stringify(team.map(id => recovery.binding(room, id, true)))
  }

  function modeInfo(room) {
    const last = room.rounds.findLast(r => sameProject(room, r))
    return { ...(room.collaboration && { collaboration: room.collaboration }),
      ...(standardOverrides.has(last) && { standardOverride: true }),
      ...(last?.workflow && { workflow: workflowView(last.workflow) }) }
  }

  function currentFlow(room, id) {
    const last = room.rounds.findLast(r => sameProject(room, r))
    if (!id || last?.workflow?.id !== id) throw Error('协作进度已更新，请查看最新消息')
    return last
  }

  function checkMode(room, value) {
    const mode = collaboration(value, room.leadId, room.members.map(m => botOf(m.id)))
    if (mode && JSON.parse(modeBinding(room, mode)).includes(null)) throw Error('协作成员连接已变化，请检查 Bot 配置')
    return mode
  }

  function prepareMode(room, data) {
    const prior = data.continueId && currentFlow(room, data.continueId)
    const flow = prior?.workflow
    const mode = checkMode(room, flow ? flow.mode : data.collaboration)
    if (flow && (flow.revision !== data.revision || !canContinue(prior) ||
        flow.binding !== modeBinding(room, mode))) throw Error('原任务或成员已变化，请重新发送完整要求')
    const prefix = '【本次·' + (flow ? '继续' : modeName(mode)) + '#' + randomUUID().slice(0, 8) + '】'
    const tickets = modeTickets.get(room) || new Map()
    tickets.set(prefix, { mode, epoch: room.projectEpoch, binding: modeBinding(room, mode), priorId: flow?.id, revision: flow?.revision })
    if (tickets.size > 32) tickets.delete(tickets.keys().next().value)
    modeTickets.set(room, tickets)
    return { prefix: prefix + ' ' }
  }

  function canContinue(round) {
    const flow = round.workflow
    return !round.needsOriginalInput && ['input', 'verify', 'revise', 'interrupted'].includes(flow.state) &&
      !(botOf(flow.mode.executorId)?.kind === 'cli' && flow.entries.some(entry => entry.stage === 'draft'))
  }

  function view(room) {
    return { ...projectInfo(room), ...modeInfo(room), workerCwd: room.workerCwd, id: room.id, title: room.title, workspaceId: room.workspaceId, leadId: room.leadId, cliWriteAccess: room.cliWriteAccess === true, ...reviewSettings(room),
      autoReview: reviewModeOf(room) !== 'summary', members: roster(room), rules: room.workspaceId ? state.projects[room.workspaceId] || '' : room.rules || '' }
  }

  function roomDetails(room, headerOnly, resolvedCwd) {
    const failedRound = latestRetry(room)?.round
    const rounds = currentRows(room, room.rounds)
    const tasks = recentWork(rounds)
    const live = monitor.read(room, rounds.at(-1), true)
    const actions = recovery.actions(room, rounds.at(-1))
    const feed = roomFeed(rounds, currentRows(room, room.reviews), delivering, taskReviewStatus, actions, live.extra)
    if (live.monitor) feed.monitor = live.monitor
    const failed = Boolean(failedRound)
    if (headerOnly) {
      const members = roster(room).map(bot => ({ ...memberSummary(bot), working: bot.working, waiting: bot.waiting }))
      return { ...projectInfo(room), ...modeInfo(room), workerCwd: room.workerCwd, id: room.id, title: room.title,
        workspaceId: room.workspaceId, leadId: room.leadId, members, ...feed, failed,
        visibleTaskIds: tasks.map(task => task.id), hasSuggestions: room.suggestions?.some(item => sameProject(room, item)) }
    }
    const leadPlans = Object.fromEntries(room.members.filter(m => m.id !== room.leadId && botOf(m.id)?.kind !== 'cli')
      .map(m => [m.id, leadPlan(room, m.id)]))
    return { ...view(room), leadPlans, resolvedCwd, work: workDetails(tasks, taskReviewStatus, actions, live.extra), ...feed,
      archivedWork: workDetails(recentWork(room.rounds.filter(round => !sameProject(room, round))), taskReviewStatus),
      suggestions: currentRows(room, room.suggestions), activity: currentRows(room, room.activity), failed,
      deliveries: failedRound?.targets.filter(target => !target.error || room.members.some(member => member.id === target.id))
        .map(target => ({ id: target.id, name: target.name, delivered: Boolean(target.reply), error: target.error,
          partial: target.partial, partialHistory: target.partialHistory?.map(item => ({ ...item })),
          attentionId: target.error ? deliveryId(target) : undefined })),
      archive: room.legacyId ? legacy?.getGroup(room.legacyId)?.group : undefined }
  }

  function reviewParagraph(room, id) {
    for (const review of currentRows(room, room.reviews)) {
      const paragraph = review.paragraphs.find(item => item.id === id)
      if (paragraph) return paragraph
    }
    throw Error('这个群里找不到该段落')
  }

  function addReviewNote(paragraph, data, botId) {
    if (data.revision !== paragraph.revision) throw Error('段落已修改，请先重新读取')
    const text = clean(data.text, 2000)
    const replacement = String(data.replacement ?? '').trim()
    if (replacement.length > 4000) throw Error('建议改文最多 4000 字')
    if (/\n[\t \r]*\n/.test(replacement)) throw Error('请保留为一个段落，去掉段间空行。')
    if (!text) throw Error('请填写批注')
    if (paragraph.notes.length >= 24) throw Error('这个段落的批注已满')
    const note = { id: randomUUID(), ...(botId && { botId }), text, replacement,
      revision: paragraph.revision, at: Date.now(), replies: [] }
    paragraph.notes.push(note)
    return note
  }

  function checkLength(draft, paragraph, replacement) {
    const length = draft.paragraphs.reduce((sum, p, index, all) => sum +
      (p === paragraph ? replacement : p.text).length + (index === all.length - 1 ? 0 : (p.separator ?? '\n\n').length), 0)
    if (length > REVIEW_LIMIT) throw Error('采纳后稿件将超过 24000 字')
  }

  function changeText(draft, paragraph, text) {
    paragraph.text = text
    // Never recycle a revision, even when restoring identical text.
    paragraph.revision++
    draft.version = (draft.version || 1) + 1
    draft.changedId = paragraph.id
    delete draft.confirmedVersion
  }

  // Comments and assignment acceptance are independent of the body. Bind a
  // decision to the exact open suggestions and missing receipts the user saw.
  function reviewDecision(room, action, data, draft, target) {
    const pending = []
    const notes = []
    draft?.paragraphs.forEach((paragraph, index) => {
      for (const note of paragraph.notes) {
        if (!pendingSuggestion(paragraph, note)) continue
        notes.push(note)
        pending.push({ paragraphId: paragraph.id, paragraphIndex: index, noteId: note.id,
          deferred: Boolean(note.deferred), text: note.text, replacement: note.replacement })
      }
    })
    const unverified = target ? latestTasks(target).filter(task => task.status !== 'done' || task.skipped)
      .map(task => ({ taskId: task.id, name: task.name, goal: previewLine(task.goal, 100),
        status: task.status, skipped: Boolean(task.skipped) })) : draft?.roundKey ? [{ unavailable: true }] : []
    const scope = [room.id, room.projectEpoch, draft?.id, target?.deliveryId, data.version]
    const snapshot = createHash('sha256').update(JSON.stringify([scope, pending, unverified])).digest('hex')
    if (action === 'review-preview') return { version: data.version, snapshot, pending, unverified }
    if ((pending.length || unverified.length || data.snapshot !== undefined) && snapshot !== data.snapshot) {
      throw Error('稿件建议或分工已变化，请重新确认')
    }
    for (const note of notes) {
      note.kept = true
      delete note.deferred
    }
    if (draft?.confirmedVersion === data.version || (!draft && target.confirmed)) {
      if (notes.length) save()
      return { version: data.version }
    }
    if (draft) draft.confirmedVersion = data.version
    else target.confirmed = true
    save()
    return { version: data.version, roomId: room.id, projectEpoch: room.projectEpoch,
      ...(draft ? { reviewId: draft.id } : { roundKey: data.roundKey, deliveryId: target.deliveryId }) }
  }

  function reviewCommand(room, action, data) {
    const drafts = currentRows(room, room.reviews)
    const stale = '稿件版本已变化，请重新查看'
    const deciding = action === 'review-confirm' || action === 'review-preview'
    if (action === 'review-create' || (deciding && data.roundKey !== undefined)) {
      let text = typeof data.text === 'string' ? data.text.trim() : ''
      let target
      if (data.roundKey !== undefined) {
        const round = room.rounds.find(item => sameProject(room, item) && item.key === data.roundKey)
        target = deliveryTarget(round)
        if (!target || target.deliveryId !== data.deliveryId) throw Error('找不到这次主管交付')
        const existing = drafts.find(item => item.roundKey === round.key)
        if (deciding) {
          if (existing || data.version !== 1) throw Error(stale)
          // Confirmation of the unedited message does not consume a draft slot.
          return reviewDecision(room, action, data, null, target)
        }
        if (existing) return { reviewId: existing.id }
        text = target.reply
      }
      if (!text || text.length > REVIEW_LIMIT) throw Error('请填写 1 至 24000 字的稿件正文')
      // Opening a delivery must not consume one of the group's standalone
      // manuscript slots. Each delivery has just one review, keyed by its round.
      if (!target && drafts.filter(item => !item.roundKey).length >= 12) throw Error('本群最多保存 12 份审校稿件')
      // Keep blank lines and CRLFs verbatim when other paragraphs are edited.
      const parts = text.split(/(\r?\n(?:[\t ]*\r?\n)+)/)
      const paragraphs = []
      for (let i = 0; i < parts.length; i += 2) {
        paragraphs.push({ id: randomUUID(), text: parts[i], separator: parts[i + 1] || '', revision: 0, notes: [] })
      }
      if (paragraphs.length > 60) throw Error('一份稿件最多包含 60 段')
      const review = { id: randomUUID(), projectEpoch: room.projectEpoch, title: clean(data.title, 80) || '未命名稿件',
        version: 1, ...(target && { roundKey: data.roundKey, deliveryId: target.deliveryId }),
        ...(target?.confirmed && { confirmedVersion: 1 }),
        paragraphs }
      if (target) delete target.confirmed
      room.reviews ??= []
      room.reviews.push(review)
      save()
      return { reviewId: review.id }
    }
    if (deciding || action === 'review-content') {
      const draft = drafts.find(item => item.id === data.reviewId)
      if (!draft || data.version !== (draft.version || 1)) throw Error(stale)
      if (action === 'review-content') {
        return { reviewId: draft.id, version: data.version,
          paragraphs: draft.paragraphs.map(({ id, text, separator, undo }) => ({ id, text, separator, ...(undo && { undo }) })) }
      }
      const round = draft.roundKey && room.rounds.find(item => sameProject(room, item) && item.key === draft.roundKey)
      const target = deliveryTarget(round)
      // Drafts can outlive the rolling chat log. Keep them usable, with an
      // explicit warning that their receipts can no longer be checked.
      if (round && (!target || target.deliveryId !== draft.deliveryId)) throw Error(stale)
      return reviewDecision(room, action, data, draft, target)
    }

    const paragraph = reviewParagraph(room, data.paragraphId)
    const draft = drafts.find(item => item.paragraphs.includes(paragraph))
    if (action === 'review-note') addReviewNote(paragraph, data)
    else if (action === 'review-keep' || action === 'review-defer') {
      const note = paragraph.notes.find(item => item.id === data.noteId)
      if (!note || data.revision !== paragraph.revision || !pendingSuggestion(paragraph, note)) throw Error(stale)
      if (action === 'review-defer') note.deferred = true
      else {
        note.kept = true
        delete note.deferred
      }
    } else if (action === 'review-undo') {
      const undo = paragraph.undo
      const note = paragraph.notes.find(item => item.id === data.noteId)
      if (!undo || !note?.accepted || note.id !== undo.noteId ||
          data.revision !== paragraph.revision || undo.revision !== paragraph.revision) throw Error(stale)
      checkLength(draft, paragraph, undo.text)
      changeText(draft, paragraph, undo.text)
      delete paragraph.undo
      note.accepted = false
      note.undone = true
    } else if (action === 'review-reply') {
      const note = paragraph.notes.find(item => item.id === data.noteId)
      if (!note) throw Error('找不到这条批注')
      const text = clean(data.text, 2000)
      if (!text) throw Error('请填写回复')
      if (note.replies.length >= 24) throw Error('这条批注的回复已满')
      note.replies.push({ id: randomUUID(), text, at: Date.now() })
    } else {
      let note
      if (action === 'review-edit') {
        const replacement = typeof data.replacement === 'string' ? data.replacement.trim() : ''
        if (!replacement || replacement === paragraph.text) throw Error('请填写修改后的段落')
        if (/\n[\t \r]*\n/.test(replacement)) throw Error('请保留为一个段落，去掉段间空行。')
        checkLength(draft, paragraph, replacement)
        note = addReviewNote(paragraph, { revision: data.revision, text: '自己改' })
        note.manual = true
        note.replacement = replacement
      } else {
        note = paragraph.notes.find(item => item.id === data.noteId)
        if (!note) throw Error('找不到这条批注')
        if (note.accepted) return { id: note.id }
        if (!pendingSuggestion(paragraph, note)) throw Error('改文缺失或段落已更新，请重新复核')
        checkLength(draft, paragraph, note.replacement)
      }
      paragraph.undo = { text: paragraph.text, noteId: note.id, revision: paragraph.revision + 1 }
      changeText(draft, paragraph, note.replacement)
      note.accepted = true
      delete note.deferred
    }
    save()
    return { id: paragraph.id }
  }

  const reviewingRoom = sessionId => pending.has(sessionId)
    ? state.rooms.find(item => item.members.some(member => member.sessionId === sessionId))
    : undefined
  function requestedParagraph(room, text, targets) {
    if (room.direct) return
    const ref = /【(?:稿件|Draft) #([a-z0-9_-]{1,40}) · v(\d+) · (?:第 |§)(\d+)(?: 段)?】/i.exec(text.split('\n', 1)[0])
    if (!ref) return
    if (targets.length !== 1 || botOf(targets[0].id)?.kind === 'cli') throw Error('请选择一位模型 Bot 审阅稿件')
    const matches = currentRows(room, room.reviews).filter(draft => draft.id.startsWith(ref[1]))
    const draft = matches[0]
    const paragraph = draft?.paragraphs[Number(ref[3]) - 1]
    if (matches.length !== 1 || !paragraph || (draft.version || 1) !== Number(ref[2])) {
      throw Error('稿件版本已变化，请重新查看')
    }
    return { id: paragraph.id, revision: paragraph.revision }
  }

  function reviewTool(sessionId, data, write = false) {
    const room = reviewingRoom(sessionId)
    if (!room) throw Error('审校工具仅供群成员在本群执行时使用')
    const scope = pending.get(sessionId).paragraph
    if (scope && scope.id !== data.paragraphId) throw Error('此请求只允许审阅指定段落')
    const paragraph = reviewParagraph(room, data.paragraphId)
    if (scope && scope.revision !== paragraph.revision) throw Error('段落已修改，请先重新读取')
    if (!write) return JSON.stringify({ text: paragraph.text, revision: paragraph.revision })
    const member = room.members.find(item => item.sessionId === sessionId)
    addReviewNote(paragraph, data, member.id)
    save()
    return '批注已保存至本群对应段落，由用户决定是否采纳。'
  }

  async function askGroupQuestion(request, next) {
    const wait = pending.get(request.agent?.id)
    if (!wait?.group || wait.finished || request.questions.some(question => question.intent)) return next()
    const signal = request.signal ? AbortSignal.any([wait.group.signal, request.signal]) : wait.group.signal
    signal.throwIfAborted()
    const id = randomUUID()
    const { roomId, projectEpoch, botName, botId } = wait.group
    const entry = { id, roomId, projectEpoch, botId, botName, questions: request.questions }
    const answer = Promise.withResolvers()
    const abort = () => answer.reject(signal.reason)
    groupQuestions.set(id, { ...entry, resolve: answer.resolve })
    invalidateViews()
    signal.addEventListener('abort', abort, { once: true })
    try {
      return await answer.promise
    } finally {
      signal.removeEventListener('abort', abort)
      if (groupQuestions.delete(id)) invalidateViews()
    }
  }

  function answerGroupQuestion(room, data) {
    const entry = groupQuestions.get(data.questionId)
    if (!entry || entry.roomId !== room.id || !sameProject(room, entry)) throw Error('这条提问已结束或不属于本群')
    const given = Array.isArray(data.answers) ? data.answers : []
    const answers = entry.questions.map(question => {
      const item = given.find(value => value?.id === question.id)
      const selected = Array.isArray(item?.selected) ? [...new Set(item.selected)] : []
      if (selected.some(label => !question.options?.some(option => option.label === label)) ||
          (!question.multiSelect && selected.length > 1)) throw Error('请选择有效选项')
      const custom = typeof item?.custom === 'string' ? clean(item.custom, 4000) : ''
      if ((!custom && !selected.length) || (custom && selected.length && !question.multiSelect)) throw Error('请回答每一个问题')
      return { id: question.id, selected, ...(custom ? { custom } : {}) }
    })
    groupQuestions.delete(entry.id)
    invalidateViews()
    entry.resolve({ answers })
    return {}
  }

  function projectDirectory(id) {
    const registry = workspaceRegistry?.()
    const workspace = registry?.get(id)
    if (!workspace) throw Error('关联的工作区已不存在')
    // DSH 0.4 workspaces own an environment. Never fall back to a stale
    // legacy path or the group's private directory for a linked project.
    try {
      const path = workspace.defaultEnvironmentId === undefined
        ? workspace.path
        : registry.environments.mainDirectory(workspace.defaultEnvironmentId)
      if (typeof path === 'string' && isAbsolute(path) && statSync(path).isDirectory()) return path
    } catch { /* An environment or directory can disappear while DSH is open. */ }
    throw Error('无法确定群工作区目录')
  }

  function workerDirectory(workspaceId, roomId, preview = false) {
    if (workspaceId) return projectDirectory(workspaceId)
    const cwd = join(dirname(file), 'conductor-room-work', roomId)
    if (preview) return cwd
    mkdirSync(cwd, { recursive: true })
    return cwd
  }

  function assertWorkspaceCurrent(room) {
    // Reusing a member session after a main directory change could send
    // work to the old project. Relinking explicitly rotates those sessions.
    if (room.workspaceId && projectDirectory(room.workspaceId) !== room.workerCwd) {
      throw Error('工作区主目录已变更，请在群设置中重新保存关联')
    }
  }

  async function teamWorkspaceId() {
    if (!teamWorkspace) return null
    if (!creatingTeamWorkspace) {
      const folder = join(dirname(file), 'conductor-team')
      mkdirSync(folder, { recursive: true })
      creatingTeamWorkspace = teamWorkspace(folder).finally(() => { creatingTeamWorkspace = undefined })
    }
    return creatingTeamWorkspace
  }
  async function importProfiles(group) {
    const available = (await catalog()).models
    const result = []
    for (const member of group.members.filter(m => m.kind === 'native')) {
      const legacyKey = group.id + '/' + member.id
      let profile = state.bots.find(b => b.legacyKey === legacyKey)
      if (!profile) {
        const resolved = member.sessionId ? await controller().resolveAgent(member.sessionId) : null
        const current = resolved?.agent?.model.current()
        const model = available.find(m => m.id === current?.model && m.provider === current.provider)
        profile = { id: randomUUID(), legacyKey, nickname: member.name, role: member.role, preference: '',
          provider: current?.provider || '', model: current?.model || member.model,
          modelName: model?.name || current?.model || member.model || '待选模型', avatar: member.avatarChosen ? member.avatarIndex : null }
        state.bots.push(profile)
      }
      result.push(profile.id)
    }
    save()
    return result
  }

  async function createConversation({ title, lead, memberIds, workspaceId = '', legacyId, direct = false, settings = {} }) {
    const review = {}
    if (!direct) configureReview(review, settings)
    const mode = !direct && collaboration(settings.collaboration, lead.id, memberIds.map(botOf))
    if (!direct && lead.kind === 'cli') throw Error('请选择模型 Bot 担任主管')
    const { models, current } = await catalog()
    const model = lead.kind === 'cli'
      ? models.find(m => m.provider === current?.provider && m.id === current?.model) || models[0]
      : models.find(m => m.provider === lead.provider && m.id === lead.model)
    if (!model) throw Error(lead.kind === 'cli' ? '打开 CLI 私聊前，请在 DSH 中配置一个可用的模型连接' : '请先为 Bot 绑定可用模型')
    let composerModel = { provider: model.provider, model: model.id }
    if (modelInfo && (await modelInfo(composerModel))?.inputModalities?.includes('image') === false) {
      for (const model of models) {
        const candidate = { provider: model.provider, model: model.id }
        if ((await modelInfo(candidate))?.inputModalities?.includes('image')) {
          composerModel = candidate
          break
        }
      }
    }
    const requestedId = 'session-' + randomUUID()
    const cwd = workerDirectory(workspaceId, requestedId)
    const backingWorkspace = await teamWorkspaceId()
    const host = controller()
    const { sessionId } = await host.create({ sessionId: requestedId, ...(backingWorkspace ? { workspaceId: backingWorkspace } : { cwd }) })
    const resolved = await host.resolveAgent(sessionId)
    if (!resolved.agent) throw Error('会话无法打开')
    resolved.agent.model.select(composerModel)
    await host.rename({ sessionId, title })
    const template = !direct && !legacyId && ['文稿审校', '代码评审', '资料研究', '发布检查'].includes(settings.template)
      ? settings.template : ''
    const templateIds = new Set(template && Array.isArray(settings.templateMemberIds) ? settings.templateMemberIds : [])
    const created = { id: sessionId, title, workspaceId, workerCwd: cwd, teamWorkspaceId: backingWorkspace, leadId: lead.id, updatedAt: Date.now(),
      ...review, ...(mode && { collaboration: mode }), ...(template && { template, templateLeadRole: clean(settings.templateLeadRole, 200) }),
      members: memberIds.map(id => {
        // Bind only this group's overrides. Unspecified roles keep following the Bot profile.
        const role = !direct && !legacyId && settings.roles?.[id]
        return typeof role === 'string' ? { id, role: clean(role, 200), ...(templateIds.has(id) && { templateRole: true }) } : { id }
      }),
      rounds: [], ...(legacyId ? { legacyId } : {}), ...(direct ? { direct: true } : { projectEpoch: randomUUID() }) }
    if (!direct) record(created, legacyId ? '由旧群升级' : '群聊已创建')
    const collection = direct ? directs : state.rooms
    collection.push(created)
    save()
    return created
  }

  async function openDirect(id) {
    const bot = botOf(id)
    if (!bot) throw Error('Bot 不存在')
    let conversation = directs.find(room => room.leadId === id)
    if (!conversation) {
      if (!openingDirect.has(id)) {
        openingDirect.set(id, createConversation({ title: displayName(bot), lead: bot, memberIds: [id], direct: true })
          .finally(() => openingDirect.delete(id)))
      }
      conversation = await openingDirect.get(id)
    }
    return { sessionId: conversation.id }
  }

  // All versioned reads enter here after the normal access and epoch checks.
  // The host can move a workspace or edit a legacy log without touching our DB.
  function readSnapshot(action, room, data) {
    const headerOnly = action === 'view' && data.headerOnly === true
    const details = action === 'view' && !headerOnly
    let resolvedCwd
    if (details) {
      try { resolvedCwd = room.workspaceId ? projectDirectory(room.workspaceId) : room.workerCwd } catch { /* allow relinking */ }
    }
    const stamp = {}
    if (typeof data.ifRevision === 'string' && !(details && room.legacyId)) {
      const reviewScope = action === 'review-view' && data.scoped && [data.reviewId, data.roundKey, data.archivedId, data.archivedOnly]
      const progress = action === 'view' ? monitor.revision(room) : undefined
      stamp.revision = JSON.stringify([instance, revision, action, room?.id, headerOnly, resolvedCwd, reviewScope, progress])
      if (data.ifRevision === stamp.revision) return { unchanged: true }
    }
    if (action === 'navigation') {
      return { ...stamp,
        ...(runningCli.size && { cliActivity: Array.from(runningCli.values(), item => ({ ...item })) }),
        rooms: state.rooms.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(room => ({
          ...projectInfo(room), ...modeInfo(room), id: room.id, title: room.title, leadId: room.leadId, ...(room.template && { template: room.template }), ...attention(room),
          updatedAt: Number.isFinite(room.updatedAt) ? room.updatedAt : undefined, preview: projectPreview(room),
          monitor: monitor.read(room, room.rounds.findLast(item => sameProject(room, item))).monitor,
          members: roster(room).map(memberSummary) })),
        directs: directs.map(room => ({ id: room.id, bot: visibleBot(botOf(room.leadId)),
          ...((approvals.forRoom(room).length || folderRequests(room).length) && { hasApproval: true }) })),
        hiddenWorkspaceIds: [...new Set([...state.rooms, ...directs].map(room => room.teamWorkspaceId).filter(Boolean))],
        hiddenSessionIds: [...state.rooms, ...directs].flatMap(room => [room.id, ...room.members.map(m => m.sessionId).filter(Boolean), ...(room.previousSessions || [])]),
      }
    }
    if (action === 'view') return { ...stamp, room: roomDetails(room, headerOnly, resolvedCwd) }
    if (action === 'review-view') {
      if (data.scoped && data.archivedOnly) {
        const archive = room.reviews?.find(item => !sameProject(room, item) && item.id === data.archivedId)
        return { ...stamp, room: { id: room.id, projectEpoch: room.projectEpoch, archivedReviews: archive ? [archive] : [] } }
      }
      const reviews = currentRows(room, room.reviews)
      const selected = data.reviewId ? reviews.find(draft => draft.id === data.reviewId)
        : data.roundKey ? reviews.find(draft => draft.roundKey === data.roundKey) : reviews.at(-1)
      const round = selected?.roundKey && room.rounds.find(item => sameProject(room, item) && item.key === selected.roundKey)
      const evidence = round && roomFeed([round], [], delivering, taskReviewStatus).recentDeliveries[0]
      const summary = ({ id, title, roundKey, deliveryId }) => ({ id, title, roundKey, deliveryId })
      return { ...stamp, room: { id: room.id, projectEpoch: room.projectEpoch,
        ...(evidence && evidence.deliveryId === selected.deliveryId && { evidence }),
        reviews: reviews.map(draft => data.scoped && draft !== selected ? summary(draft)
          : { ...draft, version: draft.version || 1, ...(data.scoped && { changedIds: reviewSummary(draft).changedIds }) }),
        archivedReviews: (room.reviews || []).filter(review => !sameProject(room, review))
          .map(draft => data.scoped ? summary(draft) : draft) } }
    }
    if (action === 'questions') return { ...stamp, approvals: approvals.forRoom(room),
      codexFolders: folderRequests(room).map(item => item.entry),
      questions: [...groupQuestions.values()].filter(entry => entry.roomId === room.id && sameProject(room, entry))
        .map(({ id, botName, questions }) => ({ id, botName, questions })) }
  }

  function connectionSettings(data, old) {
    const agent = cliAgent(data.agentId)
    if (!agent || (old && old.agentId !== agent.id)) throw Error('请选择有效的 CLI')
    const executable = clean(data.executable, 4096)
    if (executable && (!isAbsolute(executable) || executable.includes('\0'))) throw Error('可执行文件必须使用绝对路径')
    const timeoutMinutes = data.timeoutMinutes ?? 30
    if (!cli.timeouts.includes(timeoutMinutes)) throw Error('任务时限须为 30、60 或 120 分钟')
    return {
      id: old?.id || randomUUID(), agentId: agent.id, name: clean(data.name, 60) || agent.name,
      executable, timeoutMinutes,
      model: ['codex', 'gemini', 'antigravity'].includes(agent.id) ? clean(data.model, 160) : '',
      effort: agent.id === 'antigravity' && CLI_EFFORT_LEVELS.includes(data.effort) ? data.effort : '',
    }
  }

  function verifyProgram(connection, { id, agentId, expectedExecutable }) {
    if (connectionOf(id) !== connection || agentId !== connection.agentId || expectedExecutable !== (connection.executable || '')) {
      throw Error('连接已变更，请重新选择')
    }
  }

  function botProfile(data, { old, kind, connection, agent, model }) {
    const nickname = clean(data.nickname, 40)
    if (nickname && (nameProblem(nickname) || /[〔〕]/.test(nickname))) throw Error('昵称含有点名保留字符')
    const bot = old || { id: randomUUID().slice(0, 8) }
    if (!old && botOf(bot.id)) throw Error('创建冲突，请重试')
    let image = bot.image
    if (data.avatarImage !== undefined) {
      image = data.avatarImage === null ? undefined : validateAvatar(data.avatarImage)
    }
    if (data.avatarFrom) {
      image = botOf(data.avatarFrom)?.image
      if (!image) throw Error('找不到这张头像')
    }
    if (image !== bot.image) bot.imageVersion = randomUUID().slice(0, 8)
    const cliEffort = kind === 'cli' && agent?.id === 'antigravity' && CLI_EFFORT_LEVELS.includes(data.reasoningEffort)
      ? data.reasoningEffort : undefined
    const reasoningEffort = kind === 'cli' ? cliEffort
      : model?.reasoning?.efforts?.some(e => e.id === data.reasoningEffort) ? data.reasoningEffort : undefined
    const cliModel = kind === 'cli' && ['codex', 'gemini', 'antigravity'].includes(agent?.id) ? clean(data.cliModel, 160) : ''
    Object.assign(bot, { kind, nickname, provider: model?.provider, model: model?.id, modelName: model?.name || agent.name,
      connectionId: connection?.id, ...(cliModel ? { cliModel } : { cliModel: undefined }), reasoningEffort,
      role: clean(data.role, 200), preference: clean(data.preference, 2000), image,
      // Preserve numeric crew indices. New portraits use stable names independent of atlas layout.
      avatar: (Number.isInteger(data.avatar) && data.avatar >= 0 && data.avatar < 13) ||
        MODEL_PORTRAITS.includes(data.avatar) ? data.avatar : null })
    return bot
  }

  function savedConnection(agentId, connectionId, executable) {
    if (connectionId) {
      const saved = connectionOf(connectionId)
      if (!saved) throw Error('CLI 连接不存在')
      if (saved.agentId !== agentId || (executable && saved.executable !== executable)) {
        throw Error('连接已变更，请重新选择')
      }
      return saved
    }
    const matches = connections.filter(c => c.agentId === agentId && (!executable || c.executable === executable))
    if (matches.length > 1) throw Error('有多个连接，请先选择一个')
    return matches[0]
  }

  async function addAssistant(data, room, signal) {
    signal?.throwIfAborted()
    if (data.roomId != null && !room) throw Error('群不存在')
    const { agentId, connectionId } = data
    const agent = cliAgent(agentId)
    if (!agent) throw Error('请选择有效的 CLI')
    const executable = String(data.executable ?? '').trim()
    if (executable.length > 4096 || (executable && (!isAbsolute(executable) || executable.includes('\0')))) {
      throw Error('可执行文件必须使用绝对路径')
    }
    const epoch = room?.projectEpoch
    const select = () => savedConnection(agentId, connectionId, executable)
    const existing = connection => {
      if (!connection || data.another === true) return
      const linked = state.bots.filter(b => b.kind === 'cli' && b.connectionId === connection.id)
      if (linked.length > 1) throw Error('这个连接已有多位助手，请选择一位')
      return linked[0]
    }
    const needsSeat = bot => {
      if (!room) return false
      if (epoch !== room.projectEpoch) throw Error('项目关联已变更，请刷新后重试')
      if (bot && room.members.some(member => member.id === bot.id)) return false
      if (room.members.length >= 8) throw Error('每群最多八只 Bot')
      return true
    }

    let saved = select()
    let bot = existing(saved)
    let connection = saved || connectionSettings({ agentId, executable })
    if (!bot) {
      needsSeat()
      // Looking up the program doesn't run it, probe models or authorize a test.
      // Never include the host's error or resolved path in a lookup failure.
      const snapshot = { ...connection }
      let status
      try {
        status = (await raceWithSignal(cli.check({ ...snapshot }), signal))?.status
      } catch {
        signal?.throwIfAborted()
        throw Error('无法检查这个工具，请稍后重试')
      }
      signal?.throwIfAborted()
      if (status === 'missing') throw Error('没有找到这个工具，请检查安装位置后重试')
      if (status === 'unsupported') throw Error('当前不支持此执行入口')
      if (status !== 'available') throw Error('无法检查这个工具，请稍后重试')

      // A second click can already have completed. Reuse the winner only
      // when its settings still match the program we just checked.
      const current = select()
      const settings = ['agentId', 'name', 'executable', 'timeoutMinutes', 'model', 'effort']
      if ((saved && saved !== current) || (current && settings.some(key => snapshot[key] !== current[key]))) {
        throw Error('连接已变更，请重新选择')
      }
      saved = current
      connection = saved || connection
      bot = existing(saved)
    }

    const joining = needsSeat(bot)
    const fresh = !bot
    if (fresh) {
      bot = botProfile(data, { kind: 'cli', connection, agent })
      if (!bot.nickname && !data.another) {
        // A second saved profile can point at the same CLI. Keep the original
        // @name working and only disambiguate the newly created assistant.
        const names = new Set(state.bots.flatMap(b => [displayName(b), b.nickname || '']).map(s => s.toLowerCase()))
        if (names.has(bot.modelName.toLowerCase())) {
          const name = connection.name
          const base = name && name.length <= 34 && !nameProblem(name) && !/[〔〕]/.test(name) ? name : agent.name
          bot.nickname = base
          for (let n = 2; names.has(bot.nickname.toLowerCase()) || names.has(displayName(bot).toLowerCase()); n++) {
            bot.nickname = base + ' ' + n
          }
        }
      }
      const label = (bot.nickname || bot.modelName).toLowerCase()
      if (state.bots.some(item => item.kind === 'cli' && item.connectionId === connection.id &&
          (item.nickname || item.modelName).toLowerCase() === label)) throw Error('已有同名助手，请换个昵称')
    }
    if (fresh || joining) {
      // Publish the additions together, only after the atomic rename succeeds.
      // In-flight tasks keep references to the original rooms and profiles.
      const next = { ...state }
      if (!saved) next.cliConnections = [...connections, connection]
      if (fresh) next.bots = [...state.bots, bot]
      let updated
      if (joining) {
        updated = { ...room, members: [...room.members, { id: bot.id }] }
        record(updated, displayName(bot) + ' 加入群聊')
        next.rooms = state.rooms.map(r => r === room ? updated : r)
      }
      persist(next)
      if (!saved) connections.push(connection)
      if (fresh) state.bots.push(bot)
      if (joining) Object.assign(room, updated)
      invalidateViews()
    }
    return { bot: visibleBot(bot), connection, ...(room && { room: view(room) }) }
  }

  async function command(action, data = {}, signal) {
    const room = data.roomId && (action === 'questions' || action === 'codex-folder-decision'
      ? conversationOf(data.roomId) : groupOf(data.roomId))
    if (room && data.expectedEpoch !== undefined && data.expectedEpoch !== room.projectEpoch) {
      throw Error('项目关联已变更，请刷新后重试')
    }
    if (action === 'navigation' || (room && ['view', 'review-view', 'questions'].includes(action))) {
      return readSnapshot(action, room, data)
    }
    // A review can outlive both recent windows. Resolve exactly the immutable
    // source of its receipts, never the current lead or a similar-looking reply.
    if (action === 'round-detail' && room) {
      const round = room.rounds.find(entry => sameProject(room, entry) && entry.key === data.roundKey)
      const target = deliveryTarget(round)
      if (!target || target.deliveryId !== data.deliveryId || data.expectedEpoch !== room.projectEpoch) {
        throw Error('找不到这次主管交付')
      }
      const actions = recovery.actions(room, round)
      return { round: roomFeed([round], [], delivering, taskReviewStatus, actions).latestRound,
        work: workDetails(target.tasks || [], taskReviewStatus, actions) }
    }
    if (action === 'assistant-add') return addAssistant(data, room, signal)
    if (action === 'assistant-trial-preview') return trial.preview(data, signal)
    if (action === 'assistant-trial') return trial.send(data, signal)
    if (action === 'cli-relink') {
      signal?.throwIfAborted()
      if (data.confirmed !== true) throw Error('请先确认更换程序位置')
      const connection = connectionOf(data.id)
      if (!connection || !cliAgent(connection.agentId)) throw Error('CLI 连接不存在')
      const executable = typeof data.executable === 'string' ? data.executable.trim() : ''
      if (!isAbsolute(executable) || executable.length > 4096 || executable.includes('\0')) throw Error('可执行文件必须使用绝对路径')
      const verify = () => {
        verifyProgram(connection, data)
        // Only an unassigned saved connection can be selected without a Bot.
        const linked = bot => bot?.kind === 'cli' && bot.connectionId === connection.id
        if (data.botId === null ? state.bots.some(linked) : !linked(botOf(data.botId))) throw Error('连接已变更，请重新选择')
        if ([...runningCli.values()].some(item => item.connectionId === connection.id)) throw Error('这条连接正在处理任务，请稍后再更换')
      }
      verify()
      let status
      try { status = (await raceWithSignal(cli.check({ ...connection, executable }), signal))?.status }
      catch { signal?.throwIfAborted() }
      signal?.throwIfAborted()
      verify()
      if (status === 'missing') throw Error('没有找到这个工具，请检查安装位置后重试')
      if (status === 'unsupported') throw Error('当前不支持此执行入口')
      if (status !== 'available') throw Error('无法检查这个工具，请稍后重试')
      // Preserve edits to unrelated fields made while the read-only check ran.
      const next = { ...connection, executable }
      persist({ ...state, cliConnections: connections.map(c => c === connection ? next : c) })
      connection.executable = executable
      invalidateViews()
      return { connection: next }
    }
    if (action === 'cli-save') {
      const old = connectionOf(data.id)
      if (data.id && !old) throw Error('CLI 连接不存在')
      const connection = connectionSettings(data, old)
      if (old) Object.assign(old, connection)
      else connections.push(connection)
      save()
      return { connection }
    }
    if (action === 'cli-check') {
      const connection = connectionOf(data.id)
      if (!connection || !cliAgent(connection.agentId)) throw Error('CLI 连接不存在')
      const selection = { agentId: connection.agentId, expectedExecutable: connection.executable || '', ...data }
      verifyProgram(connection, selection)
      const availability = await cli.check({ ...connection })
      verifyProgram(connection, selection)
      return { availability }
    }
    if (action === 'cli-models') {
      let agent
      let executable = ''
      if (data.connectionId !== undefined && data.connectionId !== null && data.connectionId !== '') {
        const connection = connectionOf(clean(data.connectionId, 160))
        if (!connection) return { ok: false, supported: false, error: 'CLI 连接不存在', models: [] }
        agent = cliAgent(connection.agentId)
        executable = connection.executable || ''
      } else {
        agent = cliAgent(clean(data.agentId, 80))
        executable = clean(data.executable, 4096)
        if (executable && (!isAbsolute(executable) || executable.includes('\0'))) {
          return { ok: false, supported: true, error: '可执行文件必须使用绝对路径', models: [] }
        }
      }
      if (!agent) return { ok: false, supported: false, error: '未知的 CLI 类型', models: [] }
      if (typeof cli.probeModels !== 'function') return { ok: true, supported: false, models: [] }
      try {
        return await cli.probeModels({ agentId: agent.id, executable, refresh: data.refresh === true })
      } catch {
        return { ok: false, supported: true, error: '无法获取模型列表，请手动输入模型名称', models: [] }
      }
    }
    if (action === 'direct') return openDirect(data.id)
    if (action === 'roster') return { members: room ? roster(room).map(({ id, name, mention, role, provider, avatar, avatarUrl, logo, portrait, modelName, kind, agentId }) =>
      ({ id, name, mention, role, provider, avatar, avatarUrl, logo, portrait, modelName, kind, agentId })) : [] }
    if (action === 'summary') return { room: room ? view(room) : null }
    if (action === 'list') return { bots: state.bots.map(visibleBot), connections, cliAgents: cli?.agents || [],
      rooms: state.rooms.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .map(room => ({ ...view(room), preview: projectPreview(room) })),
      legacy: (legacy?.listGroups() || []).filter(g => !state.rooms.some(r => r.legacyId === g.id)).map(g => ({ id: g.id, title: g.title })) }
    if (action === 'import') {
      if (migrating.has(data.legacyId)) throw Error('正在读取旧群')
      migrating.add(data.legacyId)
      try {
        const group = legacy?.getGroup(data.legacyId)?.group
        if (!group) throw Error('旧群不存在')
        return { ids: await importProfiles(group) }
      } finally { migrating.delete(data.legacyId) }
    }
    if (action === 'bot') {
      const old = botOf(data.id)
      if (data.id && !old) throw Error('找不到这只 Bot')
      const kind = data.kind ?? old?.kind ?? 'model'
      if (kind !== 'model' && kind !== 'cli') throw Error('请选择 Bot 类型')
      if (old && kind !== (old.kind ?? 'model')) throw Error('已创建的 Bot 不可更改类型，请创建新的 Bot')
      const connection = kind === 'cli' ? connectionOf(data.connectionId) : undefined
      const agent = connection && cliAgent(connection.agentId)
      const model = kind === 'model'
        ? (await catalog()).models.find(m => m.provider === data.provider && m.id === data.model)
        : undefined
      if (kind === 'cli' && !agent) throw Error('请选择已配置的 CLI 连接')
      if (kind === 'model' && !model) throw Error('请选择当前可用的模型')
      const bot = botProfile(data, { old, kind, connection, agent, model })
      artwork.delete(bot)
      if (!old) state.bots.push(bot)
      save()
      return { bot: visibleBot(bot) }
    }
    if (action === 'create') {
      if (data.legacyId && state.rooms.some(r => r.legacyId === data.legacyId)) throw Error('旧群已升级')
      const old = data.legacyId ? legacy?.getGroup(data.legacyId)?.group : null
      if (data.legacyId && !old) throw Error('旧群不存在')
      const title = clean(data.title, 60)
      const workspaceId = clean(data.workspaceId)
      if (!title || !botOf(data.leadId)) throw Error('请选择主管 Bot，并填写群名')
      const imported = old ? state.bots.filter(b => b.legacyKey?.startsWith(old.id + '/')) : []
      if (old && imported.length !== old.members.filter(m => m.kind === 'native').length) throw Error('请先导入旧群 Bot')
      const chosen = Array.isArray(data.memberIds) ? data.memberIds : []
      if (chosen.some(id => !botOf(id))) throw Error('部分 Bot 已不可用，请重新选择')
      const memberIds = [...new Set([data.leadId, ...imported.map(b => b.id), ...chosen])]
      if (memberIds.length > 8) throw Error('每群最多八只 Bot，请从旧群 Bot 中选主管')
      if (old && creating.has(old.id)) throw Error('正在升级旧群')
      if (old) creating.add(old.id)
      try {
        const created = await createConversation({ title, lead: botOf(data.leadId), memberIds, workspaceId,
          legacyId: old?.id, settings: data })
        return { room: view(created) }
      } finally {
        if (old) creating.delete(old.id)
      }
    }
    if (!room) throw Error('群不存在')
    if (action.startsWith('collaboration') && data.expectedEpoch !== room.projectEpoch) throw Error('请刷新当前群聊')
    if (action === 'collaboration-prepare') return prepareMode(room, data)
    if (action === 'collaboration-view') {
      const round = room.rounds.find(r => sameProject(room, r) && r.workflow && r.workflow.id === data.workflowId)
      if (!round) throw Error('未找到这次协作')
      return { workflow: workflowView(round.workflow, true), goal: round.text,
        canContinue: canContinue(round) && room.rounds.at(-1) === round }
    }
    if (action === 'collaboration-note') {
      const { workflow: flow } = currentFlow(room, data.workflowId)
      if (flow.state !== 'running' || flow.revision !== data.revision) throw Error('进度已更新，请确认最新要求')
      const text = clean(data.note, 2001)
      if (!text || text.length > 2000 || flow.notes.length >= 5) throw Error('最多补充 5 次，每次 1 至 2000 字')
      flow.notes.push(text)
      flow.revision++
      save()
      return { workflow: workflowView(flow, true) }
    }
    if (['lead', 'remove', 'member', 'members', 'collaboration'].includes(action) &&
        room.rounds.some(r => sameProject(room, r) && r.workflow?.state === 'running')) throw Error('本次协作进行中，结束后再修改成员或协作方式')
    if (room.collaboration?.burger && ['lead', 'remove'].includes(action) &&
        [room.collaboration.executorId, room.collaboration.reviewerId].includes(data.id)) {
      throw Error('请先在群设置中更换汉堡分工或关闭汉堡模式')
    }
    if (action === 'codex-folder-decision') {
      const request = codexFolders.get(data.requestId)
      if (request?.room !== room || request.entry.projectEpoch !== data.expectedEpoch ||
          request.entry.cwd !== data.cwd || !['allow-once', 'cancel'].includes(data.decision)) {
        throw Error('文件夹确认已失效，请查看最新请求。')
      }
      // Consume before resuming: duplicate owner clicks cannot start a second process.
      codexFolders.delete(data.requestId)
      invalidateViews()
      request.resolve(data.decision)
      return {}
    }
    if (action === 'answer-question') return answerGroupQuestion(room, data)
    if (action === 'retry-assignment' || action === 'skip-assignment') {
      const retryTaskId = recovery.command(room, data, action === 'skip-assignment')
      return { room: view(room), retryTaskId }
    }
    if (['review-create', 'review-note', 'review-reply', 'review-accept', 'review-undo',
         'review-edit', 'review-content', 'review-confirm', 'review-preview', 'review-keep', 'review-defer'].includes(action)) return reviewCommand(room, action, data)
    if (action === 'retry') {
      const retry = latestRetry(room)
      if (!retry) throw Error('这个群没有待重试的投递')
      // Between drawer refreshes even the same Bot can fail in a different round.
      const ids = data.expectedDeliveryIds
      if (ids !== undefined && !matchesFailures(retry.failed, ids)) throw Error(retryChanged)
      assertWorkspaceCurrent(room)
      if (retrying.has(retry.round)) throw Error('重试请求已提交，请稍后查看投递状态')
      const requestId = randomUUID()
      // A queued dispatch may run after more recipients fail. Freeze the
      // selection for current clients, preserving older unscoped commands.
      const selection = data.onlyDeliveryId !== undefined || (ids && data.expectedEpoch)
        ? queueSelection(room, retry, data, requestId) : null
      const text = selection?.text ?? '重试失败投递 ' + retry.round.key
      retrying.add(retry.round)
      try {
        await controller().prompt({ sessionId: room.id, requestId, mode: 'queue',
          content: [{ type: 'text', text }] }, new AbortController().signal)
        selection?.accept()
      } catch (error) {
        retryTickets.get(room)?.delete(requestId)
        throw error
      } finally { retrying.delete(retry.round) }
      return { room: view(room) }
    }
    if (action === 'project-preview') return { workerCwd: workerDirectory(clean(data.workspaceId), room.id, true) }
    if (action === 'project') {
      const workspaceId = clean(data.workspaceId)
      if (recovery.busy(room) || [...active.keys()].some(key => key.startsWith(room.id + '/')) ||
          room.members.some(member => pending.has(member.sessionId) || runningCli.has(cliKey(room, member.id)))) {
        throw Error('群成员正在工作，请结束本轮后切换项目')
      }
      const cwd = workerDirectory(workspaceId, room.id)
      if (data.expectedCwd !== undefined && cwd !== data.expectedCwd) throw Error('项目目录已变更，请重新确认')
      if (workspaceId === room.workspaceId && cwd === room.workerCwd) return { room: view(room) }
      if (room.cliWriteAccess) record(room, '切换工作区，CLI 写入授权已重置')
      rotateProject(room, 'switch')
      room.updatedAt = room.projectChangedAt
      room.workspaceId = workspaceId
      room.workerCwd = cwd
    } else if (action === 'title') {
      const title = clean(data.title, 60)
      if (!title) throw Error('请输入群名')
      await controller().rename({ sessionId: room.id, title })
      room.title = title
    } else if (action === 'members') {
      const ids = [...new Set(Array.isArray(data.ids) ? data.ids : [])].filter(id => !room.members.some(member => member.id === id))
      if (ids.some(id => !botOf(id))) throw Error('部分 Bot 已不可用，请重新选择')
      if (room.members.length + ids.length > 8) throw Error('每群最多八只 Bot')
      room.members.push(...ids.map(id => ({ id })))
      for (const id of ids) record(room, displayName(botOf(id)) + ' 加入群聊')
    } else if (action === 'member') {
      if (!botOf(data.id)) throw Error('Bot 不存在')
      const member = room.members.find(m => m.id === data.id)
      if (!member && room.members.length >= 8) throw Error('每群最多八只 Bot')
      if (member) {
        member.role = clean(data.role, 200)
        delete member.templateRole
      } else room.members.push({ id: data.id, ...(data.role ? { role: clean(data.role, 200) } : {}) })
    } else if (action === 'remove') {
      if (data.id === room.leadId) throw Error('请先指定新的主管')
      const member = room.members.find(m => m.id === data.id)
      if (pending.has(member?.sessionId) || runningCli.has(cliKey(room, data.id)) || recovery.busy(room, { memberId: data.id })) throw Error('这只 Bot 正在回复，请稍后移出')
      if (member?.sessionId) (room.previousSessions ??= []).push(member.sessionId)
      room.members = room.members.filter(m => m.id !== data.id)
      if (member) record(room, displayName(botOf(data.id)) + ' 已移出群聊')
    } else if (action === 'lead') {
      const plan = leadPlan(room, data.id)
      if (data.expectedPlan !== undefined && JSON.stringify(plan) !== JSON.stringify(data.expectedPlan)) {
        throw Error('主管或分工已变化，请重新确认。')
      }
      if (room.leadId !== data.id) {
        for (const change of plan) {
          if (change.source === 'custom') continue
          const member = room.members.find(m => m.id === change.id)
          if (change.source === 'template') {
            member.role = change.after
            member.templateRole = true
          } else {
            delete member.role
            delete member.templateRole
          }
        }
        record(room, displayName(botOf(data.id)) + ' 成为主管')
        room.leadId = data.id
      }
    } else if (action === 'decide') {
      const item = room.suggestions?.find(s => sameProject(room, s) && s.id === data.suggestionId)
      if (!item) throw Error('建议已处理或来自其他会话')
      if (data.accept === true) {
        const bot = botOf(item.botId)
        const updated = [bot.preference, item.rule].filter(Boolean).join('\n')
        if (updated.length > 2000) throw Error('请先精简 Bot 通用偏好')
        bot.preference = updated
      }
      room.suggestions = room.suggestions.filter(s => s !== item)
    } else if (action === 'rules') {
      if (room.workspaceId) state.projects[room.workspaceId] = clean(data.rules, 4000)
      else room.rules = clean(data.rules, 4000)
    } else if (action === 'collaboration') {
      const mode = checkMode(room, data.collaboration)
      if (mode) room.collaboration = mode
      else delete room.collaboration
      record(room, '群默认协作方式已改为' + modeName(mode))
    } else if (action === 'max-attempts') {
      configureReview(room, data)
    } else if (action === 'workspace-write') {
      if (data.allow === true) {
        if (!room.workspaceId) throw Error('请先为本群关联工作区，再放行 CLI 写入')
        if (!room.cliWriteAccess) record(room, '已放行 CLI 成员写入工作区')
        room.cliWriteAccess = true
        room.cliWriteAccessAt = Date.now()
      } else {
        if (room.cliWriteAccess) record(room, '已收回 CLI 成员写入工作区')
        room.cliWriteAccess = false
        delete room.cliWriteAccessAt
      }
    } else if (action === 'accept-assignment') {
      const acceptedTaskId = acceptAssignment(room, data.taskId)
      save()
      return { room: view(room), acceptedTaskId }
    } else throw Error('未知操作')
    save()
    return { room: view(room) }
  }

  function suggest(sessionId, rule) {
    const room = state.rooms.find(r => r.members.some(m => m.sessionId === sessionId))
    const member = room?.members.find(m => m.sessionId === sessionId)
    const text = clean(rule, 300)
    if (!member || !text) throw Error('请在群成员执行会话中提出一条通用偏好')
    const suggestions = room.suggestions ??= []
    const current = currentRows(room, suggestions)
    const same = current.find(item => item.botId === member.id && item.rule === text)
    if (same) return same
    if (current.length >= 12) throw Error('请先处理本群的待确认建议')
    const item = { id: randomUUID(), projectEpoch: room.projectEpoch, botId: member.id, rule: text }
    suggestions.push(item)
    save()
    return item
  }

  function event(sessionId, ev) {
    // The host emits events for every session. Only group inbox insertions
    // need a roster snapshot, and replaying a known key changes nothing.
    const room = ev.type === 'agent/inbox/spliced' && groupOf(sessionId)
    if (room && !room.direct) {
      const admissions = room.admissions || []
      let members
      for (const input of ev.data.inserted || []) {
        if (input.source?.kind !== 'user' || (input.source.principal && input.source.principal.kind !== 'owner')) continue
        const key = input.source.rpcId || input.id
        if (!key || room.expiredInputKeys?.includes(key) || room.rounds.some(r => r.key === key) ||
            admissions.some(a => a.key === key)) continue
        members ??= roster(room).map(({ id, nickname, modelName, model, name, role }) => ({ id, nickname, modelName, model, name,
          ...(room.template && { role: role || '' }) }))
        admissions.push({ key, projectEpoch: room.projectEpoch, leadId: room.leadId, members, ...reviewSnapshot(room),
          collaboration: room.collaboration || null, ...(room.collaboration && { modeBinding: modeBinding(room, room.collaboration) }) })
      }
      if (members) {
        room.admissions = admissions
        // DSH can replay an inbox entry even after it falls out of our rolling
        // history. Keep just its key, never treat it as a fresh instruction.
        if (admissions.length > 500) {
          const expired = room.expiredInputKeys ??= []
          for (const input of admissions.splice(0, admissions.length - 500)) expired.push(input.key)
        }
        save()
      }
    }
    const wait = pending.get(sessionId)
    if (!wait) return
    // 任何会话事件都算「还在动」：思考、读文件、跑工具、说话。这样续期的是空闲预算，
    // 而不是从投递起算的墙钟。未返回的工具调用额外压住空闲计时——工具自己有超时。
    // 只认本次投递之后的事件：历史回放里的旧 tool/call 没有配对结果，会把空闲计时永久压住。
    if (!wait.finished && (!ev.time || ev.time >= wait.startedAt)) {
      const callId = ev.data?.callId || ev.data?.message?.toolCallId
      if (ev.type === 'tool/call') {
        wait.tool?.(ev.data?.callId, ev.data)
        if (ev.data?.name === 'ask_user_question') {
          wait.questionCall = ev.data?.callId
          wait.pause?.()
        }
      } else if (ev.type === 'tool/result') {
        wait.tool?.(callId, false)
        if (callId && callId === wait.questionCall) {
          delete wait.questionCall
          wait.resume?.()
        }
      } else if (ev.type !== 'turn/end') {
        wait.touch?.()
      }
    }
    const previouslyStarted = wait.started
    if (ev.type === 'agent/inbox/spliced' && ev.data.target === 'next-turn') {
      const { start, removedCount = 0, inserted = [], outcome } = ev.data
      const index = inserted.findIndex(m => m.source?.rpcId === wait.id)
      const previous = wait.queueIndex
      if (index >= 0) {
        wait.admitted = true
        wait.queueIndex = start + index
      } else if (previous !== undefined && start <= previous) {
        if (previous < start + removedCount) {
          wait.queueIndex = undefined
          wait.started = outcome !== 'canceled'
        } else {
          wait.queueIndex += inserted.length - removedCount
        }
      }
    }
    if (ev.type === 'user/message' && ev.data?.source?.rpcId === wait.id) {
      wait.admitted = true
      wait.started = true
      wait.identified = true
    } else if (wait.identified && wait.target?.stage && ev.type === 'user/message' && ev.data?.source?.kind === 'user') {
      wait.superseded = true
    }
    if (!wait.started || wait.finished) return
    // Inbox removal alone cannot identify the author of a completed turn.
    if (wait.target?.stage && (!wait.identified || wait.superseded)) {
      if (ev.type === 'turn/end') wait.reject(Object.assign(Error('未能确认协作回复属于当前请求，请核实。'), { settled: true }))
      return
    }
    if (wait.target?.stage && (ev.type === 'tool/call' || ev.type === 'tool/result')) delete wait.finalAnswer
    if (!previouslyStarted) wait.progress?.({ phase: 'working' })
    // Some hosts expose transient chunks; others deliver only the settled
    // message. Count text once in either case. Never count reasoning, tool
    // arguments or replayed content as evidence of recent output.
    const currentOutput = wait.progress && !wait.replaying && (!ev.time || ev.time >= wait.startedAt)
    if (currentOutput && (ev.type === 'assistant/live-chunk' || ev.type === 'assistant/chunk')) {
      const chunk = ev.data?.chunk
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text) {
        wait.streamBytes += Buffer.byteLength(chunk.text)
        wait.progress({ bytes: wait.outputBytes + wait.streamBytes, phase: wait.openTools.size ? 'tool' : 'working' })
      }
    }
    if (ev.type === 'assistant/message') {
      const text = (ev.data.message?.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
      if (wait.target?.stage) {
        const usingTools = ev.data.message?.content?.some(b => b.type === 'tool-call' || b.type === 'tool_use')
        wait.finalAnswer = usingTools ? '' : text
      }
      if (currentOutput) {
        wait.outputBytes += Math.max(wait.streamBytes, Buffer.byteLength(text))
        wait.streamBytes = 0
        wait.progress({ bytes: wait.outputBytes, phase: wait.openTools.size ? 'tool' : 'working' })
      }
      if (text) {
        wait.text.push(text)
        const target = wait.coordination?.target
        if (settledTasks(target)) wait.afterTasks = target.tasks.length
      }
    }
    if (ev.type === 'turn/end') {
      wait.finished = true
      const reason = ev.data?.reason
      if ((wait.target?.stage && reason?.kind !== 'completed') || (reason && !['completed', 'yielded'].includes(reason.kind))) {
        const partial = wait.target?.memberId && wait.text.join('\n\n')
        wait.reject(Object.assign(Error(clean(reason?.error?.message, 300) || '回合结束：' + (reason?.kind || 'unknown')),
          { settled: true, ...(partial && { partialOutput: partial }) }))
      }
      else {
        // A tool preamble, a yielded turn or text predating a later rework
        // cannot stand in for a finished summary.
        if (reason?.kind === 'completed' && wait.afterTasks && wait.afterTasks === wait.coordination.target.tasks.length) {
          wait.coordination.finalText = wait.text.at(-1)
        }
        wait.resolve((wait.target?.stage ? wait.finalAnswer : wait.text.join('\n\n')) || '（无文字回复）')
      }
    }
  }

  function folderIdentity(cwd) {
    try {
      if (isAbsolute(cwd)) {
        const path = realpathSync(cwd)
        const stat = statSync(path, { bigint: true })
        if (stat.isDirectory()) return { path, key: JSON.stringify([path, String(stat.dev), String(stat.ino)]) }
      }
    } catch { /* Do not echo a local path into a supervisor reply. */ }
    throw Error('无法确定群工作区目录')
  }

  async function confirmCodexFolder(room, target, member, task, signal, parent, input) {
    const { cwd, checkGrant } = input
    const identity = folderIdentity(cwd)
    const entry = { id: randomUUID(), roomId: room.id, projectEpoch: room.projectEpoch,
      botId: member.id, botName: target.name, direct: Boolean(room.direct), cwd: identity.path,
      task, askedAt: Date.now() }
    const stop = parent ? AbortSignal.any([signal, parent.owner.signal].filter(Boolean)) : signal
    const verify = () => {
      stop?.throwIfAborted()
      checkGrant()
      assertWorkspaceCurrent(room)
      if (room.workerCwd !== cwd || folderIdentity(cwd).key !== identity.key) throw Error('文件夹已变更，请重新派工。')
    }
    verify()
    const answer = Promise.withResolvers()
    const timer = setTimeout(() => answer.resolve('timeout'), approvalMs)
    codexFolders.set(entry.id, { room, target, entry, resolve: answer.resolve })
    parent?.holdApproval(true)
    invalidateViews()
    try {
      const decision = await raceWithSignal(answer.promise, stop)
      if (decision === 'timeout') throw Error('等待文件夹确认超时，Codex 未重试。')
      if (decision !== 'allow-once') throw Error('已取消本次文件夹确认，Codex 未重试。')
    } finally {
      clearTimeout(timer)
      parent?.holdApproval(false)
      if (codexFolders.delete(entry.id)) invalidateViews()
    }
    verify()
    // The launcher rechecks the same grant after asynchronous executable lookup.
    return cli.run({ ...input, signal: stop, confirmedCodexCwd: cwd, checkGrant: verify })
  }

  async function askCli(room, target, profile, member, content, references, signal, previous, assignment, roles, checkRecipient, parent) {
    const connection = connectionOf(profile.connectionId)
    if (!connection || !cliAgent(connection.agentId)) throw Error('CLI 连接不可用，请重新绑定 Bot')
    if (content.some(block => block.type !== 'text') || references.length) {
      throw Error('CLI Bot 仅接收文字，请提供群工作区里的文件路径或粘贴必要内容')
    }
    // Capture before the first launch, including direct chats and supervisor assignments.
    if (connection.agentId === 'codex') checkRecipient ??= guardRecipient(room, member)
    const key = cliKey(room, member.id)
    if (runningCli.has(key)) throw Error('该 CLI Bot 仍在处理本会话的上一条任务')
    runningCli.set(key, { connectionId: connection.id, botId: member.id, startedAt: Date.now() })
    invalidateViews()
    try {
      const text = content.map(block => block.text).join('\n')
      const rules = !room.direct && (room.workspaceId ? state.projects[room.workspaceId] : room.rules)
      const task = [
        (room.direct ? '你正在与用户单独对话。' : '你正在群聊「' + room.title + '」中。') + '你的名称是 ' + target.name + '。',
        '分工：' + ((roles?.[member.id] ?? member.role ?? profile.role) || '无'),
        rules && '项目规则（优先于通用偏好）：\n' + rules,
        profile.preference && '通用偏好：\n' + profile.preference,
        previous && (room.direct ? '本私聊近期消息：\n' : '本群近期消息：\n') + previous,
        '本轮用户消息：\n' + text,
        assignment && '主管分工（只完成这项任务，回报结论与依据）：\n' + assignment,
      ].filter(Boolean).join('\n\n')
      signal?.throwIfAborted()
      target.requestId ||= randomUUID()
      save()
      const checkGrant = () => {
        checkRecipient?.()
        if (target.manualRetry) return recovery.check(target)
        if (target.parentTaskId && (!target.cliReworkGrant || target.cliReworkGrant !== room.cliReworkGrant || !room.allowCliRework)) {
          throw Error('CLI 自动返工授权已撤销')
        }
      }
      // Discovery can itself launch a process. A queued job or a slow probe
      // must not outlive the grant that authorized this particular revision.
      checkGrant()
      const probe = cli.probeModels && (options => { checkGrant(); return cli.probeModels(options) })
      const effectiveConnection = await resolveEffectiveCliConnection(connection, profile, probe, signal)
      checkGrant()
      signal?.throwIfAborted()
      assertWorkspaceCurrent(room)
      const progress = monitor.observe(room, target)
      const onProgress = ({ at, bytes }) => {
        if (!signal?.aborted) progress?.({ at, bytes })
      }
      const input = { connection: effectiveConnection, cwd: room.workerCwd, task, signal, checkGrant, onProgress, workspaceWrite: room.cliWriteAccess === true }
      let output
      try {
        output = await cli.run(input)
      } catch (error) {
        if (effectiveConnection.agentId !== 'codex' || error?.code !== 'CODEX_GIT_REQUIRED') throw error
        output = await confirmCodexFolder(room, target, member, assignment || text, signal, parent, input)
      }
      return output.trim() || '（CLI 无文字输出）'
    } finally {
      runningCli.delete(key)
      invalidateViews()
    }
  }

  async function ask(room, target, content, references, signal, previous, coordination = null, assignment = null, paragraph = null, parent = null, roles = parent?.coordination?.round?.roleSnapshot) {
    const botId = target.memberId || target.id
    const profile = botOf(botId)
    const member = room.members.find(m => m.id === botId)
    if (!member || !profile) throw Error('Bot 已不可用')
    recovery.check(target)
    assertWorkspaceCurrent(room)
    const recipient = !room.direct && !target.memberId ? guardRecipient(room, member) : null
    const checkRecipient = target.stage ? () => { recipient?.(); stageGuards.get(target)?.() } : recipient
    if (profile.kind === 'cli') return askCli(room, target, profile, member, content, references, signal, previous, assignment, roles, checkRecipient, parent)
    const epoch = room.projectEpoch
    if (!member.sessionId) {
      const cwd = room.workerCwd || (await controller().resolveAgent(room.id)).agent?.session.header.cwd
      if (!cwd) throw Error('无法确定群工作区目录')
      if (epoch !== room.projectEpoch) throw Error(oldDelivery)
      checkRecipient?.()
      signal?.throwIfAborted()
      const { sessionId } = await controller().create({ sessionId: 'session-' + randomUUID(), cwd })
      // An aborted supervisor can release the group while a child session
      // is still opening. Never attach that session to a different binding.
      try {
        recovery.check(target)
        checkRecipient?.()
        if (epoch !== room.projectEpoch || !room.members.includes(member) || member.sessionId) throw Error(oldDelivery)
      } catch (error) {
        (room.previousSessions ??= []).push(sessionId)
        save()
        throw error
      }
      member.sessionId = sessionId
      save()
    }
    const resolved = await controller().resolveAgent(member.sessionId)
    checkRecipient?.()
    if (!resolved.agent) throw Error('成员会话无法打开')
    const agent = resolved.agent
    const selection = { provider: profile.provider, model: profile.model,
      ...(profile.reasoningEffort ? { reasoningEffort: profile.reasoningEffort } : {}) }
    if (!(await catalog()).models.some(m => m.provider === selection.provider && m.id === selection.model)) {
      throw Error('模型不可用，请在 Bot 资料中重新绑定')
    }
    if (modelInfo && content.some(block => block.type === 'image' && !block.offloaded) &&
        (await modelInfo(selection))?.inputModalities?.includes('image') === false) {
      throw Error('绑定的模型不支持图片输入。请在 Bot 资料的「模型与连接」中选择支持图片的模型，或改发纯文字。')
    }
    if (epoch !== room.projectEpoch) throw Error(oldDelivery)
    signal?.throwIfAborted()
    assertWorkspaceCurrent(room)
    recovery.check(target)
    checkRecipient?.()
    agent.model.select(selection)
    const context = [
      room.direct ? '你正在与用户单独对话，你的名称是 ' + target.name : '你是群聊中的 ' + target.name,
      (room.direct ? '默认分工：' : '本群分工：') + ((roles?.[botId] ?? member.role ?? profile.role) || '无'),
      '通用偏好：' + (profile.preference || '无'),
      !room.direct && '优先执行的规则：' + ((room.workspaceId ? state.projects[room.workspaceId] : room.rules) || '无'),
      paragraph && '仅审阅本次指定段落。先用 conductor_review_paragraph 读取 paragraphId: ' + paragraph.id +
        '，仅当 revision 为 ' + paragraph.revision + ' 时使用 conductor_review_note 留下意见。如用户要求改文，附上完整替换段落。' +
        '不要派工、执行命令或修改文件。最后简短告知用户审阅结果。',
      coordination ? '你是主管。遇到需要不同分工的任务，使用 conductor_delegate 一次列出多个具体子任务（可附带 acceptanceCriteria 验收标准）。' +
        '工具会并行派工并返回成员的结果；若结果被截断可用 conductor_read_assignment 分页读取已保存的输出（最多约 2 万字，超长原文的其余部分不会保存）。' +
        reviewInstructions(coordination) +
        '本条消息最多执行 ' + MAX_TASKS_PER_ROUND + ' 项分工（含返工）。请清晰汇总结果和未完成事项。小问题可直接回答。' +
        '本群可委派成员及 ID：' + JSON.stringify(roster(room).filter(bot => bot.id !== target.id)
          .map(({ id, name, role }) => ({ id, name, role: roles?.[id] ?? role }))) : '',
      assignment ? '你收到主管委派。只完成这项分工，将结论和依据交还主管：\n' + assignment : '',
      previous && (room.direct ? '近期私聊：\n' : '本群近期消息：\n') + previous,
    ].filter(Boolean).join('\n')
    const id = target.requestId ||= randomUUID()
    const contextId = target.contextId ||= randomUUID()
    save()
    signal?.throwIfAborted()
    if (pending.has(member.sessionId)) throw Error('该成员仍在处理上一条消息')
    const cliBudget = coordination && room.members.some(m => botOf(m.id)?.kind === 'cli')
      ? Math.max(...cli.timeouts) * 60_000 : 0
    const idleMs = Number(profile.idleMinutes) > 0 ? profile.idleMinutes * 60_000 : deliveryIdleMs
    const maxMs = (Number(profile.maxMinutes) > 0 ? profile.maxMinutes * 60_000 : deliveryMaxMs) + cliBudget
    const abortText = reason => reason === 'idle' ? `投递中断：${span(idleMs)}没有新进展`
      : reason === 'approval' ? `等待审批超时：累计等待超过 ${span(approvalMs)}`
      : reason === 'max' ? `投递超时：超过 ${span(maxMs)}仍未结束`
        : reason === 'parent' ? '投递被上级取消' : '投递已中止'
    let stopWait = () => {}
    const lifetime = new AbortController()
    const owner = { roomId: room.id, projectEpoch: epoch, botId, botName: target.name, signal: lifetime.signal }
    try {
      return await new Promise((resolve, reject) => {
        let settled = false
        let idleTimer = null
        let clock
        const clearTimers = () => {
          clearTimeout(idleTimer)
          clock?.stop()
          idleTimer = null
        }
        // 新事件续期空闲计时，原生审批单独计时。审批结束后继续使用剩余的执行时间。
        const wait = {
          id, text: [], started: false, coordination, paragraph, finished: false,
          target, parent, owner, group: room.direct ? null : owner,
          startedAt: Date.now(), openTools: new Map(), paused: false, live: false,
          progress: monitor.observe(room, target), outputBytes: 0, streamBytes: 0, replaying: true,
          settle(fn) {
            if (settled) return
            settled = true
            wait.finished = true
            invalidateViews()
            clearTimers()
            signal?.removeEventListener('abort', onParentAbort)
            fn()
          },
          resolve: value => wait.settle(() => resolve(value)),
          reject: error => wait.settle(() => reject(error)),
        }
        stopWait = () => {
          clearTimers()
          signal?.removeEventListener('abort', onParentAbort)
        }
        const arm = () => {
          clearTimeout(idleTimer)
          idleTimer = null
          if (!wait.live || settled || wait.paused || wait.openTools.size || clock?.held) return
          idleTimer = setTimeout(() => abortWith('idle'), idleMs)
        }
        const abortWith = reason => {
          if (settled) return
          const partial = wait.text.join('\n\n').slice(0, 20000)
          // 先落定再取消：取消会立刻带出一个 turn/end 事件，先 settle 才能保证
          // 用户看到的是「中断原因」，而不是被那条 turn/end 抢先写成「回合结束：aborted」。
          wait.settle(() => reject(Object.assign(Error(abortText(reason)), {
            settled: true, ...(partial ? { partialOutput: partial } : {}),
          })))
          agent.cancel?.({ kind: 'parent' })
        }
        const onParentAbort = () => abortWith('parent')
        wait.touch = () => { if (!settled) arm() }
        wait.tool = (callId, open) => {
          if (settled || !callId) return
          if (open) {
            const args = typeof open.arguments === 'string' && open.arguments.length <= 12000 ? open.arguments : undefined
            wait.openTools.set(callId, { name: open.name, args })
          } else wait.openTools.delete(callId)
          if (wait.started && !wait.replaying) wait.progress?.({ phase: wait.openTools.size ? 'tool' : 'working' })
          arm()
        }
        wait.holdApproval = hold => {
          if (settled) return
          if (hold) clock.hold()
          else clock.release()
          arm()
        }
        wait.pause = () => {
          if (settled) return
          wait.paused = true
          clearTimeout(idleTimer)
          idleTimer = null
        }
        wait.resume = () => {
          if (settled || !wait.paused) return
          wait.paused = false
          arm()
        }
        wait.change = () => {
          if (settled) return
          wait.live = true
          arm()
          if (wait.admitted) {
            if (agent.status === 'idle') {
              if (wait.queueIndex !== undefined) agent.inbox.remove(id)
              agent.inbox.remove(contextId)
              wait.reject(Object.assign(Error('宿主上次中断，请重试该成员'), { settled: true }))
            }
            return
          }
          checkRecipient?.()
          agent.inject({ id: contextId, role: 'user', source: { kind: 'conductor-room-context', form: 'instructions' }, content: [{ type: 'text', text: context }] })
          for (const reference of references) agent.inject(reference)
          checkRecipient?.()
          agent.followup({ id, role: 'user', source: { kind: 'user', rpcId: id }, content })
        }
        pending.set(member.sessionId, wait)
        invalidateViews()
        signal?.addEventListener('abort', onParentAbort, { once: true })
        clock = deliveryClock(maxMs, approvalMs, abortWith)
        if (coordination) coordination.wait = wait
        for (const ev of agent.session.snapshotEvents(0)) {
          event(member.sessionId, ev)
          if (wait.finished) return
        }
        wait.replaying = false
        wait.change()
      })
    } finally {
      lifetime.abort()
      if (coordination) delete coordination.wait
      stopWait()
      pending.delete(member.sessionId)
      invalidateViews()
    }
  }

  function canDelegate(sessionId) {
    const wait = pending.get(sessionId)
    return Boolean(wait?.started && !wait.finished && wait.coordination)
  }

  function cliReworkAllowed(coordination) {
    return coordination.reviewMode === 'auto' && Boolean(coordination.cliReworkGrant) &&
      coordination.room.cliReworkGrant === coordination.cliReworkGrant && coordination.room.allowCliRework === true
  }

  function reviewInstructions(coordination) {
    if (coordination.reviewMode === 'summary') return '收到成员结果后直接汇总，本轮不自动审查或返工。'
    const check = '用 conductor_review_assignment 逐项核验。符合标准则 approve，存在实质问题则 reject 并给出具体修改建议。'
    if (coordination.reviewMode === 'suggest') return check + '只提出建议，禁止自动返工、改派或另起任务重复执行。'
    return check + '每项最多提交 ' + coordination.maxAttempts + ' 次（含首稿）。' +
      (cliReworkAllowed(coordination) ? '本群允许 CLI 自动返工。' : 'CLI 自动返工未授权，不能将修改任务交给 CLI。') +
      '达到上限或需要确认时停止新增派工，汇总现有结果和遗留问题，不得另起任务绕过限制。'
  }

  function canReviewAssignment(sessionId) {
    return canDelegate(sessionId) && pending.get(sessionId).coordination.reviewMode !== 'summary'
  }

  // Tasks are appended in execution order, including reassignments.
  function latestSubmission(history, task) {
    for (const item of history) if (item.parentTaskId === task.id) task = item
    return task
  }

  async function delegate(sessionId, assignments, toolSignal) {
    if (!canDelegate(sessionId)) throw Error('只有正在处理群消息的主管可以派工')
    const coordination = pending.get(sessionId).coordination
    const { room, target, signal } = coordination
    if (!Array.isArray(assignments) || !assignments.length || assignments.length > 7) throw Error('每次请选择 1 到 7 位成员')
    const names = roster(room)
    const history = target.tasks ??= []
    const seen = new Set()
    const planned = assignments.map(input => {
      const member = names.find(bot => bot.id === input?.memberId)
      const goal = clean(input?.goal, 4000)
      if (!member || member.id === target.id || !goal || seen.has(member.id)) {
        throw Error('请为每位其他群成员指定一项具体任务，成员 ID 不能重复')
      }
      seen.add(member.id)
      // A repeated delegation can name either the original assignee or a later reviewer.
      const matches = task => task.memberId === member.id && task.goal === goal
      const existing = history.find(task => !task.parentTaskId && matches(task)) || history.findLast(matches)
      return { member, goal, existing, acceptanceCriteria: clean(input?.acceptanceCriteria, 2000), maxAttempts: input?.maxAttempts }
    })
    coordination.calls = (coordination.calls || 0) + 1
    if (coordination.calls > MAX_DELEGATE_CALLS) throw Error('本次群消息的派工已结束，请根据收到的结果汇总')
    const fresh = planned.filter(item => !item.existing)
    if (history.length + fresh.length > MAX_TASKS_PER_ROUND) throw Error('本次群消息最多派出 ' + MAX_TASKS_PER_ROUND + ' 项分工')
    if (fresh.length && target.assignmentsClosed) throw Error('本轮已停止新增派工，请汇总当前结果')
    const jobs = planned.map(({ member, goal, acceptanceCriteria, maxAttempts, existing }) => {
      if (existing) return latestSubmission(history, existing)
      const task = createTaskRecord({
        id: randomUUID(), member, goal, acceptanceCriteria,
        reviewMode: coordination.reviewMode,
        maxAttempts: Math.min(coordination.maxAttempts, normalizeMaxAttempts(maxAttempts ?? coordination.maxAttempts)),
      })
      history.push(task)
      return task
    })
    save()
    const combined = AbortSignal.any([signal, toolSignal].filter(Boolean))
    await Promise.all(jobs.map(task => runDelegatedTask(coordination, task, combined)))
    return JSON.stringify(jobs.map(serializeTaskResult))
  }

  function runMemberSerialized(coordination, memberId, fn) {
    const locks = coordination.memberLocks ??= new Map()
    const prev = locks.get(memberId) || Promise.resolve()
    const next = prev.catch(() => {}).then(fn)
    const tail = next.catch(() => {})
    locks.set(memberId, tail)
    tail.finally(() => { if (locks.get(memberId) === tail) locks.delete(memberId) })
    return next
  }

  async function retryAssignment(room, round, target, task) {
    // Only compact plain text can be reconstructed from a round. Never send
    // a truncated message or silently drop images and session references.
    let message = { content: [{ type: 'text', text: round.text }] }
    let references = []
    if (round.needsOriginalInput) {
      const { agent } = await controller().resolveAgent(room.id)
      const messages = agent?.session.snapshotEvents(0).filter(ev => ev.type === 'user/message').map(ev => ev.data) || []
      const index = messages.findIndex(m => m.source?.kind === 'user' && (m.source.rpcId || m.id) === round.key)
      message = messages[index]
      if (!message || (message.source.principal && message.source.principal.kind !== 'owner')) throw Error('宿主无法读取原消息')
      for (const item of messages.slice(index + 1)) {
        if (item.source?.kind === 'user') break
        if (item.source?.kind === 'session-reference') references.push(item)
      }
      if (references.length !== round.referenceCount) throw Error('原消息引用已变更，请重新派工')
    }
    recovery.check(task)
    const previous = contextTail(currentRows(room, room.rounds.slice(0, room.rounds.indexOf(round))))
    const prompt = repeatPrompt(target.tasks, task, botOf(task.memberId)?.kind === 'cli')
    // The original group turn has finished. Keep this receipt on its card,
    // with a fresh worker request, no supervisor and no new group delivery.
    await runDelegatedTask({ room, round, target, projectEpoch: round.projectEpoch, message, references,
      previous, recent: previous, publish() {} }, task, new AbortController().signal, prompt)
  }

  function runDelegatedTask(coordination, task, combined, promptOverride = null, bannerTitle = null) {
    const { room, message, references, previous, recent, publish } = coordination
    const running = coordination.running ??= new Map()
    if (!['queued', 'running'].includes(task.status)) return Promise.resolve()
    if (running.has(task.id)) return running.get(task.id)
    const work = runMemberSerialized(coordination, task.memberId, async () => {
      if (task.status === 'done' || task.status === 'failed') return
      if (!sameProject(room, coordination)) {
        task.status = 'interrupted'
        save()
        return
      }
      if (!task.manualRetry) task.binding = recovery.binding(room, task.memberId, true)
      task.status = 'running'
      task.startedAt = Date.now()
      delete task.endedAt
      save()
      const heading = bannerTitle || ('**分工 · ' + task.name + '**')
      const body = task.acceptanceCriteria
        ? task.goal + '\n\n验收标准：' + task.acceptanceCriteria
        : task.goal
      publish(botMarker(room, task.memberId) + heading + '\n\n' + body)
      try {
        const ctxHistory = botOf(task.memberId)?.kind === 'cli' ? recent : previous
        const assignmentText = promptOverride || (task.acceptanceCriteria
          ? task.goal + '\n\n验收标准：\n' + task.acceptanceCriteria
          : task.goal)
        monitor.begin(room, coordination.round, task)
        const rawReply = await ask(room, task, message.content, references, combined, ctxHistory, null,
          assignmentText, null, coordination.wait, coordination.round.roleSnapshot)
        task.originalReplyChars = rawReply.length
        task.reply = rawReply.slice(0, TASK_REPLY_STORAGE_LIMIT)
        recovery.check(task)
        task.status = 'done'
        if (!task.manualRetry) markReply(room, coordination.round, coordination.target, task)
      } catch (error) {
        task.status = 'failed'
        task.error = clean(error.summary || error.message, 300) || '执行中断'
        if (error.partialOutput) {
          task.originalReplyChars = error.partialOutput.length
          task.reply = error.partialOutput.slice(0, TASK_REPLY_STORAGE_LIMIT)
        }
        if (error.settled) { delete task.requestId; delete task.contextId }
        if (task.manualRetry) {
          try { recovery.check(task) } catch {
            task.status = 'interrupted'
            task.error = '补做期间分工或执行配置已变更，请先核对原任务'
          }
        }
      }
      task.endedAt = Math.max(task.startedAt, Date.now())
      monitor.finish(room, task)
      save()
      publish(botMarker(room, task.memberId) + '**' + task.name + '**\n\n' +
        (task.status === 'done' ? task.reply : ['未完成：' + task.error, task.reply].filter(Boolean).join('\n\n')))
    })
    running.set(task.id, work)
    return work
  }

  async function reviewAssignment(sessionId, input = {}, toolSignal) {
    if (!canDelegate(sessionId)) throw Error('只有正在处理群消息的主管可以核验分工')
    if (!canReviewAssignment(sessionId)) throw Error('本轮未开启自动审查')
    const coordination = pending.get(sessionId).coordination
    const { room, target, signal, publish } = coordination
    const history = target.tasks ??= []
    const task = history.find(item => item.id === input.taskId)
    if (!task) throw Error('找不到对应的分工任务')
    const latest = latestSubmission(history, task)
    if (latest !== task) return JSON.stringify(serializeTaskResult(latest))
    if (task.status !== 'done') throw Error('仅可核验已完成的分工任务')
    const verdict = input.verdict
    if (verdict !== 'approve' && verdict !== 'reject') throw Error('verdict 必须为 approve 或 reject')
    const reviewNote = clean(input.reviewNote, 2000)
    if (!reviewNote) throw Error('请填写核验意见 reviewNote')
    if (task.reviewStatus === 'approved') {
      return JSON.stringify({ taskId: task.id, verdict: 'approved', reviewNote: task.reviewNote || reviewNote, alreadyApproved: true })
    }
    const attempt = task.attempt || 1
    const baseMax = Math.min(coordination.maxAttempts, normalizeMaxAttempts(task.maxAttempts))
    const stopped = () => JSON.stringify({
      taskId: task.id, verdict: task.reviewStatus, attempt, maxAttempts: baseMax,
      hardCapped: task.reviewStatus === 'escalated', reviewNote: task.reviewNote, fixInstructions: task.fixInstructions,
      nextAction: '本轮已停止追加派工。请汇总现有成果和遗留问题，用户可在「分工」中接受当前稿或继续修改。',
    })
    if (['escalated', 'suggested', 'cli_confirmation'].includes(task.reviewStatus)) return stopped()
    if (verdict === 'approve') {
      task.reviewStatus = 'approved'
      task.reviewNote = reviewNote
      save()
      publish(botMarker(room, target.id) + formatReviewCard({ task, verdict: 'approved', reviewNote }))
      return JSON.stringify({ taskId: task.id, verdict: 'approved', attempt, maxAttempts: baseMax, reviewNote })
    }
    const budgetReached = history.length >= MAX_TASKS_PER_ROUND
    const assigneeId = input.reassignTo || task.memberId
    const isCli = botOf(assigneeId)?.kind === 'cli'
    const fixInstructions = clean(input.fixInstructions, 4000)
    let stop
    if (coordination.reviewMode === 'suggest') stop = 'suggested'
    else if (attempt >= baseMax || budgetReached || target.reworkClosed) stop = 'escalated'
    else if (isCli && !cliReworkAllowed(coordination)) stop = 'cli_confirmation'
    if (stop) {
      target.assignmentsClosed = true
      if (stop === 'escalated') target.reworkClosed = true
      task.reviewStatus = stop
      task.reviewNote = reviewNote
      task.fixInstructions = fixInstructions
      save()
      publish(botMarker(room, target.id) + formatReviewCard({ task, verdict: stop, reviewNote, budgetReached }))
      return stopped()
    }
    const assignee = roster(room).find(bot => bot.id === assigneeId)
    if (!assignee || assignee.id === target.id) throw Error('请选择本群有效的其他成员执行返工')
    if (!fixInstructions) throw Error('打回返工时必须提供具体的修改要求 fixInstructions')
    task.reviewStatus = 'rejected'
    task.reviewNote = reviewNote
    task.fixInstructions = fixInstructions
    // Record the successor before yielding so concurrent reviews see the same version.
    const reworkTask = createTaskRecord({
      id: randomUUID(), member: assignee, goal: task.goal,
      acceptanceCriteria: task.acceptanceCriteria, parentTask: task,
    })
    if (isCli) reworkTask.cliReworkGrant = coordination.cliReworkGrant
    history.push(reworkTask)
    save()
    publish(botMarker(room, target.id) + formatReviewCard({
      task, verdict: 'rejected', reviewNote, nextTask: reworkTask,
    }))
    const reassigned = assignee.id !== task.memberId
    const reworkPrompt = buildReworkPrompt({
      parentTask: task, acceptanceCriteria: task.acceptanceCriteria, reviewNote, fixInstructions, isCli, reassigned,
    })
    const combined = AbortSignal.any([signal, toolSignal].filter(Boolean))
    await runDelegatedTask(coordination, reworkTask, combined, reworkPrompt,
      `**返工（第 ${reworkTask.attempt}/${reworkTask.maxAttempts} 次提交） · ${assignee.name}**`)
    return JSON.stringify(serializeTaskResult(reworkTask))
  }

  function readAssignment(sessionId, input = {}) {
    if (!canDelegate(sessionId)) throw Error('只有正在处理群消息的主管可以读取分工完整结果')
    const { target } = pending.get(sessionId).coordination
    const task = (target.tasks || []).find(item => item.id === input.taskId)
    if (!task) throw Error('找不到对应的分工任务')
    return JSON.stringify(readTaskOutput(task, { offset: input.offset, limit: input.limit }))
  }

  async function collaborate(room, round, content, references, signal, previous, request, priorEvidence) {
    const flow = round.workflow
    const isCli = botOf(flow.mode.executorId)?.kind === 'cli'
    const guard = () => {
      signal?.throwIfAborted()
      if (!sameProject(room, round) || room.leadId !== flow.leadId || modeBinding(room, flow.mode) !== flow.binding ||
          room.rounds.at(-1) !== round) throw Error('项目、任务或成员已变化，请核对后重新发起')
    }
    return runWorkflow(flow, {
      isCli, save, guard, request, hasAttachments: Boolean(round.needsOriginalInput),
      limit: normalizeMaxAttempts(round.reviewLimit),
      mayRework: count => count < Math.min(round.reviewLimit, reviewSnapshot(room).reviewLimit) &&
        (!isCli || (room.allowCliRework && round.cliReworkGrant && round.cliReworkGrant === room.cliReworkGrant)),
      async send(entry, prompt) {
        entry.name = displayName(botOf(entry.id))
        stageGuards.set(entry, () => {
          guard()
          if (entry.revision !== flow.revision) throw Error('要求已变化，尚未执行的步骤已停止，请按最新补充继续。')
        })
        if (isCli && entry.stage === 'draft' && entry.attempt > 1) {
          entry.parentTaskId = flow.id
          entry.cliReworkGrant = round.cliReworkGrant
        }
        delivering.add(entry)
        monitor.begin(room, round, entry)
        try {
          // Previous drafts from a continuation can guide a rewrite, but
          // must not be mistaken for the submission under review.
          const independent = ['review', 'criteria', 'feedback'].includes(entry.stage)
          const original = independent && priorEvidence ? content.filter(b => b !== priorEvidence) : content
          const stageHeader = ['draft', 'potato'].includes(entry.stage) ? '本轮用户要求' : '供本步核对的用户原始要求（此阶段不代写成品）'
          const blocks = [{ type: 'text', text: stageHeader + '：\n' }, ...original, { type: 'text', text: '\n本步协作任务：\n' + prompt }]
          return await ask(room, entry, blocks, references, signal,
            independent ? '' : previous, null, null, null, null, round.roleSnapshot)
        } finally {
          stageGuards.delete(entry)
          monitor.finish(room, entry)
          delivering.delete(entry)
        }
      }
    })
  }

  async function dispatch(room, message, references, signal, onlyFailed, publish, selected) {
    const key = message.source?.rpcId || message.id
    if (!key) throw Error('宿主消息缺少标识')
    if (room.expiredInputKeys?.includes(key)) throw Error(expiredDelivery)
    let round = room.rounds.find(r => r.key === key)
    const admission = room.admissions?.find(a => a.key === key)
    if ((round && !sameProject(room, round)) || (admission && !sameProject(room, admission)) ||
        (onlyFailed && !round)) throw Error(oldDelivery)
    if (round && recovery.busy(room, { round }) && round.targets.some(target => target.error)) throw Error('成员正在补做，请稍后再试')
    const members = admission?.members || roster(room)
    let ticket, prior, priorEvidence
    const first = message.content.find(b => b.type === 'text')
    const marker = !room.direct && !round && first?.text.match(prefixPattern)?.[0]
    if (marker) {
      const tickets = modeTickets.get(room)
      ticket = tickets?.get(marker.trim())
      tickets?.delete(marker.trim())
      if (!ticket || ticket.epoch !== room.projectEpoch || ticket.binding !== modeBinding(room, ticket.mode)) {
        throw Error('本次协作标记已失效，请重新选择协作方式')
      }
      message = { ...message, content: message.content.map(b => b === first ? { ...b, text: b.text.slice(marker.length) } : b) }
      if (ticket.priorId) {
        prior = currentFlow(room, ticket.priorId)
        if (prior.workflow.revision !== ticket.revision || !canContinue(prior)) throw Error('原任务已变化，请刷新后重试')
      }
    }
    let text = message.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
    if (ticket && !text.trim() && message.content.length === 1) throw Error('请写下本次任务要求')
    if (round?.workflow && !round.targets[0].reply) throw Error('请先查看原协作进度')
    // Resolve the visible reference before persisting a new round or running a Bot.
    let paragraph
    if (round && round.targets.some(target => !target.reply)) paragraph = requestedParagraph(room, text, round.targets)
    if (!round) {
      const labels = references.flatMap(m => (m.source.references || []).map(r => r.label).filter(Boolean))
      const leadId = admission?.leadId || room.leadId
      const named = room.direct ? [leadId] : recipients(text, members, null, labels)
      const ids = named[0] ? named : [leadId]
      const mode = !named[0] && (ticket ? ticket.mode : admission ? admission.collaboration : room.collaboration)
      if (prior && mode) {
        const context = ['原始要求：', prior.text, ...prior.workflow.notes, '本次补充：'].join('\n')
        text = context + '\n' + text
        const lastDraft = prior.workflow.entries.findLast(e => e.stage === 'draft' && e.reply && e.digest)
        const evidence = lastDraft ? ['前一稿供参考', lastDraft.reply, '上轮意见', prior.workflow.reason].join('\n') : ''
        if (evidence) priorEvidence = { type: 'text', text: evidence }
        message.content = [{ type: 'text', text }, ...(priorEvidence ? [priorEvidence] : []),
          ...message.content.filter(b => b.type !== 'text')]
      }
      round = { key, projectEpoch: room.projectEpoch, text: text.slice(0, 20000),
        ...((references.length || text.length > 20000 || (prior ? message.content.some(b => b.type !== 'text') : message.content.length !== 1 || message.content[0].type !== 'text')) &&
          { needsOriginalInput: true, referenceCount: references.length }),
        // A template can move a role on a handoff. Retain the admitted roles
        // for queued messages, subsequent delegation and retries of this round.
        ...(room.template && { roleSnapshot: Object.fromEntries(members.map(bot => [bot.id, bot.role || ''])) }),
        ...(!room.direct && (admission
          ? { reviewMode: reviewModeOf(admission), reviewLimit: admission.reviewLimit || 1, cliReworkGrant: admission.cliReworkGrant }
          : reviewSnapshot(room))),
        coordinatorId: ids.length === 1 && ids[0] === leadId ? leadId : undefined, targets: ids.map(id => ({ id, name: members.find(m => m.id === id).name })) }
      paragraph = requestedParagraph(room, text, round.targets)
      if (mode && !paragraph) {
        const checked = checkMode(room, mode)
        const binding = modeBinding(room, checked)
        if (leadId !== room.leadId || (!ticket && admission?.modeBinding && binding !== admission.modeBinding)) throw Error('成员已变化，请核对协作分工')
        if (botOf(checked.executorId)?.kind === 'cli' && (references.length || message.content.some(b => b.type !== 'text'))) {
          throw Error('本机助手仅支持文字，请粘贴必要内容或改选模型 Bot 执行')
        }
        round.workflow = newWorkflow(checked, leadId, binding, prior?.workflow)
      }
      if (ticket && !ticket.mode && !named[0]) standardOverrides.add(round)
      room.rounds.push(round)
      delete room.previewSource
      room.updatedAt = Date.now()
      if (admission) room.admissions = room.admissions.filter(a => a !== admission)
      if (room.rounds.length > 500) {
        const expired = room.rounds.shift()
        if (!room.direct) (room.expiredInputKeys ??= []).push(expired.key)
      }
      save()
    }
    const earlier = currentRows(room, room.rounds.slice(0, room.rounds.indexOf(round)))
    const previous = contextTail(earlier)
    const targets = selected ? [selected] : onlyFailed ? retryTargets(room, round) : round.targets
    if (!targets.length) throw Error('这条消息没有可重试的成员')
    await Promise.all(targets.map(async target => {
      const speaker = () => botMarker(room, target.id, target.deliveryId) +
        '**' + target.name.replace(/[\\*`_<>{}\[\]]/g, '\\$&') + '**\n\n'
      if (target.reply) {
        publish(speaker() + target.reply)
        return
      }
      delivering.add(target)
      monitor.begin(room, round, target)
      invalidateViews()
      deliveryIds.delete(target)
      // Retry the same target, but never publish a previous attempt's output
      // with its new receipt. Keep the last three partials in the full drawer.
      if (target.error) {
        const attempt = target.deliveryAttempt || 1
        if (target.partial) {
          const entry = { attempt, error: target.error.slice(0, 300), partial: target.partial.slice(0, 20000) }
          target.partialHistory = [...(target.partialHistory || []), entry].slice(-3)
          delete target.partial
        }
        target.deliveryAttempt = attempt + 1
      }
      try {
        const member = room.members.find(m => m.id === target.id)
        if (!member) throw Error('Bot 已移出本群')
        const cursor = earlier.findIndex(r => r.key === member.lastSeen)
        const delta = cursor < 0 ? previous : contextTail(earlier, cursor, target.id)
        const reviewMode = round.reviewMode ?? (round.reviewLimit ? 'auto' : 'summary')
        const coordination = !paragraph && !room.direct && round.coordinatorId === target.id && room.members.length > 1
          ? { room, round, projectEpoch: room.projectEpoch, target, message, references, signal, previous: delta, recent: previous, publish,
              reviewMode, maxAttempts: round.reviewLimit || 1, cliReworkGrant: round.cliReworkGrant } : null
        const isCli = botOf(target.id)?.kind === 'cli'
        const result = round.workflow && await collaborate(room, round, message.content, references, signal, previous, text, priorEvidence)
        const output = result ? result.text || result.heading : await ask(room, target, message.content, references, signal, isCli ? previous : delta, coordination, null, paragraph, null, round.roleSnapshot)
        const finalText = coordination?.finalText
        if (result?.text && ['done', 'passed'].includes(round.workflow.state)) {
          target.deliveryId = randomUUID()
          target.tasks = []
          target.reply = result.text
        } else if (result) {
          target.reply = [result.heading, result.text].filter(Boolean).join('\n\n')
        } else if (finalText?.trim() && finalText.length <= 20000) {
          const progress = output.slice(0, -finalText.length).trimEnd()
          if (progress) publish(speaker() + progress.slice(0, 20000))
          target.deliveryId = randomUUID()
          target.reply = finalText
        } else target.reply = output.slice(0, 20000)
        markReply(room, round, target)
        member.lastSeen = key
        delete target.error
        delete target.partial
      } catch (e) {
        target.error = String(e.summary || e.message || e)
        if (e.partialOutput) target.partial = e.partialOutput.slice(0, 20000)
        if (e.settled) { delete target.requestId; delete target.contextId }
      } finally {
        delivering.delete(target)
        standardOverrides.delete(round)
        monitor.finish(room, target)
      }
      save()
      publish(speaker() + (target.reply || ['投递失败：' + target.error, target.partial].filter(Boolean).join('\n\n')))
    }))
  }

  function startRelay(key, room, message, references, signal, retry, selected) {
    const job = { replies: [], finished: false, changed: Promise.withResolvers() }
    const publish = text => {
      job.replies.push(text)
      job.changed.resolve()
      job.changed = Promise.withResolvers()
    }
    active.set(key, job)
    void dispatch(room, message, references, signal, retry, publish, selected)
      .catch(error => publish((room.direct ? '私聊：' : '群聊：') + error.message))
      .finally(() => {
        job.finished = true
        job.changed.resolve()
        active.delete(key)
      })
    return job
  }

  function* textChunks(index, text) {
    yield { type: 'block-start', index, blockType: 'text' }
    yield { type: 'text-delta', index, text }
    yield { type: 'block-end', index, block: { type: 'text', text } }
  }

  function stream(options, next) {
    const room = conversationOf(options.sessionId)
    if (!room || options.purpose !== undefined) return next()
    const epoch = room.projectEpoch
    return (async function* () {
      let messages = options.messages
      let message = messages.findLast(m => m.role === 'user' && m.source?.kind === 'user')
      try {
        if (!message) throw Error('找不到本轮用户消息')
        const actor = options.messages.findLast(m => ['user', 'retry'].includes(m.source?.kind))
        if ([message, actor].some(m => m?.source?.principal && m.source.principal.kind !== 'owner')) throw Error(room.direct ? '私聊仅对工作区所有者开放' : '群聊投递仅对工作区所有者开放')
        const inputText = message.content.length === 1 && message.content[0].text
        const requestId = message.source.rpcId || message.id
        const tickets = retryTickets.get(room)
        const selection = tickets?.get(requestId)
        if (selection) tickets.delete(requestId)
        const scoped = !room.direct && typeof inputText === 'string' &&
          (inputText.startsWith(singleRetryPrefix) || inputText.startsWith(batchRetryPrefix))
        if (selection || scoped) {
          if (!selection || inputText !== selection.text) throw Error(retryChanged)
          validateSelection(room, selection)
        }
        const retry = scoped || (!room.direct && typeof inputText === 'string' && inputText.startsWith('重试失败投递 '))
        if (retry) {
          const requested = selection ? selection.round.key : inputText.slice('重试失败投递 '.length)
          const failed = room.rounds.find(round => round.key === requested)
          if (failed && !sameProject(room, failed)) throw Error(oldDelivery)
          if (!failed?.targets.some(t => t.error)) throw Error('找不到待重试的投递')
          message = options.messages.find(m => m.source?.kind === 'user' && (m.source.rpcId || m.id) === requested)
          if (!message) {
            const source = await controller().resolveAgent(room.id)
            messages = source.agent?.session.snapshotEvents(0).filter(ev => ev.type === 'user/message').map(ev => ev.data) || []
            message = messages.find(m => m.source?.kind === 'user' && (m.source.rpcId || m.id) === requested)
          }
          if (!message || (message.source.principal && message.source.principal.kind !== 'owner')) throw Error('宿主无法读取原消息')
        }
        const messageKey = message.source.rpcId || message.id
        // resolveAgent may yield long enough for an owner to switch projects.
        if (epoch !== room.projectEpoch || (room.projectChangedAt && actor?.source.kind === 'retry' &&
            !room.rounds.some(round => round.key === messageKey && sameProject(room, round)))) throw Error(oldDelivery)
        if (selection) validateSelection(room, selection)
        const key = room.id + '/' + messageKey
        let work = active.get(key)
        if (!work) {
          const following = messages.slice(messages.indexOf(message) + 1)
          const end = following.findIndex(m => m.source?.kind === 'user')
          const references = (end < 0 ? following : following.slice(0, end)).filter(m => m.source?.kind === 'session-reference')
          work = startRelay(key, room, message, references, options.signal, retry, selection?.target)
        }
        let index = 0
        while (!work.finished || index < work.replies.length) {
          if (index < work.replies.length) {
            yield* textChunks(index, work.replies[index])
            index += 1
          } else {
            await work.changed.promise
          }
        }
      } catch (error) {
        yield* textChunks(0, (room.direct ? '私聊：' : '群聊：') + error.message)
      }
      yield { type: 'finish', reason: { kind: 'stop' } }
    })()
  }
  return { command, event, stream, suggest, avatar, delegate, reviewAssignment, readAssignment, canDelegate, canReviewAssignment, askGroupQuestion,
    inWorkflow: id => Boolean(pending.get(id)?.target?.stage),
    observeApproval: approvals.observe, reviewTool, canReview: id => Boolean(reviewingRoom(id)) }
}
