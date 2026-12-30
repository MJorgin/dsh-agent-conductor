// Read-only projections shared by the compact chat header and the details drawer.
// Never include the full work log, archived text or review bodies in the header.
import { workflowView } from './conductor-collaboration.js'
import { DEFAULT_MAX_ATTEMPTS, reviewModeOf } from './conductor-review-loop.js'
import { assignmentFlags, latestTasks } from './conductor-assignment.js'
export { latestTasks }

// Render only chat text, never the injected context, references, task prompt,
// error details or a failed CLI's partial output.
export function previewLine(value, limit = 110) {
  const line = String(value ?? '').slice(0, 1024)
    .replace(/\[conductor-bot:[^\]\n]+\]: #\s*/g, '')
    .replace(/@\[([^\]\n]+)\]\(dsh-session:[a-z0-9_-]+\)/gi, '@$1')
    .replace(/〔[a-z0-9-]{1,40}〕/gi, '')
    .replace(/^\s*#{1,6} +/gm, '').replace(/\*\*/g, '')
    .replace(/\s+/g, ' ').trim()
  return line ? Array.from(line).slice(0, limit).join('') : undefined
}

// The coordinator is frozen when the message enters the group. The current
// lead, a matching reply body or another round's work are not substitutes.
function coordinatorTarget(round) {
  if (round?.coordinatorId && round.targets.length === 1 && round.targets[0].id === round.coordinatorId) {
    return round.targets[0]
  }
}

export function settledTasks(target) {
  return target?.tasks?.length && target.tasks.every(task => ['done', 'failed', 'interrupted'].includes(task.status))
}

export function deliveryTarget(round) {
  const target = coordinatorTarget(round)
  // A later one-off retry changes the receipts only. Keep the original
  // manuscript, links and confirmation visible throughout the retry.
  if (target?.deliveryId && target.reply?.trim() && !target.error && (target.tasks?.length || ['passed', 'done'].includes(round?.workflow?.state)) &&
      target.tasks.every(task => task.manualRetry || ['done', 'failed', 'interrupted'].includes(task.status))) return target
}

export function pendingSuggestion(paragraph, note) {
  return note.revision === paragraph.revision && note.replacement && !note.kept && !note.accepted && !note.undone
}

// Keep the chat and navigation projections small even for long manuscripts.
// A deferred suggestion stays actionable, behind the other open suggestions.
export function reviewSummary(draft) {
  const pendingIds = []
  const changedIds = []
  let pendingCount = 0
  let commentCount = 0
  let first
  for (const paragraph of draft.paragraphs) {
    // Undo consumes the only reversible step. A previous accepted edit may
    // still be the current wording and must remain in the change directory.
    let changed = paragraph.undo && paragraph.undo.revision === paragraph.revision
    const before = pendingCount
    for (const note of paragraph.notes) {
      if (note.accepted && !note.undone && note.replacement === paragraph.text) changed = true
      if (!note.replacement) commentCount++
      if (!pendingSuggestion(paragraph, note)) continue
      pendingCount++
      if (!first || (first.deferred && !note.deferred)) {
        first = { paragraphId: paragraph.id, noteId: note.id, deferred: note.deferred }
      }
    }
    if (before !== pendingCount) pendingIds.push(paragraph.id)
    if (changed) changedIds.push(paragraph.id)
  }
  return { pendingCount, pendingParagraphCount: pendingIds.length, pendingId: first?.paragraphId, noteId: first?.noteId,
    pendingIds, commentCount, changedIds, changedId: draft.changedId }
}

export function reviewAttention(reviews) {
  for (let index = reviews.length - 1; index >= 0; index--) {
    const draft = reviews[index]
    const { pendingCount, pendingParagraphCount, pendingId, noteId } = reviewSummary(draft)
    if (pendingCount) return { attention: 'review', attentionId: draft.id, reviewId: draft.id,
      roundKey: draft.roundKey, deliveryId: draft.deliveryId, paragraphId: pendingId, noteId, pendingCount, pendingParagraphCount }
  }
}

