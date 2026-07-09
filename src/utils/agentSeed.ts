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
  marketStyle?: 'tomato' | 'general' | 'free'
}

export function seedMissingFields(d: SeedDraft): string[] {
  const missing: string[] = []
  if (!d.seedSentence || !d.seedSentence.trim()) missing.push('种子句（一句话故事）')
  if (!d.genre || !d.genre.trim()) missing.push('题材')
  const n = Number(d.targetChapters)
  if (!Number.isFinite(n) || n < 1 || n > 1000) missing.push('目标章数（1-1000）')
  return missing
}

export function finalizeSeed(d: SeedDraft): AutoNovelSeed {
  const missing = seedMissingFields(d)
  if (missing.length) throw new Error(`种子不完整：${missing.join('、')}`)
  const words = Number(d.targetWordsPerChapter)
  return {
    seedSentence: d.seedSentence!.trim(),
    title: d.title?.trim() || undefined,
    genre: d.genre!.trim(),
    tone: d.tone?.trim() || '快节奏，张弛有度',
    themes: Array.isArray(d.themes) ? d.themes.map(t => String(t).trim()).filter(Boolean) : [],
    targetChapters: Math.round(Number(d.targetChapters)),
    targetWordsPerChapter: Number.isFinite(words) && words >= 800 && words <= 10000 ? Math.round(words) : 2500,
    marketStyle: d.marketStyle && ['tomato', 'general', 'free'].includes(d.marketStyle) ? d.marketStyle : 'tomato'
  }
}
