// Read-only projections shared by the compact chat header and the details drawer.
// Never include the full work log, archived text or review bodies in the header.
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
  if (target?.deliveryId && target.reply?.trim() && !target.error && target.tasks?.length &&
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

export function workDetails(tasks, taskReviewStatus, actions) {
  return tasks.map(task => {
    const { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt, maxAttempts, status,
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt } = task
    return { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt: attempt || 1, maxAttempts: maxAttempts || DEFAULT_MAX_ATTEMPTS,
      autoReview: task.autoReview === true, reviewMode: reviewModeOf(task), status, reviewStatus: taskReviewStatus(task),
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt,
      ...assignmentFlags(task), ...actions?.(task) }
  })
}

export function roomFeed(rounds, reviews, delivering, taskReviewStatus, actions) {
  function roundTasks(target) {
    return latestTasks(target).map(task => ({
      id: task.id, memberId: task.memberId, name: task.name, goal: previewLine(task.goal, 100),
      status: task.status, attempt: task.attempt || 1, reviewMode: reviewModeOf(task),
      reviewStatus: taskReviewStatus(task), acceptedByUser: task.acceptedByUser,
      ...assignmentFlags(task), ...actions?.(task),
      summary: task.status === 'done' && !task.error ? previewLine(task.reply, 100) : undefined,
    }))
  }

  function roundProgress(round) {
    if (!round) return
    const targets = round.targets.map(target => {
      const status = delivering.has(target) ? 'running' : target.error ? 'failed' : target.reply ? 'done' : 'interrupted'
      return { id: target.id, name: target.name, status,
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
        deliveryId: target.deliveryId, ...(target.confirmed && { confirmed: true }), tasks: round === rounds.at(-1) ? latestRound.tasks : roundTasks(target) })
    }
    return rows
  }

  const latestRound = roundProgress(rounds.at(-1))
  return { latestRound, recentDeliveries: recentDeliveries(), linkedReviews: linkedReviews(reviews) }
}
