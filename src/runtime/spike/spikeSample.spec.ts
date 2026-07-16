import { describe, expect, it } from 'vitest'
import {
  SPIKE_SAMPLE_BOOK,
  briefForbiddenMarkers,
  buildChapterCharacterBoundaries,
  buildRoleKnowledgePacket,
  detectKnowledgeLeaks,
  readerKnownFacts
} from './spikeSample'

describe('SPIKE_SAMPLE_BOOK', () => {
  it('固定五章覆盖五种风险场景且章节连续', () => {
    expect(SPIKE_SAMPLE_BOOK.chapters.map(chapter => chapter.index)).toEqual([1, 2, 3, 4, 5])
    expect(new Set(SPIKE_SAMPLE_BOOK.chapters.map(chapter => chapter.coverage)).size).toBe(5)
    for (const chapter of SPIKE_SAMPLE_BOOK.chapters) {
      expect(chapter.mustHappen.length).toBeGreaterThanOrEqual(4)
      expect(chapter.forbiddenFactIds.length).toBeGreaterThan(0)
      expect(chapter.endingState).not.toBe('')
      expect(chapter.hook).not.toBe('')
    }
  })

  it('所有重要终局均为锁定项', () => {
    expect(SPIKE_SAMPLE_BOOK.lockedEndings).toHaveLength(5)
    expect(SPIKE_SAMPLE_BOOK.lockedEndings.every(ending => ending.locked)).toBe(true)
    expect(SPIKE_SAMPLE_BOOK.lockedEndings.map(ending => ending.id)).toEqual([
      'main-ending', 'sister-ending', 'protagonist-ending', 'antagonist-ending', 'mystery-ending'
    ])
  })

  it('固定事实的能力解释随知识包传递且不可被审查临时改写', () => {
    const touchRule = SPIKE_SAMPLE_BOOK.factInterpretations.find(item => item.factId === 'touch-ability')
    const lin = buildRoleKnowledgePacket('lin-yan', 3)

    expect(touchRule?.locked).toBe(true)
    expect(touchRule?.text).toContain('连续时间片')
    expect(lin.knownFacts).toContain(touchRule?.text)
    expect(lin.knowledgeItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ ref: 'fact:touch-ability', kind: 'fact' }),
      expect.objectContaining({ ref: 'interpretation:touch-ability:1', kind: 'interpretation' }),
      expect.objectContaining({ ref: 'private-cue:3:lin-yan:1', kind: 'private-cue' })
    ]))
    expect(readerKnownFacts(3)).toContain(touchRule?.text)
  })

  it('角色知识包只包含本人稳定认知与本章私密提示', () => {
    const zhou = buildRoleKnowledgePacket('zhou-mi', 2)

    expect(zhou.knownFacts.some(fact => fact.includes('无姓名'))).toBe(true)
    expect(zhou.privateCues).toContain('他查到记录被访问过十三次，但此时只愿透露“多次”。')
    expect(zhou.knownFacts.join('\n')).not.toContain('活体锚')
    expect(zhou.knownFacts.join('\n')).not.toContain('缓冲日')
  })

  it('章级角色边界由知识包与不透明禁揭标记确定生成', () => {
    const [boundary] = buildChapterCharacterBoundaries(1)

    expect(boundary.knows).toContain('林晚留下的旧钥匙每天清晨都会重新长出薄锈。')
    expect(boundary.knows).toContain('他记得昨夜亲手除锈并拍过照片。')
    expect(boundary.mustNotAssume.some(item => item.startsWith('LOCKED_FACT_'))).toBe(true)
    expect(JSON.stringify(boundary)).not.toContain('活体锚')
    expect(JSON.stringify(boundary)).not.toContain('缓冲日')
  })

  it('程序能拦截角色提前说出未授权真相', () => {
    expect(detectKnowledgeLeaks('林晚被固定在回声井底充当活体锚。', 'zhou-mi', 2)).toEqual([
      { factId: 'living-anchor', marker: '回声井底' },
      { factId: 'living-anchor', marker: '活体锚' }
    ])
    expect(detectKnowledgeLeaks('警方内网有一条无名记录。', 'zhou-mi', 2)).toEqual([])
  })

  it('读者知识按章节递增但不会提前包含终局机制', () => {
    const chapterOne = readerKnownFacts(1).join('\n')
    const chapterFive = readerKnownFacts(5).join('\n')

    expect(chapterOne).not.toContain('第十三天交接')
    expect(chapterFive).toContain('第十三天交接')
    expect(chapterFive).not.toContain('缓冲日')
    expect(chapterFive).not.toContain('活体锚')
  })

  it('Brief 门禁按章节隐藏未来角色与事实标记', () => {
    const chapterOne = briefForbiddenMarkers(1)
    const chapterThree = briefForbiddenMarkers(3)

    expect(chapterOne).toEqual(expect.arrayContaining(['周弥', '陈叔', '封闭站台', '监控异常', '机制标记', '材质异常']))
    expect(chapterThree).not.toContain('周弥')
    expect(chapterThree).not.toContain('封闭站台')
    expect(chapterThree).toContain('顾泊川')
  })

  it('拒绝为不在场角色构造本章知识包', () => {
    expect(() => buildRoleKnowledgePacket('gu-bochuan', 2)).toThrow('not a participant')
  })

  it('key-truth 携带材质顶撞标记，且标记不含允许的铜色表层描写', () => {
    const fact = SPIKE_SAMPLE_BOOK.facts.find(item => item.id === 'key-truth')!
    expect(fact.contradictionMarkers).toEqual(expect.arrayContaining(['铜钥匙', '黄铜', '铜制', '铜质', '未氧化的铜']))
    expect(fact.contradictionMarkers).not.toContain('铜色')
  })
})