function linkedReviews(reviews) {
  return reviews.filter(draft => draft.roundKey).map(draft => ({
    id: draft.id, roundKey: draft.roundKey, deliveryId: draft.deliveryId, title: draft.title,
    version: draft.version || 1, confirmedVersion: draft.confirmedVersion, ...reviewSummary(draft),
  }))
}

// These are the only failure details that can leave the full delivery drawer.
export function deliveryFlags(target) {
  return { approvalTimedOut: /^等待审批超时/.test(target.error),
    timedOut: /超时|没有新进展|timed?\s*out/i.test(target.error), hasPartial: Boolean(target.partial) }
}

function deliveryStatus(target, delivering) {
  return delivering.has(target) ? 'running' : target.error ? 'failed' : target.reply ? 'done' : 'interrupted'
}

// Keep live evidence off persisted room objects. A target (or one specific
// assignment attempt) is the key, never a Bot shared by several rooms. Each
// retry starts a new measurement, even when it reuses the same target object.
export function createRoomMonitor({ delivering, waitingFor, latestRetry, deliveryId, taskReviewStatus }) {
  const samples = new WeakMap()
  const running = new WeakMap()
  const revisions = new WeakMap()
  const revision = room => revisions.get(room) || 0

  function begin(room, round, entry) {
    if (room.direct) return
    if (!running.has(room)) running.set(room, new Map())
    running.get(room).set(entry, round)
    samples.set(entry, { startedAt: entry.startedAt ?? Date.now(), phase: 'starting' })
  }

  function finish(room, entry) {
    if (!running.get(room)?.delete(entry)) return
    const sample = samples.get(entry)
    sample.endedAt = entry.endedAt ?? Math.max(sample.startedAt, Date.now())
    delete sample.phase
  }

  function observe(room, entry) {
    const sample = samples.get(entry)
    if (!sample) return
    return ({ at = Date.now(), bytes, phase = 'working' }) => {
      if (sample.endedAt != null || sample !== samples.get(entry) || running.get(room)?.get(entry)?.projectEpoch !== room.projectEpoch) return
      const more = Number.isSafeInteger(bytes) && bytes > (sample.outputBytes || 0)
      if (!more && phase === sample.phase) return
      sample.phase = phase
      if (more) {
        sample.outputBytes = bytes
        sample.lastOutputAt = Math.max(sample.lastOutputAt ?? sample.startedAt, Math.min(Date.now(), Number.isFinite(at) ? at : Date.now()))
      }
      // Bytes and phases affect only this room's detail/header. Never wake
      // every navigation, approval, review and background room poll per chunk.
      revisions.set(room, revision(room) + 1)
    }
  }

  function read(room, latest, detail = false) {
    const extras = detail ? new Map() : undefined
    const rows = detail ? [] : undefined
    const counts = { running: 0, waiting: 0, failed: 0, total: 0, done: 0 }
    const retry = detail && latestRetry(room)
    function append(entry, round) {
      const task = Boolean(entry.memberId)
      const memberId = entry.memberId || entry.id
      const status = task ? entry.status : deliveryStatus(entry, delivering)
      const live = status === 'running' || status === 'queued'
      const attention = live && waitingFor(room, memberId, entry)
      const reviewStatus = task && taskReviewStatus(entry)
      const review = status === 'done' && !entry.acceptedByUser &&
        ['escalated', 'suggested', 'cli_confirmation', 'unreviewed'].includes(reviewStatus)
      // A former member's failed mention is history. Availability of a
      // retry button is not a substitute for membership: a sibling's retry
      // temporarily locks all buttons while other failures remain pending.
      const historical = !task && (status === 'failed' || status === 'interrupted') &&
        !room.members.some(member => member.id === memberId)
      if (!entry.skipped && !historical) {
        counts.total++
        if (attention || review) counts.waiting++
        else if (live) counts.running++
        else if (status === 'done') counts.done++
        else counts.failed++
      }
      if (!detail) return
      const extra = { ...samples.get(entry), ...attention, ...(historical && { historical: true }) }
      if (task) {
        if (entry.startedAt != null) extra.startedAt = entry.startedAt
        if (entry.endedAt != null) extra.endedAt = entry.endedAt
      } else if (live && entry.tasks?.length) {
        extra.phase = !settledTasks(entry) ? 'delegating' : extra.phase === 'tool' ? 'tool' : 'summarizing'
      } else if (status === 'failed') {
        Object.assign(extra, deliveryFlags(entry))
        if (retry?.failed.includes(entry)) extra.attentionId = deliveryId(entry)
      } else if (status === 'interrupted') {
        // No request receipt: there is no evidence that replay is safe.
        extra.needsCheck = true
      }
      extras.set(entry, extra)
      rows.push({ memberId, roundKey: round.key, status, ...extra,
        ...(task && { taskId: entry.id, attempt: entry.attempt || 1, reviewStatus,
          acceptedByUser: entry.acceptedByUser, ...assignmentFlags(entry) }) })
    }
    if (latest) {
      if (latest.workflow?.entries.length) {
        const members = new Map(latest.workflow.entries.map(e => [e.id, e]))
        for (const entry of members.values()) append(entry, latest)
      } else for (const target of latest.targets) append(target, latest)
      for (const task of latestTasks(coordinatorTarget(latest))) append(task, latest)
    }
    // A new message can arrive before an older worker finishes. Include only
    // that live worker, never the older round's completed siblings or bodies.
    for (const [entry, round] of running.get(room) || []) {
      if (round !== latest && round.projectEpoch === room.projectEpoch) append(entry, round)
    }
    const monitor = latest || counts.total ? { ...counts, ...(detail && { rows }) } : undefined
    return { monitor, extra: detail ? entry => extras.get(entry) : undefined }
  }
  return { begin, finish, observe, read, revision }
}

