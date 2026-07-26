import { describe, it, expect } from 'vitest'
import {
  isSnapshotDue,
  buildSnapshot,
  appendSnapshot,
  pickRecentSnapshots,
  formatSnapshotsForPrompt,
  SNAPSHOT_INTERVAL,
  MAX_SNAPSHOTS_IN_PROMPT,
  type StateSnapshot
} from './stateSnapshot'

/**
 * G7.8 滚动快照 / 百万字体检 C 的另一半。
 * 史官现在只看得到最近 3 章摘要——写到第 300 章时，第 200 章发生过什么完全在视野外，
 * 而 worldState 又是扁平覆盖式的（没有版本轴）。滚动快照给的是**有界的长程记忆**：
 * 每 5 章存一格，注入时只带最近 2 格，覆盖面从 3 章扩到 13 章而注入体积几乎不变。
 *
 * 刻意做成确定性拼接而不是模型再总结：省一次调用，也少一个失败模式
 * （模型压缩失败会让长程记忆整段消失，比摘要粗糙糟得多）。
 */

const ch = (index: number, title: string, summary: string) => ({ index, title, summary })

describe('isSnapshotDue', () => {
  it('每满 SNAPSHOT_INTERVAL 章存一格', () => {
    expect(isSnapshotDue(SNAPSHOT_INTERVAL)).toBe(true)
    expect(isSnapshotDue(SNAPSHOT_INTERVAL * 3)).toBe(true)
  })

  it('不到间隔不存', () => {
    expect(isSnapshotDue(1)).toBe(false)
    expect(isSnapshotDue(SNAPSHOT_INTERVAL - 1)).toBe(false)
    expect(isSnapshotDue(SNAPSHOT_INTERVAL + 1)).toBe(false)
  })

  it('章数为 0 时不存', () => {
    expect(isSnapshotDue(0)).toBe(false)
  })
})

describe('buildSnapshot', () => {
  const chapters = Array.from({ length: 7 }, (_, i) => ch(i, `第${i + 1}章`, `第${i + 1}章发生的事`))

  it('只收本格覆盖的那几章', () => {
    const snap = buildSnapshot(chapters, 5)
    expect(snap.fromChapter).toBe(1)
    expect(snap.toChapter).toBe(5)
    expect(snap.summary).toContain('第1章发生的事')
    expect(snap.summary).toContain('第5章发生的事')
    expect(snap.summary).not.toContain('第6章发生的事')
  })

  it('第二格接着上一格，不重叠', () => {
    const many = Array.from({ length: 12 }, (_, i) => ch(i, `第${i + 1}章`, `事件${i + 1}`))
    const second = buildSnapshot(many, 10)
    expect(second.fromChapter).toBe(6)
    expect(second.toChapter).toBe(10)
  })

  it('缺摘要的章不至于让整格塌掉', () => {
    const withHole = [ch(0, '一', ''), ch(1, '二', '有摘要'), ch(2, '三', ''), ch(3, '四', ''), ch(4, '五', '')]
    const snap = buildSnapshot(withHole, 5)
    expect(snap.summary).toContain('有摘要')
  })

  it('单格体积有上限，长摘要会被截', () => {
    const fat = Array.from({ length: 5 }, (_, i) => ch(i, `第${i + 1}章`, '很长'.repeat(400)))
    const snap = buildSnapshot(fat, 5)
    expect(snap.summary.length).toBeLessThanOrEqual(1200)
  })
})

describe('appendSnapshot', () => {
  const snap = (from: number, to: number): StateSnapshot => ({ fromChapter: from, toChapter: to, summary: `${from}-${to}` })

  it('按顺序追加', () => {
    const list = appendSnapshot([snap(1, 5)], snap(6, 10))
    expect(list.map(s => s.toChapter)).toEqual([5, 10])
  })

  it('同一格重复写入时替换而不是堆两份（续跑幂等）', () => {
    const list = appendSnapshot([snap(1, 5), snap(6, 10)], { fromChapter: 6, toChapter: 10, summary: '新版' })
    expect(list).toHaveLength(2)
    expect(list[1].summary).toBe('新版')
  })

  it('总量有上限，超出丢最早的（百万字不能无界堆）', () => {
    let list: StateSnapshot[] = []
    for (let i = 1; i <= 80; i++) list = appendSnapshot(list, snap((i - 1) * 5 + 1, i * 5))
    expect(list.length).toBeLessThanOrEqual(60)
    expect(list[list.length - 1].toChapter).toBe(400)
  })
})

describe('pickRecentSnapshots / formatSnapshotsForPrompt', () => {
  const list: StateSnapshot[] = [
    { fromChapter: 1, toChapter: 5, summary: '开局' },
    { fromChapter: 6, toChapter: 10, summary: '中段' },
    { fromChapter: 11, toChapter: 15, summary: '近段' }
  ]

  it('注入只带最近若干格', () => {
    const picked = pickRecentSnapshots(list)
    expect(picked).toHaveLength(MAX_SNAPSHOTS_IN_PROMPT)
    expect(picked[picked.length - 1].toChapter).toBe(15)
  })

  it('空快照返回空串，不往 prompt 里塞空标题', () => {
    expect(formatSnapshotsForPrompt([])).toBe('')
  })

  it('格式带章号区间，让史官知道这是哪一段的记忆', () => {
    const text = formatSnapshotsForPrompt(list.slice(-1))
    expect(text).toContain('11')
    expect(text).toContain('15')
    expect(text).toContain('近段')
  })
})
