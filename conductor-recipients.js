import { mentionSpans } from './vendor/ds-bot/mentions.js'

export const displayName = bot => [bot.nickname, bot.modelName || bot.model].filter(Boolean).join('-')
export const selectedLabel = bot => displayName(bot) + '〔' + bot.id + '〕'
function mentionNames(text, bots) {
  const names = bots.flatMap(bot => [...new Set([selectedLabel(bot), displayName(bot), bot.nickname])].filter(Boolean).map(name => ({ name, id: bot.id })))
  for (const match of text.matchAll(/@([^@\n〔〕]{1,200}〔([a-z0-9-]{1,40})〕)/gi)) {
    if (!names.some(item => item.name === match[1])) names.push({ name: match[1], id: match[2] })
  }
  return names
}

export function recipients(text, bots, leadId, references = []) {
  const names = mentionNames(text, bots)
  const result = new Set()
  for (const span of mentionSpans(text, names, { references })) {
    if (span.all) bots.forEach(bot => result.add(bot.id))
    else {
      if (names.filter(item => item.name.toLowerCase() === span.bot.name.toLowerCase()).length > 1) throw Error('同名 Bot，请从 @ 菜单选择。')
      if (!bots.some(bot => bot.id === span.bot.id)) throw Error('点名的 Bot 已变更，请重新选择。')
      result.add(span.bot.id)
    }
  }
  if (!result.size && /^@[^\s]+〔[^〕]+〕/u.test(text.trim())) throw Error('点名的 Bot 已变更，请重新选择。')
  return result.size ? [...result] : [leadId]
}

export function draftRecipients(draft, bots, leadId, hit, snapshot) {
  if (hit) {
    // Even an exact nickname is still a search query until picked.
    const atoms = [...(snapshot?.references || []), ...(snapshot?.quotes || [])].sort((a, b) => a.offset - b.offset)
    const pending = triggerRange(hit, atoms, draft)
    draft = draft.slice(0, pending.start) + ' ' + draft.slice(pending.end)
  }
  // The host normalizes session chips from Markdown to @label before routing.
  // Mirror that step and exclude the same references from matching Bot names.
  const references = new Map()
  const text = draft.replace(/@\[((?:\\.|[^\\\]])*)\]\((dsh-session:[a-z0-9_-]+)\)/giu, (_mention, escaped, uri) => {
    const label = escaped.replace(/\\(.)/gu, '$1')
    if (!references.has(uri)) references.set(uri, label)
    return '@' + label
  })
  return recipients(text, bots, leadId, [...references.values()])
}

// DSH trigger spans count each inline chip as one character. Persisted
// references, quotes and route matching use expanded clipboard offsets.
function triggerRange(hit, atoms, text) {
  if (!hit) return
  let start = hit.span.start
  for (const atom of atoms) {
    if (atom.offset >= start) break
    start += atom.length - 1
  }
  const end = start + hit.span.end - hit.span.start
  if (hit.quoted || text.slice(start, end) !== '@' + hit.query) throw Error('草稿已变化，请重新选择。')
  return { start, end }
}

// Apply the whole selection to a single immutable editor snapshot. Never
// rewrite unrelated chips as plain text, or remove @ inside code or links.
export function editDraftRecipients(snapshot, bots, selected, hit) {
  const { text, references = [], quotes = [] } = snapshot
  const atoms = [...references, ...quotes].sort((a, b) => a.offset - b.offset)
  const pending = triggerRange(hit, atoms, text)
  const desired = new Set(selected)
  // An existing @all can be reused only if the roster still matches the selection.
  const byId = new Map(bots.map(bot => [bot.id, bot]))
  for (const id of desired) {
    if (!byId.has(id)) throw Error('点名的 Bot 已变更，请重新选择。')
  }
  const missing = new Set(desired)
  const edits = pending ? [pending] : []
  for (const span of mentionSpans(text, mentionNames(text, bots))) {
    if (pending && span.start === pending.start) continue
    if (span.all && desired.size === bots.length) missing.clear()
    else if (!span.all && desired.has(span.bot.id)) missing.delete(span.bot.id)
    else {
      const chip = references.find(ref => ref.offset === span.start && ref.source === 'conductor-members')
      edits.push({ start: span.start, end: chip ? chip.offset + chip.length : span.end })
    }
  }
  if (missing.size) {
    // Prefer the active @ query, then an unselected mention. Keep leading
    // commands intact when using the recipient button outside the @ menu.
    const at = edits.find(edit => edit.start === pending?.start) || edits[0]
    if (at) at.insert = true
    else {
      const start = text.trimStart().startsWith('/') ? text.length : 0
      edits.push({ start, end: start, insert: true })
    }
  }
  if (!edits.length) return snapshot
  let next = '', cursor = 0
  const refs = [], keptQuotes = []
  let atomIndex = 0
  const copyTo = end => {
    while (atomIndex < atoms.length && atoms[atomIndex].offset < end) {
      const atom = atoms[atomIndex++]
      if (atom.offset + atom.length > end) throw Error('请先在发送栏调整引用。')
      if (atom.offset < cursor) {
        if (atom.source !== 'conductor-members' || atom.offset + atom.length > cursor) throw Error('请先在发送栏调整引用。')
        continue
      }
      const target = atom.source ? refs : keptQuotes
      target.push({ ...atom, offset: next.length + atom.offset - cursor })
    }
    next += text.slice(cursor, end)
  }
  for (const { start, end, insert } of edits.sort((a, b) => a.start - b.start)) {
    copyTo(start)
    if (insert) {
      if (next && !/\s$/u.test(next)) next += ' '
      for (const id of missing) {
        const bot = byId.get(id)
        const ref = selectedLabel(bot)
        const clipboardText = '@' + ref + ' '
        refs.push({ source: 'conductor-members', ref, label: displayName(bot),
          clipboardText, offset: next.length, length: clipboardText.length })
        next += clipboardText
      }
    }
    cursor = end
    if (end > start && text[cursor] === ' ' && (!next || /\s$/u.test(next))) cursor++
  }
  copyTo(text.length)
  // A quote or ambiguous spelling may still route to an unchecked Bot.
  // Leave the original draft untouched if the actual recipients would differ.
  const routed = draftRecipients(next, bots, null).filter(Boolean)
  if (routed.length !== desired.size || routed.some(id => !desired.has(id))) throw Error('请先在发送栏调整引用。')
  return { ...snapshot, text: next, references: refs, quotes: keptQuotes }
}
