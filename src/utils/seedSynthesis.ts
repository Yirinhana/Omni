// 空口应承兜底：M3 常把完整种子句写进对话却不调 set_seed。系统据此从文本提取
// SeedDraft 代调开书弹确认卡。只依赖 agentSeed 的 SeedDraft/seedMissingFields。
import type { SeedDraft } from './agentSeed'
import { seedMissingFields } from './agentSeed'

/** 中文/阿拉伯数字 → number（支持到万，如"三百五十"→350）。仅用于兜底解析章数。 */
export function parseLooseNumber(s: string): number | undefined {
  const t = s.trim()
  if (/^\d+$/.test(t)) return Number(t)
  const d: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  const u: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
  let total = 0, section = 0, cur = 0, seen = false
  for (const ch of t) {
    if (ch in d) { cur = d[ch]; seen = true }
    else if (ch in u) {
      seen = true
      const unit = u[ch]
      if (unit === 10000) { total += (section + cur) * unit; section = 0 }
      else section += (cur || 1) * unit
      cur = 0
    }
  }
  const r = total + section + cur
  return seen && r > 0 ? r : undefined
}

/**
 * 从砚秋"落种子"的正文里提取 SeedDraft。必须提取到种子句+题材+章数三要素才返回，
 * 否则 null（不误代调）。
 */
export function synthesizeSeedFromText(text: string): SeedDraft | null {
  if (!text || !text.trim()) return null
  const line = (label: string): string | undefined => {
    const m = text.match(new RegExp(`${label}[：:]\\s*(.+?)(?:\\n|$)`))
    return m?.[1]?.trim()
  }
  const seedSentence = line('种子句') ?? line('种子') ?? line('一句话')
  const genre = line('题材') ?? line('类型') ?? line('赛道')
  const chapterRaw = (text.match(/(?:目标|约|共|全书|计)[：:]?\s*约?\s*([\d一二三四五六七八九十百千万零]+)\s*章/)
    || text.match(/([\d一二三四五六七八九十百千万零]+)\s*章/) || [])[1]
  const targetChapters = chapterRaw ? parseLooseNumber(chapterRaw) : undefined
  const styleText = line('风格') ?? line('市场') ?? ''
  const marketStyle: SeedDraft['marketStyle'] | undefined = /番茄|爆款/.test(styleText) ? 'tomato'
    : /通用/.test(styleText) ? 'general'
      : /自由/.test(styleText) ? 'free' : undefined
  const titleRaw = line('书名') ?? line('标题')
  const title = titleRaw ? titleRaw.replace(/^[《「]|[》」]$/g, '').trim() : undefined
  const draft: SeedDraft = { seedSentence, genre, targetChapters, marketStyle, title }
  return seedMissingFields(draft).length === 0 ? draft : null
}
