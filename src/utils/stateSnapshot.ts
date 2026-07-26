// 滚动状态快照（G7.8 / 百万字体检 C 的另一半）。
//
// 史官现在只看得到最近 3 章摘要——写到第 300 章时，第 200 章发生过什么完全在视野外；
// worldState 又是扁平覆盖式的，没有版本轴，只知道"现在"不知道"怎么走到现在"。
// 滚动快照给的是**有界的长程记忆**：每 5 章存一格，注入只带最近 2 格，
// 覆盖面从 3 章扩到 13 章，而注入体积几乎不变。
//
// 刻意做成确定性拼接而不是再调模型总结：省一次调用，也少一个失败模式——
// 模型压缩失败会让长程记忆整段消失，比摘要粗糙糟得多。

export interface StateSnapshot {
  /** 本格覆盖的起始章号（1 起始，含） */
  fromChapter: number
  /** 本格覆盖的结束章号（含） */
  toChapter: number
  summary: string
}

/** 每多少章存一格 */
export const SNAPSHOT_INTERVAL = 5
/** 注入时带最近几格 */
export const MAX_SNAPSHOTS_IN_PROMPT = 2
/** 单格体积上限（字符） */
const MAX_SNAPSHOT_CHARS = 1200
/** 台账总格数上限：百万字（400 章）满打满算 80 格，留 60 格够回溯 300 章 */
const MAX_SNAPSHOTS_KEPT = 60

interface ChapterLike {
  index: number
  title: string
  summary?: string
}

/** 已写章数是否刚好满一格。 */
export function isSnapshotDue(chapterCount: number): boolean {
  return chapterCount > 0 && chapterCount % SNAPSHOT_INTERVAL === 0
}

/** 用已有的章摘要确定性拼一格（不调模型）。 */
export function buildSnapshot(chapters: readonly ChapterLike[], chapterCount: number): StateSnapshot {
  const toChapter = chapterCount
  const fromChapter = Math.max(1, toChapter - SNAPSHOT_INTERVAL + 1)
  const slice = chapters.filter(c => c.index + 1 >= fromChapter && c.index + 1 <= toChapter)
  const body = slice
    .map(c => `第${c.index + 1}章《${c.title}》：${(c.summary || '').trim()}`)
    .filter(line => !line.endsWith('：'))
    .join('\n')
  return { fromChapter, toChapter, summary: body.slice(0, MAX_SNAPSHOT_CHARS) }
}

/** 追加一格；同区间重复写入时替换（续跑幂等），总量超上限丢最早的。 */
export function appendSnapshot(list: readonly StateSnapshot[], snapshot: StateSnapshot): StateSnapshot[] {
  const next = list.filter(s => !(s.fromChapter === snapshot.fromChapter && s.toChapter === snapshot.toChapter))
  next.push(snapshot)
  next.sort((a, b) => a.toChapter - b.toChapter)
  return next.length > MAX_SNAPSHOTS_KEPT ? next.slice(next.length - MAX_SNAPSHOTS_KEPT) : next
}

export function pickRecentSnapshots(list: readonly StateSnapshot[]): StateSnapshot[] {
  return list.slice(-MAX_SNAPSHOTS_IN_PROMPT)
}

export function formatSnapshotsForPrompt(list: readonly StateSnapshot[]): string {
  if (!list.length) return ''
  const blocks = list.map(s => `【第 ${s.fromChapter}-${s.toChapter} 章回顾】\n${s.summary}`)
  return `【前情滚动摘要（更早的剧情，别与之矛盾、也别重复讲）】\n${blocks.join('\n\n')}`
}
