// canon 交汇点密度与揭示卷号的确定性收口（G7.7 拆层回归兜底）。
//
// 病理（真机 v27 实证）：canon 拆层后暗线层独立生成、无密度上限、无卷数约束——
// 交汇点暴涨到 34 条（正常 ≈ 明线段数）、后置堆到末章（B15 计划露头 7 个，
// 1800 字一章物理写不下）、revealBy 引用不存在的第 15 卷（全书才 3 卷）→ 核销 47% 漏埋。
// prompt 约束模型行为不可靠（记忆教训），关键约束必须代码侧兜底。
import type { DarkEvent, StoryCanon } from './storyCanon'

const CN_DIGIT: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10
}

/** 中文/阿拉伯数字（1-99）→ number，无法识别返回 null */
function toNumber(token: string): number | null {
  const s = token.trim()
  if (/^\d+$/.test(s)) return parseInt(s, 10)
  if (s === '十') return 10
  const tensMatch = s.match(/^(.)?十(.)?$/)
  if (tensMatch) {
    const tens = tensMatch[1] ? CN_DIGIT[tensMatch[1]] : 1
    const ones = tensMatch[2] ? CN_DIGIT[tensMatch[2]] : 0
    if (tens != null && ones != null) return tens * 10 + ones
  }
  if (s.length === 1 && CN_DIGIT[s] != null) return CN_DIGIT[s]
  return null
}

/** 从 revealBy 文案里抽卷号（"约第6卷"/"第十五卷"→ 6/15）；"末卷"/无卷号返回 null */
export function parseVolumeNumber(revealBy: string | undefined): number | null {
  if (!revealBy) return null
  const m = revealBy.match(/第\s*([0-9〇零一二两三四五六七八九十]+)\s*卷/)
  if (!m) return null
  return toNumber(m[1])
}

/** revealBy 卷号夹到 [1, maxVolume]；超出改写为确定的"第{maxVolume}卷"；末卷/无卷号原样保留 */
export function clampRevealByVolume(revealBy: string | undefined, maxVolume: number): string | undefined {
  if (!revealBy) return revealBy
  const n = parseVolumeNumber(revealBy)
  if (n == null) return revealBy
  if (n > maxVolume) return `第${maxVolume}卷`
  if (n < 1) return '第1卷'
  return revealBy
}

/**
 * 每个明线段被交汇引用不超过 maxPerSegment 次，超额丢弃。
 * 两遍贪心：先保证每个暗线事件至少留 1 个交汇点（优先挑当前未满的段，避免末章堆积），
 * 再按序补齐其余、遵守每段上限。保序、纯函数（不改入参）。
 */
export function capIntersectionsPerSegment(
  darkLine: DarkEvent[],
  maxPerSegment: number
): { darkLine: DarkEvent[]; dropped: number } {
  const segCount: Record<string, number> = {}
  const retained: DarkEvent['intersections'][] = darkLine.map(() => [])
  let dropped = 0

  // 遍 1：每个事件保底留一个交汇点，优先挑尚未撑满的段
  darkLine.forEach((ev, i) => {
    const xs = ev.intersections || []
    if (!xs.length) return
    const pick = xs.find(x => (segCount[x.withSegment] || 0) < maxPerSegment) || xs[0]
    retained[i].push(pick)
    segCount[pick.withSegment] = (segCount[pick.withSegment] || 0) + 1
  })

  // 遍 2：其余交汇点按序补齐，遵守每段上限
  darkLine.forEach((ev, i) => {
    const kept = retained[i][0]
    for (const x of ev.intersections || []) {
      if (x === kept) continue
      if ((segCount[x.withSegment] || 0) < maxPerSegment) {
        retained[i].push(x)
        segCount[x.withSegment] = (segCount[x.withSegment] || 0) + 1
      } else {
        dropped++
      }
    }
  })

  return {
    darkLine: darkLine.map((ev, i) => ({ ...ev, intersections: retained[i] })),
    dropped
  }
}

/** 从种子解析全书卷数：targetVolumes 优先，其次 volumeChapterTargets 长度，最后按章数 /6 派生 */
/** 默认每章字数（种子没给时的兜底，与起手表单默认值一致） */
const DEFAULT_WORDS_PER_CHAPTER = 2500

/**
 * 全书卷数预估。用户钉了卷数就照办；否则按总字数套用与卷架构师 prompt 同一张
 * "少卷大卷"档位表（G13），并取各档**下界**。
 *
 * 为什么必须与卷架构师同口径：这个值既做 canon 的 targetVolumes 提示，也做 revealBy
 * 的夹取上限。旧实现按 targetChapters/6 派生，400 章书算出 67 卷，而架构师只切 3-4 卷
 * ——谜底被安排到"第 40 卷揭示"，全书根本没有第 40 卷，卷末核销永远查不到，暗线静默烂尾。
 * 取下界而非上界：夹得偏早只是揭示挤前面（可读），指向不存在的卷则是静默失效。
 */
export function resolveVolumeCount(seed: {
  targetVolumes?: number
  volumeChapterTargets?: number[]
  targetChapters: number
  targetWordsPerChapter?: number
}): number {
  if (seed.targetVolumes && seed.targetVolumes > 0) return seed.targetVolumes
  if (seed.volumeChapterTargets?.length) return seed.volumeChapterTargets.length

  const words = seed.targetChapters * (seed.targetWordsPerChapter || DEFAULT_WORDS_PER_CHAPTER)
  if (words >= 2_200_000) return 5   // 220 万字以上：5-7 卷
  if (words >= 1_600_000) return 4   // 160-220 万字：4-6 卷
  if (words >= 600_000) return 3     // 60-160 万字：3-4 / 3-5 卷
  // 档位表不覆盖 60 万字以下：按章数派生但压在 3 卷以内（少卷大卷同精神）
  return Math.min(3, Math.max(1, Math.round(seed.targetChapters / 6)))
}

/**
 * canon 规划端确定性收口：夹 mysteries/darkLine 的 revealBy 到卷数上限 + 稀释交汇点密度。
 * 纯函数，返回新 canon 与统计。coerceCanon 收口调用，覆盖全部 canon 生成路径。
 */
export function normalizeCanonPlotDensity(
  canon: StoryCanon,
  opts: { maxVolume: number; maxPerSegment: number }
): { canon: StoryCanon; clampedRevealBy: number; droppedIntersections: number } {
  let clampedRevealBy = 0
  const clampCount = (before: string | undefined, after: string | undefined) => {
    if (before !== after) clampedRevealBy++
    return after
  }

  const mysteries = (canon.mysteries || []).map(m => ({
    ...m,
    revealBy: clampCount(m.revealBy, clampRevealByVolume(m.revealBy, opts.maxVolume))
  }))

  let droppedIntersections = 0
  let darkLine = canon.darkLine
  if (Array.isArray(canon.darkLine)) {
    const capped = capIntersectionsPerSegment(canon.darkLine, opts.maxPerSegment)
    droppedIntersections = capped.dropped
    darkLine = capped.darkLine.map(d => ({
      ...d,
      revealBy: clampCount(d.revealBy, clampRevealByVolume(d.revealBy, opts.maxVolume))
    }))
  }

  return {
    canon: { ...canon, mysteries, ...(darkLine ? { darkLine } : {}) },
    clampedRevealBy,
    droppedIntersections
  }
}