export function workDetails(tasks, taskReviewStatus, actions, extra) {
  return tasks.map(task => {
    const { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt, maxAttempts, status,
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt } = task
    return { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt: attempt || 1, maxAttempts: maxAttempts || DEFAULT_MAX_ATTEMPTS,
      autoReview: task.autoReview === true, reviewMode: reviewModeOf(task), status, reviewStatus: taskReviewStatus(task),
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt,
      ...assignmentFlags(task), ...actions?.(task), ...extra?.(task) }
  })
}

export function roomFeed(rounds, reviews, delivering, taskReviewStatus, actions, extra) {
  function roundTasks(target) {
    return latestTasks(target).map(task => ({
      id: task.id, memberId: task.memberId, name: task.name, goal: previewLine(task.goal, 100),
      status: task.status, attempt: task.attempt || 1, reviewMode: reviewModeOf(task),
      reviewStatus: taskReviewStatus(task), acceptedByUser: task.acceptedByUser,
      ...assignmentFlags(task), ...actions?.(task), ...extra?.(task),
      summary: task.status === 'done' && !task.error ? previewLine(task.reply, 100) : undefined,
    }))
  }

  function roundProgress(round) {
    if (!round) return
    const targets = round.targets.map(target => {
      const status = deliveryStatus(target, delivering)
      return { id: target.id, name: target.name, status, ...extra?.(target),
        summary: status === 'done' ? previewLine(target.reply, 100) : undefined }
    })
    return { key: round.key, coordinatorId: round.coordinatorId, targets,
      tasks: roundTasks(coordinatorTarget(round)), deliveryId: deliveryTarget(round)?.deliveryId }
  }

  function recentDeliveries() {
    const rows = []
    for (let i = rounds.length - 1; i >= 0 && rows.length < 8; i--) {
      const round = rounds[i]
      const target = deliveryTarget(round)
      if (target) rows.push({ key: round.key, coordinatorId: round.coordinatorId,
        deliveryId: target.deliveryId, ...(round.workflow && { workflow: workflowView(round.workflow) }), ...(target.confirmed && { confirmed: true }), tasks: round === rounds.at(-1) ? latestRound.tasks : roundTasks(target) })
    }
    return rows
  }

  const latestRound = roundProgress(rounds.at(-1))
  return { latestRound, recentDeliveries: recentDeliveries(), linkedReviews: linkedReviews(reviews) }
}
