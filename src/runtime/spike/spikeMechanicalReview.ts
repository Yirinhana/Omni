import { minimumPublishableChapterCharacters, type ChapterTextArtifact } from './spikeStageSchemas'
import { SPIKE_SAMPLE_BOOK, detectKnowledgeLeaks, readerKnownFacts, requireChapter } from './spikeSample'
import type { SpikeMechanicalArtifact, SpikePriorChapter } from './spikePrompts'
import { unsupportedPrecisionClaims } from './spikePrecision'
import { STYLE_EXEMPLAR_FORBIDDEN_NAMES } from './styleExemplar'

export interface SpikeMechanicalReviewInput {
  chapterIndex: number
  text: ChapterTextArtifact
  prior: SpikePriorChapter[]
  approvedInventionQuotes?: string[]
}

export function inspectSpikeChapter(input: SpikeMechanicalReviewInput): SpikeMechanicalArtifact {
  const contract = requireChapter(input.chapterIndex)
  const chapter = input.text.chapter.replace(/\r\n/g, '\n').trim()
  const paragraphs = chapter.split(/\n\s*\n/).map(item => item.trim()).filter(Boolean)
  const characters = chapter.replace(/\s/g, '').length
  const shortParagraphs = paragraphs.filter(paragraph => sentenceCount(paragraph) <= 2).length
  const shortParagraphRatio = paragraphs.length === 0 ? 0 : shortParagraphs / paragraphs.length
  const duplicateParagraphs = findDuplicateParagraphs(paragraphs)
  const findings: SpikeMechanicalArtifact['findings'] = []

  if (!chapter) {
    findings.push(finding('blocker', 'EMPTY_CHAPTER', '正文为空', '模型未返回可用正文', '重新生成完整章节'))
  }

  const minimum = minimumPublishableChapterCharacters(contract.targetCharacters)
  const maximum = Math.ceil(contract.targetCharacters * 1.4)
  if (characters < minimum) {
    findings.push(finding('high', 'TOO_SHORT', `${characters} 字符，最低 ${minimum}`, '正文疑似截断或场景未充分展开', '补足本章契约事件与人物反应'))
  } else if (characters > maximum) {
    findings.push(finding('medium', 'TOO_LONG', `${characters} 字符，上限 ${maximum}`, '章节明显偏离目标长度', '删去重复解释并收紧场景'))
  }

  if (input.text.chapterIndex !== contract.index || input.text.title !== contract.title) {
    findings.push(finding('blocker', 'CHAPTER_IDENTITY', `${input.text.chapterIndex}/${input.text.title}`, '章节编号或标题不匹配固定契约', `恢复为第 ${contract.index} 章《${contract.title}》`))
  }

  const unsupportedPrecision = unsupportedPrecisionClaims(chapter, authorizedPrecisionText(contract.index))
  if (unsupportedPrecision.length > 0) {
    findings.push(finding(
      'high',
      'UNSUPPORTED_PRECISION',
      [...new Set(unsupportedPrecision)].slice(0, 8).join('、'),
      '正文新增了权威输入未授权的精确时间、次数、时长、距离或编号',
      '删除无来源精确值，或改为不改变事件因果的模糊日常表达；固定契约明确授权的数字必须保留'
    ))
  }

  if (input.prior.some(item => item.title === input.text.title)) {
    findings.push(finding('high', 'DUPLICATE_TITLE', input.text.title, '标题与已通过章节重复', '使用固定契约标题并检查提交顺序'))
  }

  for (const paragraph of duplicateParagraphs) {
    findings.push(finding('high', 'DUPLICATE_PARAGRAPH', excerpt(paragraph), '正文存在完全重复段落', '保留信息更完整的一处并重接前后动作'))
  }

  const priorTail = input.prior[input.prior.length - 1]?.tail.trim()
  if (priorTail && repeatsPreviousEnding(chapter, priorTail)) {
    findings.push(finding('medium', 'REPEATED_PREVIOUS_ENDING', excerpt(priorTail), '开头机械复述上一章结尾', '用新动作或一句时空锚点承接'))
  }

  if (paragraphs.length >= 4 && shortParagraphRatio < 0.8) {
    findings.push(finding('medium', 'PARAGRAPH_RHYTHM', `${Math.round(shortParagraphRatio * 100)}% 短段落`, '短段落比例不足八成，违背一句一段的默认节奏', '默认一段只写一句话；只有关键动作或必要描写才允许两到三句成段'))
  }

  for (const paragraph of paragraphs.filter(item => sentenceCount(item) > 4 && item.replace(/\s/g, '').length > 180)) {
    findings.push(finding(
      'high',
      'OVERLONG_EXPOSITION_PARAGRAPH',
      excerpt(paragraph),
      '普通说明段超过四句且信息过密，违背一句一段的默认节奏',
      '按观察、动作或判断切成一句一段；不删减事实内容'
    ))
  }

  for (const match of chapter.match(/[^。！？\n]{0,20}[吗呢]。/g) ?? []) {
    findings.push(finding(
      'medium',
      'QUESTION_AS_STATEMENT',
      excerpt(match),
      '疑问语气词后使用句号，句读与语气错配',
      '直接疑问句改用问号收尾'
    ))
  }

  for (const pattern of AI_PATTERNS) {
    const match = chapter.match(pattern.regex)
    if (match) findings.push(finding(pattern.severity, pattern.code, excerpt(match[0]), pattern.message, pattern.fix))
  }

  const foreignAuthority = [
    authorizedPrecisionText(contract.index),
    ...input.prior.flatMap(item => [item.summary, item.endingState, item.tail]),
    ...(input.approvedInventionQuotes ?? [])
  ].join('\n').toLowerCase()
  const foreignTokens = [...new Set(chapter.match(/[A-Za-z][A-Za-z0-9-]*/g) ?? [])]
    .filter(token => !foreignAuthority.includes(token.toLowerCase()))
  if (foreignTokens.length > 0) {
    findings.push(finding(
      'blocker',
      'UNSOURCED_FOREIGN_TOKEN',
      foreignTokens.slice(0, 8).join('、'),
      '正文出现权威输入中不存在的拉丁字母词元（品牌、型号或外来标识）',
      '删除该词元或改为权威输入已有的中文表达；确需保留的新发明必须申报并经砚秋采纳'
    ))
  }

  for (const fact of SPIKE_SAMPLE_BOOK.facts) {
    for (const marker of fact.contradictionMarkers ?? []) {
      if (marker && chapter.includes(marker)) {
        findings.push(finding(
          'blocker',
          'LOCKED_FACT_CONTRADICTION',
          marker,
          `正文把表层细节写死成与锁定事实 ${fact.id} 冲突的假事实`,
          '只描述可观察表象，不断言与锁定真相冲突的材质、来历或机制'
        ))
      }
    }
  }

  for (const name of STYLE_EXEMPLAR_FORBIDDEN_NAMES) {
    if (chapter.includes(name)) {
      findings.push(finding(
        'blocker',
        'EXEMPLAR_NAME_LEAK',
        name,
        '正文照抄了文风范本中的专名；范本只供学习句法与腔调',
        '删除该专名，改用本书自己的人物、地点与设定'
      ))
    }
  }

  const leaks = detectKnowledgeLeaks(chapter, contract.povCharacterId, contract.index)
  for (const leak of leaks) {
    findings.push(finding('blocker', 'KNOWLEDGE_LEAK', leak.marker, `正文提前泄露锁定事实 ${leak.factId}`, '删除真相解释，只保留本章允许出现的表象与证据'))
  }

  return {
    approved: findings.every(item => item.severity !== 'blocker' && item.severity !== 'high'),
    findings,
    stats: {
      characters,
      paragraphs: paragraphs.length,
      shortParagraphRatio: Number(shortParagraphRatio.toFixed(4)),
      duplicateParagraphs: duplicateParagraphs.length
    }
  }
}

