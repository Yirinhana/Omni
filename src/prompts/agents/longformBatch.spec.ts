import { describe, it, expect } from 'vitest'
import { buildVolumeChapterExpansionUserPrompt } from './longform'

/**
 * 分批展开的 prompt 契约（不锁措辞，只锁结构性事实）。
 * 若 batchBlock 被误删，每批都会按整卷章数输出 → 合并后静默产生重复章，
 * 而覆盖率断言只看总数、抓不到。这道锁就是防这个。
 */

const base = {
  bookTitle: '测试书',
  volumeAllOutlines: '第1卷…',
  volumeIndex: 0,
  volumeChaptersTarget: 100,
  volumeOpening: '开篇',
  volumeMidpoint: '中转',
  volumeClimax: '高潮',
  volumeHookToNext: '卷末钩子',
  keyCharacters: '甲、乙',
  keyConflicts: '争夺',
  previousVolumeEnding: '上一卷末章：主角坠崖',
  bible: '设定'
}

describe('卷章纲展开 prompt · 分批', () => {
  it('不分批时要求整卷章数', () => {
    const p = buildVolumeChapterExpansionUserPrompt(base)
    expect(p).toContain('100 章细纲')
  })

  it('分批时只要求本批章数，并声明卷内区间', () => {
    const p = buildVolumeChapterExpansionUserPrompt({ ...base, batch: { from: 26, to: 50 } })
    expect(p).toContain('25 章细纲')
    expect(p).toContain('26')
    expect(p).toContain('50')
  })

  it('非首批不注入上一卷末章（该承接的是本卷上一批）', () => {
    const p = buildVolumeChapterExpansionUserPrompt({ ...base, batch: { from: 26, to: 50 } })
    expect(p).not.toContain('主角坠崖')
  })

  it('首批仍注入上一卷末章', () => {
    const p = buildVolumeChapterExpansionUserPrompt({ ...base, batch: { from: 1, to: 25 } })
    expect(p).toContain('主角坠崖')
  })

  it('已展开章节摘要作为承接材料进 prompt', () => {
    const p = buildVolumeChapterExpansionUserPrompt({
      ...base,
      batch: { from: 26, to: 50, priorSummaries: '第25章《断崖》：主角坠落' }
    })
    expect(p).toContain('第25章《断崖》：主角坠落')
  })
})
