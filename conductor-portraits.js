// These keys name real artwork in assets/models, independent of gateway branding.
const FAMILIES = [
  ['deepseek', /\bdeep[ _-]?seek(?=[\d\W_]|$)/i],
  ['gpt', /\b(?:gpt|chatgpt|codex|o[134])(?=[\d\W_]|$)/i],
  ['claude', /\bclaude(?=[\d\W_]|$)/i],
  ['gemini', /\bgemini(?=[\d\W_]|$)/i],
  ['grok', /\bgrok(?=[\d\W_]|$)/i],
  ['kimi', /\b(?:kimi|moonshot)(?=[\d\W_]|$)|月之暗面/i],
  ['glm', /\b(?:chatglm|glm)(?=[\d\W_]|$)|智谱/i],
  ['qwen', /\b(?:qwen|qwq|qvq)(?=[\d\W_]|$)|千问|通义/i],
  ['hunyuan', /\bhunyuan(?=[\d\W_]|$)|混元/i],
  ['llama', /\bllama(?=[\d\W_]|$)/i],
  ['mimo', /\bmimo(?=[\d\W_]|$)|小米/i],
  ['stepfun', /\b(?:stepfun(?=[\W_]|$)|step[ _-]*\d)|阶跃星辰/i],
  ['doubao', /\b(?:doubao|seed[ _-]*\d)|豆包/i],
  ['minimax', /\bmini[ _-]?max(?=[\d\W_]|$)|稀宇/i],
  ['ark', /\bark[ _-]?code(?=[\d\W_]|$)/i],
]

export const MODEL_PORTRAITS = [...FAMILIES.map(([id]) => id), 'generic']

export function modelPortrait(model, name) {
  // A namespace can refer to an intermediary or a different family (e.g. google/gemma).
  // Match the explicit model identity first, then its display name.
  for (const candidate of [model?.split('/').at(-1), name]) {
    const match = candidate && FAMILIES.find(([, pattern]) => pattern.test(candidate))
    if (match) return match[0]
  }
  return null
}
