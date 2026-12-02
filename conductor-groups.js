/**
 * Host-side group registry for the 指挥官 group chat (群聊版).
 *
 * A group is a lead Session plus a roster: members are the external CLIs the
 * lead can dispatch to. Messages and task cards live on the group so the panel
 * can render one durable conversation per group, independent of the run
 * registry (conductor-store.js), which keeps the process-level view.
 *
 * This module is intentionally free of harness imports so it can be unit
 * tested with plain Node. It never touches the filesystem: the host half owns
 * persistence through `onChange`.
 */

export const MAX_GROUPS = 20
export const MAX_MEMBERS = 8
export const MAX_MESSAGES = 500
export const MAX_TASKS = 100

const MAX_TITLE = 60
const MAX_NAME = 40
const MAX_ROLE = 60
const MAX_BRIEF = 500
const MAX_TEXT = 20_000
const MAX_PREVIEW = 180

const MEMBER_KINDS = new Set(['native', 'cli'])
const MEMBER_STATUSES = new Set(['idle', 'running', 'waiting', 'offline'])
const TASK_STATUSES = new Set(['queued', 'running', 'review', 'done', 'failed'])
const MESSAGE_KINDS = new Set(['text', 'dispatch', 'result', 'system'])

/** Task transitions the panel may request. Anything else is refused. */
const TASK_TRANSITIONS = {
  queued: new Set(['running', 'failed']),
  running: new Set(['review', 'failed']),
  review: new Set(['running', 'done', 'failed']),
  done: new Set(),
  failed: new Set(['queued']),
}

function clampText(value, max) {
  if (typeof value !== 'string') return ''
  return value.length <= max ? value : value.slice(0, max)
}

function preview(text, max = MAX_PREVIEW) {
  if (typeof text !== 'string') return ''
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat === '') return ''
  return flat.length <= max ? flat : `${flat.slice(0, Math.max(0, max - 1))}…`
}

function mint(prefix, n) {
  return `${prefix}-${String(n).padStart(3, '0')}`
}

function normalizeAuthor(value) {
  if (value === 'user' || value === 'lead' || value === 'system') return value
  if (typeof value === 'string' && /^member:[A-Za-z0-9_-]{1,40}$/.test(value)) return value
  return null
}

function normalizeMember(value) {
  if (!value || typeof value !== 'object') return null
  const name = clampText(value.name, MAX_NAME).trim()
  if (name === '') return null
  return {
    id: typeof value.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value.id) ? value.id : '',
    name,
    kind: MEMBER_KINDS.has(value.kind) ? value.kind : 'cli',
    role: clampText(value.role, MAX_ROLE).trim(),
    brief: clampText(value.brief, MAX_BRIEF).trim(),
    ...(value.avatarChosen === true ? { avatarChosen: true } : {}),
    avatarIndex: Number.isSafeInteger(value.avatarIndex) && value.avatarIndex >= 0
      ? Math.min(value.avatarIndex, 15) : 0,
    status: MEMBER_STATUSES.has(value.status) ? value.status : 'idle',
    sessionId: typeof value.sessionId === 'string' ? value.sessionId.slice(0, 120) : '',
    model: typeof value.model === 'string' ? value.model.slice(0, 120) : '',
  }
}

/**
 * @param {object} [options]
 * @param {() => number} [options.now]  injectable clock (tests)
 * @param {object} [options.state]      previously exported state
 * @param {(state: object) => void} [options.onChange]  persist hook
 */
