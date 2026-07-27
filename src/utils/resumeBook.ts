// 开机该续哪本书。
//
// G8 期1 按书分目录后，根目录 auto_novel_state.json 就不再刷新了，而开机恢复读的
// 正是它——重启应用会读回一份停在"开书那一刻"的陈旧档，等于关掉应用就丢当前书。
// 项目最硬的一条承诺是"中途关应用要能续跑"，这条不能靠运气。
//
// 挑选规则做成纯函数：未完本优先（它正等着续），其次最近动过的。

export interface ResumeCandidate {
  bookId: string
  /** 最后落盘时间（ISO；缺失按最早算） */
  updatedAt: string
  phase: string
  chapters: number
  /** 没有种子的目录是空壳/半截档，不是候选 */
  hasSeed: boolean
}

const FINISHED = new Set(['completed'])

export function pickResumeBook(candidates: readonly ResumeCandidate[]): ResumeCandidate | null {
  const real = candidates.filter(c => c.hasSeed)
  if (!real.length) return null
  const unfinished = real.filter(c => !FINISHED.has(c.phase))
  const pool = unfinished.length ? unfinished : real
  return [...pool].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0]
}
