// 主理人聊出来的 seed 草稿 → 管线 AutoNovelSeed。
// 双层判定：LLM 自认为聊够了调 set_seed，这里用确定性校验兜底。
import type { AutoNovelSeed } from '@/composables/useAutoNovel'

export interface SeedDraft {
  seedSentence?: string
  title?: string
  genre?: string
  tone?: string
  themes?: string[]
  targetChapters?: number
  targetWordsPerChapter?: number
  /** 用户明确指定的卷数；未指定时由总编剧按篇幅决定。 */
  targetVolumes?: number
  /** 用户明确指定的逐卷章数，数组长度与总和都属于不可擅改的硬约束。 */
  volumeChapterTargets?: number[]
  marketStyle?: 'tomato' | 'general' | 'free'
}

const LOOSE_NUMBER_PATTERN = '[\\d一二三四五六七八九十百千万零两]+'

/** 中文/阿拉伯数字转 number（支持到万）；只用于读取用户明确写出的规模约束。 */
export function parseLooseSeedNumber(value: string): number | undefined {
  const text = value.trim()
  if (/^\d+$/.test(text)) return Number(text)
  const digits: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  const units: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
  let total = 0
  let section = 0
  let current = 0
  let seen = false
  for (const char of text) {
    if (char in digits) {
      current = digits[char]
      seen = true
    } else if (char in units) {
      seen = true
      const unit = units[char]
      if (unit === 10000) {
        total += (section + current) * unit
        section = 0
      } else {
        section += (current || 1) * unit
      }
      current = 0
    }
  }
  const result = total + section + current
  return seen && result > 0 ? result : undefined
}

function firstLooseNumber(text: string, pattern: RegExp): number | undefined {
  const match = text.match(pattern)
  return match?.[1] ? parseLooseSeedNumber(match[1]) : undefined
}

/**
 * 从用户原话中只提取显式规模约束，用来补回模型 tool call 漏掉或擅改的数字。
 * 不猜测卷数，也不从故事正文里的普通数字推断规模。
 */
export function explicitSeedConstraints(text: string): Partial<SeedDraft> {
  const source = text || ''
  const targetVolumes = firstLooseNumber(source, new RegExp(`(${LOOSE_NUMBER_PATTERN})\\s*卷`))
  const chaptersPerVolume = firstLooseNumber(source, new RegExp(`每卷\\s*(?:约\\s*)?(${LOOSE_NUMBER_PATTERN})\\s*章`))
  const targetWordsPerChapter = firstLooseNumber(source, new RegExp(`每章\\s*(?:约\\s*)?(${LOOSE_NUMBER_PATTERN})\\s*字`))
  const targetChapters = firstLooseNumber(
    source,
    new RegExp(`(?:全书|总计|总共|共|目标)\\s*(?:严格\\s*)?(?:${LOOSE_NUMBER_PATTERN}\\s*卷\\s*)?(?:约\\s*)?(${LOOSE_NUMBER_PATTERN})\\s*章`)
  )
  const volumeChapterTargets = targetVolumes && chaptersPerVolume
    ? Array.from({ length: targetVolumes }, () => chaptersPerVolume)
    : undefined
  return {
    ...(targetChapters ? { targetChapters } : {}),
    ...(targetWordsPerChapter ? { targetWordsPerChapter } : {}),
    ...(targetVolumes ? { targetVolumes } : {}),
    ...(volumeChapterTargets ? { volumeChapterTargets } : {})
  }
}

/** 用户原话优先于模型生成的种子数字；只覆盖原话中确实出现的字段。 */
export function mergeExplicitSeedConstraints(draft: SeedDraft, userText: string): SeedDraft {
  return { ...draft, ...explicitSeedConstraints(userText) }
}

export function seedMissingFields(d: SeedDraft): string[] {
  const missing: string[] = []
  if (!d.seedSentence || !d.seedSentence.trim()) missing.push('种子句（一句话故事）')
  if (!d.genre || !d.genre.trim()) missing.push('题材')
  const n = Number(d.targetChapters)
  if (!Number.isFinite(n) || n < 1 || n > 1000) missing.push('目标章数（1-1000）')
  if (d.targetVolumes !== undefined) {
    const count = Number(d.targetVolumes)
    if (!Number.isInteger(count) || count < 1 || count > 20) missing.push('目标卷数（1-20）')
  }
  if (d.volumeChapterTargets !== undefined) {
    const targets = d.volumeChapterTargets
    if (!Array.isArray(targets) || targets.length === 0 || targets.length > 20
      || targets.some(value => !Number.isInteger(Number(value)) || Number(value) < 1)) {
      missing.push('逐卷章数（1-20 个正整数）')
    } else {
      const sum = targets.reduce((total, value) => total + Number(value), 0)
      if (Number.isFinite(n) && sum !== Math.round(n)) missing.push(`逐卷章数总和应为 ${Math.round(n)}`)
      if (d.targetVolumes !== undefined && targets.length !== Math.round(Number(d.targetVolumes))) {
        missing.push(`逐卷章数应有 ${Math.round(Number(d.targetVolumes))} 项`)
      }
    }
  }
  return missing
}

export function finalizeSeed(d: SeedDraft): AutoNovelSeed {
  const missing = seedMissingFields(d)
  if (missing.length) throw new Error(`种子不完整：${missing.join('、')}`)
  const words = Number(d.targetWordsPerChapter)
  const volumeTargets = Array.isArray(d.volumeChapterTargets)
    ? d.volumeChapterTargets.map(value => Math.round(Number(value)))
    : undefined
  const targetVolumes = volumeTargets?.length || (d.targetVolumes === undefined ? undefined : Math.round(Number(d.targetVolumes)))
  return {
    seedSentence: d.seedSentence!.trim(),
    title: d.title?.trim() || undefined,
    genre: d.genre!.trim(),
    tone: d.tone?.trim() || '快节奏，张弛有度',
    themes: Array.isArray(d.themes) ? d.themes.map(t => String(t).trim()).filter(Boolean) : [],
    targetChapters: Math.round(Number(d.targetChapters)),
    targetWordsPerChapter: Number.isFinite(words) && words >= 800 && words <= 10000 ? Math.round(words) : 2500,
    targetVolumes,
    volumeChapterTargets: volumeTargets,
    marketStyle: d.marketStyle && ['tomato', 'general', 'free'].includes(d.marketStyle) ? d.marketStyle : 'tomato'
  }
}