export function createGroupStore(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const groups = new Map()
  let groupSeq = 0
  let messageSeq = 0
  let taskSeq = 0

  function changed() {
    if (typeof options.onChange === 'function') options.onChange(exportState())
  }

  function touch(group) {
    group.updatedAt = Math.max(group.createdAt, now())
  }

  function createGroup(init = {}) {
    if (groups.size >= MAX_GROUPS) {
      throw new Error(`最多 ${MAX_GROUPS} 个群，先删掉不用的。`)
    }
    const title = clampText(init.title, MAX_TITLE).trim() || '未命名班组'
    const roster = Array.isArray(init.members) ? init.members : []
    if (roster.length > MAX_MEMBERS) {
      throw new Error(`一个群最多 ${MAX_MEMBERS} 位成员。`)
    }
    const seen = new Set()
    const members = []
    for (const candidate of roster) {
      const member = normalizeMember(candidate)
      if (!member) continue
      if (seen.has(member.name)) continue
      seen.add(member.name)
      member.id = member.id || mint('m', members.length + 1)
      members.push(member)
    }
    const group = {
      id: mint('g', ++groupSeq),
      title,
      leadSessionId: clampText(init.leadSessionId, 120).trim(),
      createdAt: now(),
      updatedAt: now(),
      members,
      messages: [],
      tasks: [],
    }
    groups.set(group.id, group)
    changed()
    return toGroupView(group)
  }

  function find(groupId) {
    return typeof groupId === 'string' ? groups.get(groupId) ?? null : null
  }

  function requireGroup(groupId) {
    const group = find(groupId)
    if (!group) throw new Error('这个群不存在，可能已被删除。')
    return group
  }

  function updateGroup(groupId, patch = {}) {
    const group = requireGroup(groupId)
    if (patch.title !== undefined) {
      const title = clampText(patch.title, MAX_TITLE).trim()
      if (title !== '') group.title = title
    }
    if (patch.leadSessionId !== undefined) {
      group.leadSessionId = clampText(patch.leadSessionId, 120).trim()
    }
    touch(group)
    changed()
    return toGroupView(group)
  }

  function removeGroup(groupId) {
    const group = find(groupId)
    if (!group) return { ok: false, message: '这个群不存在，可能已被删除。' }
    groups.delete(groupId)
    changed()
    return { ok: true, message: `已解散「${group.title}」。` }
  }

  function addMember(groupId, candidate) {
    const group = requireGroup(groupId)
    if (group.members.length >= MAX_MEMBERS) {
      throw new Error(`一个群最多 ${MAX_MEMBERS} 位成员。`)
    }
    const member = normalizeMember(candidate)
    if (!member) throw new Error('成员需要有一个名字。')
    if (group.members.some((m) => m.name === member.name)) {
      throw new Error(`「${member.name}」已经在群里了。`)
    }
    member.id = member.id || mint('m', group.members.length + 1)
    group.members.push(member)
    touch(group)
    changed()
    return toGroupView(group)
  }

  function updateMember(groupId, memberId, patch = {}) {
    const group = requireGroup(groupId)
    const member = group.members.find((m) => m.id === memberId)
    if (!member) throw new Error('这位成员不在群里。')
    if (patch.name !== undefined) {
      const name = clampText(patch.name, MAX_NAME).trim()
      if (name !== '' && !group.members.some((m) => m.id !== memberId && m.name === name)) {
        member.name = name
      }
    }
    if (patch.kind !== undefined && MEMBER_KINDS.has(patch.kind)) member.kind = patch.kind
    if (patch.role !== undefined) member.role = clampText(patch.role, MAX_ROLE).trim()
    if (patch.brief !== undefined) member.brief = clampText(patch.brief, MAX_BRIEF).trim()
    if (patch.avatarIndex !== undefined && Number.isSafeInteger(patch.avatarIndex) && patch.avatarIndex >= 0) {
      member.avatarIndex = Math.min(patch.avatarIndex, 15)
      member.avatarChosen = true
    }
    if (patch.status !== undefined && MEMBER_STATUSES.has(patch.status)) member.status = patch.status
    if (patch.sessionId !== undefined) member.sessionId = clampText(patch.sessionId, 120)
    if (patch.model !== undefined) member.model = clampText(patch.model, 120)
    touch(group)
    changed()
    return toGroupView(group)
  }

  function removeMember(groupId, memberId) {
    const group = requireGroup(groupId)
    const before = group.members.length
    group.members = group.members.filter((m) => m.id !== memberId)
    if (group.members.length === before) throw new Error('这位成员不在群里。')
    touch(group)
    changed()
    return toGroupView(group)
  }

  function setMemberStatus(groupId, memberId, status) {
    if (!MEMBER_STATUSES.has(status)) return null
    const group = find(groupId)
    const member = group?.members.find((m) => m.id === memberId)
    if (!member) return null
    member.status = status
    return member
  }

  function appendMessage(groupId, input = {}) {
    const group = requireGroup(groupId)
    const author = normalizeAuthor(input.author)
    if (!author) throw new Error('消息作者无效。')
    const text = clampText(input.text, MAX_TEXT)
    if (text.trim() === '' && input.kind !== 'system') throw new Error('消息不能为空。')
    const kind = MESSAGE_KINDS.has(input.kind) ? input.kind : 'text'
    const message = {
      id: mint('msg', ++messageSeq),
      author,
      kind,
      text,
      at: now(),
    }
    if (typeof input.runId === 'string' && input.runId !== '') message.runId = input.runId
    if (typeof input.taskId === 'string' && input.taskId !== '') message.taskId = input.taskId
    group.messages.push(message)
    if (group.messages.length > MAX_MESSAGES) {
      group.messages.splice(0, group.messages.length - MAX_MESSAGES)
    }
    touch(group)
    changed()
    return { ...message }
  }

  function createTask(groupId, input = {}) {
    const group = requireGroup(groupId)
    if (group.tasks.length >= MAX_TASKS) {
      group.tasks.splice(0, group.tasks.length - MAX_TASKS + 1)
    }
    const title = clampText(input.title, MAX_TITLE).trim() || '未命名任务'
    const task = {
      id: mint('t', ++taskSeq),
      title,
      assignee: typeof input.assignee === 'string' ? input.assignee.slice(0, 40) : '',
      status: TASK_STATUSES.has(input.status) ? input.status : 'queued',
      createdAt: now(),
      updatedAt: now(),
      runId: typeof input.runId === 'string' ? input.runId : '',
      worktree: typeof input.worktree === 'string' ? input.worktree.slice(0, 500) : '',
      diffStat: typeof input.diffStat === 'string' ? input.diffStat.slice(0, 200) : '',
      receipt: null,
    }
    group.tasks.push(task)
    touch(group)
    changed()
    return { ...task }
  }

  function updateTask(groupId, taskId, patch = {}) {
    const group = requireGroup(groupId)
    const task = group.tasks.find((t) => t.id === taskId)
    if (!task) throw new Error('这张任务卡不存在。')
    if (patch.status !== undefined && patch.status !== task.status) {
      if (!TASK_STATUSES.has(patch.status)) throw new Error('未知的任务状态。')
      if (!TASK_TRANSITIONS[task.status]?.has(patch.status)) {
        throw new Error(`任务不能从 ${task.status} 直接变成 ${patch.status}。`)
      }
      task.status = patch.status
    }
    if (patch.assignee !== undefined) task.assignee = clampText(patch.assignee, 40)
    if (patch.runId !== undefined) task.runId = clampText(patch.runId, 80)
    if (patch.worktree !== undefined) task.worktree = clampText(patch.worktree, 500)
    if (patch.diffStat !== undefined) task.diffStat = clampText(patch.diffStat, 200)
    if (patch.receipt !== undefined) task.receipt = normalizeReceipt(patch.receipt)
    task.updatedAt = now()
    touch(group)
    changed()
    return { ...task }
  }

  function normalizeReceipt(value) {
    if (!value || typeof value !== 'object') return null
    return {
      summary: clampText(value.summary, 2_000).trim(),
      evidence: clampText(value.evidence, 2_000).trim(),
      risk: clampText(value.risk, 1_000).trim(),
    }
  }

  function toGroupView(group) {
    return {
      id: group.id,
      title: group.title,
      leadSessionId: group.leadSessionId,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
      members: group.members.map((m) => ({ ...m })),
      messages: group.messages.map((m) => ({ ...m })),
      tasks: group.tasks.map((t) => ({ ...t })),
    }
  }

  function summary(group) {
    const last = group.messages[group.messages.length - 1] ?? null
    return {
      id: group.id,
      title: group.title,
      leadSessionId: group.leadSessionId,
      memberCount: group.members.length,
      running: group.members.filter((m) => m.status === 'running').length,
      waiting: group.members.filter((m) => m.status === 'waiting').length,
      taskCount: group.tasks.filter((t) => t.status !== 'done' && t.status !== 'failed').length,
      lastMessage: last ? { author: last.author, preview: preview(last.text), at: last.at } : null,
      updatedAt: group.updatedAt,
    }
  }

  /** Read one group; `since` returns messages with a larger sequence number. */
  function getGroup(groupId, query = {}) {
    const group = find(groupId)
    if (!group) return { ok: false, message: '这个群不存在，可能已被删除。' }
    const view = toGroupView(group)
    const since = Number(query.since)
    if (Number.isFinite(since) && since >= 0) {
      view.messages = view.messages.filter((m) => Number(m.id.slice(4)) > since)
    }
    return { ok: true, now: now(), group: view }
  }

  /**
   * Resolve a session id to the group that owns it: the lead session, or one
   * member's bot session. Used by the session-event bridge to turn a turn into
   * a group message.
   */
  function groupOf(sessionId) {
    if (typeof sessionId !== 'string' || sessionId === '') return null
    for (const group of groups.values()) {
      if (group.leadSessionId === sessionId) {
        return { groupId: group.id, memberId: null, lead: true }
      }
      const member = group.members.find((item) => item.sessionId === sessionId)
      if (member) return { groupId: group.id, memberId: member.id, lead: false }
    }
    return null
  }

  function listGroups() {
    return [...groups.values()].map(summary).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  function snapshot() {
    return {
      ok: true,
      now: now(),
      limits: { groups: MAX_GROUPS, members: MAX_MEMBERS, messages: MAX_MESSAGES, tasks: MAX_TASKS },
      groups: listGroups(),
    }
  }

  function exportState() {
    return {
      version: 1,
      groups: [...groups.values()].map((group) => ({
        id: group.id,
        title: group.title,
        leadSessionId: group.leadSessionId,
        createdAt: group.createdAt,
        updatedAt: group.updatedAt,
        members: group.members,
        messages: group.messages,
        tasks: group.tasks,
      })),
    }
  }

  function restore(state) {
    if (!state || typeof state !== 'object' || !Array.isArray(state.groups)) return 0
    let restored = 0
    for (const raw of state.groups.slice(0, MAX_GROUPS)) {
      if (!raw || typeof raw !== 'object') continue
      if (typeof raw.id !== 'string' || !/^g-\d{1,6}$/.test(raw.id)) continue
      if (groups.has(raw.id)) continue
      const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now()
      const group = {
        id: raw.id,
        title: clampText(raw.title, MAX_TITLE).trim() || '未命名班组',
        leadSessionId: clampText(raw.leadSessionId, 120).trim(),
        createdAt,
        updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt,
        members: [],
        messages: [],
        tasks: [],
      }
      for (const candidate of Array.isArray(raw.members) ? raw.members.slice(0, MAX_MEMBERS) : []) {
        const member = normalizeMember(candidate)
        if (!member) continue
        member.id = member.id || mint('m', group.members.length + 1)
        group.members.push(member)
      }
      for (const candidate of Array.isArray(raw.messages) ? raw.messages.slice(-MAX_MESSAGES) : []) {
        if (!candidate || typeof candidate !== 'object') continue
        const author = normalizeAuthor(candidate.author)
        if (!author) continue
        if (typeof candidate.id !== 'string' || !/^msg-\d{1,9}$/.test(candidate.id)) continue
        group.messages.push({
          id: candidate.id,
          author,
          kind: MESSAGE_KINDS.has(candidate.kind) ? candidate.kind : 'text',
          text: clampText(candidate.text, MAX_TEXT),
          at: Number.isFinite(candidate.at) ? candidate.at : createdAt,
          ...(typeof candidate.runId === 'string' ? { runId: candidate.runId } : {}),
          ...(typeof candidate.taskId === 'string' ? { taskId: candidate.taskId } : {}),
        })
      }
      for (const candidate of Array.isArray(raw.tasks) ? raw.tasks.slice(-MAX_TASKS) : []) {
        if (!candidate || typeof candidate !== 'object') continue
        if (typeof candidate.id !== 'string' || !/^t-\d{1,9}$/.test(candidate.id)) continue
        if (!TASK_STATUSES.has(candidate.status)) continue
        group.tasks.push({
          id: candidate.id,
          title: clampText(candidate.title, MAX_TITLE).trim() || '未命名任务',
          assignee: clampText(candidate.assignee, 40),
          status: candidate.status,
          createdAt: Number.isFinite(candidate.createdAt) ? candidate.createdAt : createdAt,
          updatedAt: Number.isFinite(candidate.updatedAt) ? candidate.updatedAt : createdAt,
          runId: clampText(candidate.runId, 80),
          worktree: clampText(candidate.worktree, 500),
          diffStat: clampText(candidate.diffStat, 200),
          receipt: normalizeReceipt(candidate.receipt),
        })
      }
      groups.set(group.id, group)
      groupSeq = Math.max(groupSeq, Number(group.id.slice(2)))
      for (const message of group.messages) messageSeq = Math.max(messageSeq, Number(message.id.slice(4)))
      for (const task of group.tasks) taskSeq = Math.max(taskSeq, Number(task.id.slice(2)))
      restored += 1
    }
    return restored
  }

  if (options.state) restore(options.state)

  return {
    createGroup,
    updateGroup,
    removeGroup,
    addMember,
    updateMember,
    removeMember,
    setMemberStatus,
    appendMessage,
    createTask,
    updateTask,
    getGroup,
    groupOf,
    listGroups,
    snapshot,
    exportState,
    restore,
  }
}