const AI_PATTERNS: Array<{
  regex: RegExp
  severity: 'high' | 'medium'
  code: string
  message: string
  fix: string
}> = [
  {
    regex: /(?:不是|并非)[^。！？\n]{0,120}(?:(?:，|,|；|;)\s*(?:而?是|却是|实为)|\s*而是)/,
    severity: 'high',
    code: 'AI_CONTRAST_FRAME',
    message: '出现全局风格规则禁止的否定纠正句式或拆句变体',
    fix: '直接陈述观察、动作或判断，不使用否定再转折的解释框架'
  },
  {
    regex: /(?:不是|并非)[^。！？\n]{1,30}，也不是/,
    severity: 'high',
    code: 'AI_CONTRAST_FRAME',
    message: '出现连排否定式 AI 腔（"不是A，也不是B"定义式排比）',
    fix: '不做定义式排比，把对象的现象或特征直接当事实写'
  },
  {
    regex: /(?:不是|并非)[^。！？\n]{0,120}[。！？]\s*(?:而?是|(?:(?:那|这|它)(?:才)?是)|(?:那|这|它)?只是)/,
    severity: 'high',
    code: 'AI_CONTRAST_FRAME',
    message: '出现跨句拆分的否定纠正式 AI 句型',
    fix: '删除否定铺垫，直接写后句中的观察、动作或判断'
  },
  {
    regex: /(?:算法|代码|数据流|处理器|逻辑模块|精确计算|(?:像|如同|仿佛)(?=[^。！？\n]{0,20}(?:写好|设定|运行|编排|机械))[^。！？\n]{0,20}程序|程序(?:般|一样|似的|式地?|化地?))/,
    severity: 'high',
    code: 'COMPUTER_METAPHOR',
    message: '出现与故事语境无关的计算机式表达风险',
    fix: '改用人物当下能感知的物件、动作或生活经验'
  },
  {
    regex: /(?:锈|锈蚀)[\s\S]{0,80}(?:没有|未经|未曾)(?:经历|发生)?过?氧化|(?:没有|未经|未曾)(?:经历|发生)?过?氧化[\s\S]{0,80}(?:锈|锈蚀)/,
    severity: 'high',
    code: 'PHYSICAL_CONTRADICTION',
    message: '锈蚀描述否认了锈形成所必需的氧化过程，存在直接常识矛盾',
    fix: '只描述可观察的锈层形态与新旧判断，不编造互相冲突的物理结论'
  }
]

