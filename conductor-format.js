// Only explicit constraints on the whole reply can block delivery. Leave
// quoted material, examples and individual sections to the reviewer.
const localScope = /(?:开篇|首先|先|再|最后)(?:用|写|加|附)?一段|每一?[个条段页人份行]|各[段条自]|单[条篇]|第[一二三\d]段|摘要|简介|小结|开头|结尾|其中|局部|\b(?:each|per|abstract|subject)\b/i
const context = /示例|例子|例如|原文|语料|样例|显示|原话|如果|可以吗|(?:单段|一段)(?:代码|视频|音乐|音频)|\b(?:example|if)\b/i
const noTitle = /(?:无需|不要|不得|禁止|不加|不带|不含|不允许|无)(?:加上?|写|附带)?标题|\b(?:no|without) (?:a )?(?:title|heading)s?\b/i
const noNotes = /(?:无需|不要|不得|禁止|不加|不带|不含|无)(?:标题[和或、])?(?:写|附上|附带)?(?:过程|额外|核对|附加)?(?:说明|解释)|\b(?:no|without) (?:title or )?(?:explanations?|process notes?)\b/i

function* clauses(input) {
  const source = input.normalize('NFKC')
    .replace(/(\d),(?=\d{3}\s*(?:,|字|个|word|char))/gi, '$1')
    .replace(/```[\s\S]*?```|^[ \t]*>[^\n]*|“[^”]*”|「[^」]*」|"[^"]*"|`[^`]*`/gm, ' ')
  for (const part of source.split(/[,。!?;\n]|\.(?!\d)/)) {
    const s = part.trim()
    if (s && !context.test(s) && !localScope.test(s)) yield s
  }
}

function limit(clause) {
  const s = clause.replace(noTitle, '')
  if (/标题|约|左右|尽量|大概|建议控制|不(?:得|能|可)?少于|\b(?:no|not) (?:less than|under)\b|\b(?:title|heading|roughly|about|approximately)\b/i.test(s)) return
  const exact = s.match(/(不(?:能|得|要)?超过|最多|至多|不多于|少于|字数(?:上限|限制)为?|放宽到|(?<!不)限|<=?|≤|\b(?:at most|up to|no more than|maximum(?: of)?|max|under|less than))\s*(\d{1,6})\s*(个?字符|个?字(?!节)|chars?\b|characters?\b|words?\b)/i)
  if (exact) {
    const [, prefix, size, unit] = exact
    const strict = /^(?:<|少于|under|less than)$/i.test(prefix)
    if (Number(size) > 0) return { max: Number(size) - Number(strict), words: /^word/i.test(unit) }
  }
  const suffix = s.match(/(?<![\d.])(\d{1,6})\s*(?:个?字符?以?内|(chars?|characters?|words?)\s+(?:max(?:imum)?|or fewer)\b)/i)
    || s.match(/字数上限为?\s*(\d{1,6})$/)
  if (suffix) return { max: Number(suffix[1]), words: /^word/i.test(suffix[2]) }
}

function requirements(request, notes) {
  let rules = {}
  for (const input of [request, ...notes]) {
    for (const s of clauses(input)) {
      if (/不再限制格式|取消格式限制/.test(s)) rules = {}
      if (/字数不限|不限字数|取消字数限制|不限制字数|\bno (?:word|character) limit\b/i.test(s)) delete rules.cap
      else rules.cap = limit(s) || rules.cap
      if (/(?:不含|不计|不算|排除)空格|excluding spaces/i.test(s)) rules.skipSpaces = true
      else if (/含空格|including spaces/i.test(s)) rules.skipSpaces = false
      if (/(?:不含|不计|不算|排除|除去)(?:标点|数字|标题)|(?:标点|数字|标题)不计|excluding punctuation/i.test(s)) rules.customCount = true
      if (/不(?:要|是|用|必|得|需)单段|不(?:要|是|用|必|得|需)(?:只写|只交)?一段|允许分段|可以分段|(?:改[成为]|写|分|用|交)(?:多|两|[2-9三四五六七八九])段|multiple paragraphs/i.test(s)) rules.single = false
      else if (/单段|不(?:要|得)?分段|只(?:交|写|输出|给|要|需)?一段|一段(?:纯文[字本]|话|正文|不超过|最多)|\b(?:one|single) paragraph\b/i.test(s)) rules.single = true
      if (/允许\s*markdown|改用\s*markdown/i.test(s)) rules.plain = false
      else if (/纯文[字本]|不要(?:用)?\s*markdown|\b(?:plain text|no markdown)\b/i.test(s)) rules.plain = true
      if (noTitle.test(s)) rules.noTitle = true
      else if (/允许标题|可以有标题|加上标题|标题可选/.test(s)) rules.noTitle = false
      if (/允许说明|可以附说明/.test(s)) rules.noNotes = false
      else if (noNotes.test(s)) rules.noNotes = true
    }
  }
  return rules
}

const markdown = /^ {0,3}(?:#{1,6}\s|```|~~~|> )|\*\*[^*\n]+\*\*|\[[^[\]\n]+\]\([^\n)]+\)/m
const title = /^\s*(?:#{1,6}\s|(?:\*\*)?(?:标题|title)(?:\*\*)?\s*[:：])/i
const explanation = /(?:^|[。！？.!?\n])\s*(?:\*\*)?(?:核对说明|过程说明|核验说明|自检|字数统计|核验依据|验证过程|说明|解释|explanation|process notes?|word count)(?:[（(][^）)\n]*[）)])?(?:\*\*)?\s*[:：]/iu

export function formatCheck(request = '', notes = [], text = '') {
  const rules = requirements(request, notes)
  const issues = []
  const facts = []
  if (rules.cap && !rules.customCount) {
    const { max, words } = rules.cap
    const chars = rules.skipSpaces ? text.replace(/\s/gu, '') : text
    const count = words ? text.trim().split(/\s+/u).filter(Boolean).length : Array.from(chars).length
    const unit = words ? '词' : '字'
    const basis = words ? '按空白分词' : rules.skipSpaces ? '不含空白' : '含标点、数字、空格和换行'
    const result = '整稿 ' + count + ' ' + unit + '，上限 ' + max + ' ' + unit
    facts.push(result + '（' + basis + '）')
    if (count > max) issues.push(result + '，请至少删减 ' + (count - max) + ' ' + unit)
  }
  if (rules.single) {
    const count = text.split(/[\r\n\u2028\u2029]+/u).filter(line => line.trim()).length
    facts.push('整稿 ' + count + ' 段，要求 1 段')
    if (count !== 1) issues.push('整稿 ' + count + ' 段，请只交 1 段')
  }
  if (rules.plain && markdown.test(text)) issues.push('检测到 Markdown 标记，请去掉排版标记，只交纯文字')
  if (rules.noTitle && title.test(text)) issues.push('检测到标题，请去掉标题')
  if (rules.noNotes && explanation.test(text)) issues.push('检测到附加说明，请删除说明，只保留正文')
  return { issues, summary: issues.length ? issues.join('。') : facts.join('。') }
}
