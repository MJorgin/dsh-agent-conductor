/**
 * Session-event bridge for the 指挥官 group chat.
 *
 * The group ledger (conductor-groups.js) only knows what the panel sends. For
 * a real conversation, the bots' and the lead's own turns must land in the
 * group too: the host subscribes to `session/event` (the same seam
 * dsh-workgroup observes) and this module folds one event into
 *   - a member status change (`turn/start` → running, `turn/end` → idle), and
 *   - one group message for a finished assistant message.
 *
 * Pure and injectable so it can be tested without a harness.
 */

/** Join the text blocks of one assistant message; ignore reasoning/tool blocks. */
export function extractAssistantText(content) {
  if (!Array.isArray(content)) return ''
  let text = ''
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') text += block.text
  }
  return text
}

/**
 * @param {object} options
 * @param {object} options.groups  createGroupStore() instance
 * @param {(error: unknown) => void} [options.onError]
 */
export function createGroupBridge({ groups, onError } = {}) {
  /** Last folded seq per session, so a replayed event cannot duplicate a message. */
  const lastSeq = new Map()

  function guard(error) {
    if (typeof onError === 'function') {
      try { onError(error) } catch { /* diagnostics must not break the loop */ }
    }
  }

  /**
   * Fold one session event into the group ledger.
   * @param {string} sessionId
   * @param {{type?: string, seq?: number, data?: object}} event
   * @returns {null | {action: string, groupId: string, memberId: string|null}}
   */
  function handle(sessionId, event) {
    try {
      if (!groups || typeof sessionId !== 'string' || sessionId === '') return null
      if (!event || typeof event !== 'object') return null
      const target = groups.groupOf(sessionId)
      if (!target) return null

      const seq = Number(event.seq)
      if (Number.isFinite(seq)) {
        const previous = lastSeq.get(sessionId)
        if (previous !== undefined && seq <= previous) return null
        lastSeq.set(sessionId, seq)
      }

      if (event.type === 'turn/start') {
        if (target.memberId) groups.setMemberStatus(target.groupId, target.memberId, 'running')
        return { action: 'running', groupId: target.groupId, memberId: target.memberId }
      }
      if (event.type === 'turn/end') {
        if (target.memberId) groups.setMemberStatus(target.groupId, target.memberId, 'idle')
        return { action: 'idle', groupId: target.groupId, memberId: target.memberId }
      }
      if (event.type !== 'assistant/message') return null

      const text = extractAssistantText(event?.data?.message?.content)
      if (text.trim() === '') return null
      const author = target.lead ? 'lead' : `member:${target.memberId}`
      groups.appendMessage(target.groupId, {
        author,
        kind: target.lead ? 'text' : 'result',
        text,
      })
      return { action: 'message', groupId: target.groupId, memberId: target.memberId }
    } catch (error) {
      guard(error)
      return null
    }
  }

  /** Forget the replay fence for one session (tests / session disposal). */
  function forget(sessionId) {
    lastSeq.delete(sessionId)
  }

  return { handle, forget }
}