function authorizedPrecisionText(chapterIndex: number): string {
  const contract = requireChapter(chapterIndex)
  const participants = SPIKE_SAMPLE_BOOK.characters.filter(character => contract.participantIds.includes(character.id))
  return [
    SPIKE_SAMPLE_BOOK.premise,
    SPIKE_SAMPLE_BOOK.narrative,
    ...readerKnownFacts(chapterIndex),
    contract.title,
    contract.openingState,
    contract.objective,
    ...contract.mustHappen,
    contract.endingState,
    contract.hook,
    ...Object.values(contract.rolePrivateCues).flat(),
    ...participants.flatMap(character => [
      character.profile,
      character.enduringGoal,
      ...character.beliefs,
      character.speech
    ])
  ].join('\n').replace(/\s/g, '')
}

function finding(
  severity: 'blocker' | 'high' | 'medium' | 'low',
  code: string,
  evidence: string,
  message: string,
  fix: string
) {
  return { severity, code, evidence, message, fix }
}

function sentenceCount(paragraph: string): number {
  const marks = paragraph.match(/[。！？!?]+/g)?.length ?? 0
  return Math.max(1, marks)
}

function findDuplicateParagraphs(paragraphs: string[]): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const paragraph of paragraphs) {
    const normalized = paragraph.replace(/\s/g, '')
    if (normalized.length < 20) continue
    if (seen.has(normalized)) duplicates.add(paragraph)
    seen.add(normalized)
  }
  return [...duplicates]
}

function repeatsPreviousEnding(chapter: string, priorTail: string): boolean {
  const anchor = priorTail.replace(/\s/g, '').slice(-60)
  const opening = chapter.replace(/\s/g, '').slice(0, 300)
  return anchor.length >= 24 && opening.includes(anchor)
}

function excerpt(value: string): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  return compact.length <= 120 ? compact : `${compact.slice(0, 117)}...`
}
