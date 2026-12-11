import { mentionSpans } from './vendor/ds-bot/mentions.js'

export const displayName = bot => [bot.nickname, bot.modelName || bot.model].filter(Boolean).join('-')
export const selectedLabel = bot => displayName(bot) + '〔' + bot.id + '〕'
export function recipients(text, bots, leadId, references = []) {
  const names = bots.flatMap(bot => [...new Set([selectedLabel(bot), displayName(bot), bot.nickname])].filter(Boolean).map(name => ({ name, id: bot.id })))
  for (const match of text.matchAll(/@([^@\n〔〕]{1,200}〔([a-z0-9-]{1,40})〕)/gi)) {
    if (!names.some(item => item.name === match[1])) names.push({ name: match[1], id: match[2] })
  }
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

export function draftRecipients(draft, bots, leadId) {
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

