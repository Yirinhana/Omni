// 明暗线期4：核销发现漏埋 → 定向补写（A1-3 同族——程序闸能发现却没有修复回路）。
//
// v23 实测 V3 抓出 D7/D8 两处计划交汇点漏埋，此前只报告不补写。
//
// 补写的最大风险是**改已成稿章会牵动下游因果链**：后面的章是照着旧文写的。
// 所以"补在哪一章"必须有安全规则——卷末核销时越靠近卷尾的章下游越少；
// 波及面超线就不补，留给人工。**宁可漏补，也不许为补一个交汇点把后五章的因果搅乱。**

/** 每卷最多补写几次，防止一卷返工十遍 */
export const MAX_PLANTS_PER_VOLUME = 2
/** 允许被波及的下游章数上限 */
export const DEFAULT_MAX_DOWNSTREAM = 2

export type PlantTarget = { chapter: number } | { skip: string }

export function pickPlantChapter(opts: {
  /** 该明线弧段覆盖的全局章号（1 起始） */
  segmentChapters: readonly number[]
  /** 本卷的全局章号 */
  volumeChapters: readonly number[]
  maxDownstream?: number
}): PlantTarget {
  const maxDownstream = opts.maxDownstream ?? DEFAULT_MAX_DOWNSTREAM
  if (!opts.volumeChapters.length) return { skip: '本卷没有已成稿章节' }
  const inVolume = opts.segmentChapters.filter(c => opts.volumeChapters.includes(c))
  if (!inVolume.length) return { skip: '该弧段不在本卷已成稿范围内' }

  // 取最靠后的一章：下游最少，改动波及面最小
  const chapter = Math.max(...inVolume)
  const downstream = opts.volumeChapters.filter(c => c > chapter).length
  if (downstream > maxDownstream) {
    return { skip: `波及面过大（补在第 ${chapter} 章会牵动其后 ${downstream} 章），留待人工处理` }
  }
  return { chapter }
}

/** 补写指令：只加不改，且不许把暗线真相写破。 */
export function buildPlantDirective(opts: {
  eventId: string
  segmentId: string
  form: string
  note: string
}): string {
  const nl = String.fromCharCode(10)
  const how = opts.form?.trim() ? `露头形式：${opts.form}` : '露头形式：以明线可见的细节暗示，不要直白点明'
  const what = opts.note?.trim() ? `具体该露的那一手：${opts.note}` : '按暗线计划让它在明线上留下一处可察觉的痕迹'
  return [
    `【暗线补埋·只加不改】卷末核销发现暗线事件 ${opts.eventId} 在明线弧段 ${opts.segmentId} 上没有露头。`,
    what,
    how,
    '硬要求：',
    '- **已发生的事件、人物去向、章尾钩子一律不许改**，只在现有场景里补一两处细节让它露头',
    '- 不许点破真相：读者此刻只该觉得"哪里不太对"，不该看懂是什么',
    '- 补进去的细节要贴着本章已有的动作/物件/对白走，别为它另起一段说明',
    '- 字数变化控制在原章 ±5% 以内'
  ].join(nl)
}
