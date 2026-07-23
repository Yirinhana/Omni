// 空口应承兜底：M3 常把完整种子句写进对话却不调 set_seed。系统据此从文本提取
// SeedDraft 代调开书弹确认卡。只依赖 agentSeed 的 SeedDraft/seedMissingFields。
import type { SeedDraft } from './agentSeed'
import { explicitSeedConstraints, parseLooseSeedNumber, seedMissingFields } from './agentSeed'

/** 中文/阿拉伯数字 → number（支持到万，如"三百五十"→350）。仅用于兜底解析章数。 */
export function parseLooseNumber(s: string): number | undefined {
  return parseLooseSeedNumber(s)
}

/**
 * 从砚秋"落种子"的正文里提取 SeedDraft。必须提取到种子句+题材+章数三要素才返回，
 * 否则 null（不误代调）。容忍真人口语格式："一句话故事是"…"，题材悬疑灵异，5 章"。
 */
export function synthesizeSeedFromText(text: string): SeedDraft | null {
  if (!text || !text.trim()) return null
  const line = (label: string): string | undefined => {
    const m = text.match(new RegExp(`${label}[：:]\\s*(.+?)(?:\\n|$)`))
    return m?.[1]?.trim()
  }
  const quotedStory = text.match(/一句话故事是[“"「](.+?)[”"」]/)
    || text.match(/故事是[“"「](.+?)[”"」]/)
  const seedSentence = line('种子句') ?? line('种子') ?? line('一句话') ?? quotedStory?.[1]?.trim()
  const genre = line('题材') ?? line('类型') ?? line('赛道')
    ?? text.match(/题材[是为：:]?\s*([^\s，。、；]{2,12})/)?.[1]?.trim()
  const chapterRaw = (text.match(/(?:目标|约|共|全书|计)[：:]?\s*约?\s*([\d一二三四五六七八九十百千万零]+)\s*章/)
    || text.match(/([\d一二三四五六七八九十百千万零]+)\s*章/) || [])[1]
  const targetChapters = chapterRaw ? parseLooseNumber(chapterRaw) : undefined
  const wordsRaw = text.match(/每章\s*([\d三四五六七八九千百零一二两]{3,5})\s*字/)?.[1]
  const targetWordsPerChapter = wordsRaw ? parseLooseNumber(wordsRaw) : undefined
  // 风格档看全文，不只看"风格："行——"番茄风""走番茄爆款"这种口语也要接住
  const marketStyle: SeedDraft['marketStyle'] | undefined = /番茄|爆款/.test(text) ? 'tomato'
    : /通用网文|通用风/.test(text) ? 'general'
      : /自由发挥|自由风/.test(text) ? 'free' : undefined
  const titleRaw = line('书名') ?? line('标题')
  const title = titleRaw ? titleRaw.replace(/^[《「]|[》」]$/g, '').trim() : undefined
  const draft: SeedDraft = {
    seedSentence,
    genre,
    targetChapters,
    marketStyle,
    title,
    targetWordsPerChapter,
    ...explicitSeedConstraints(text)
  }
  return seedMissingFields(draft).length === 0 ? draft : null
}
