import { describe, expect, it } from 'vitest'
import { inspectSpikeChapter } from './spikeMechanicalReview'

function prose(paragraphs = 30): string {
  return Array.from({ length: paragraphs }, (_, index) => (
    `林砚把第${index + 1}片薄锈扫进纸袋。窗外的早点摊刚掀开蒸笼，他记下时间。\n\n` +
    `第${index + 1}枚标签贴在钥匙齿旁。他没有急着下结论，只记下潮气的位置和颜色。`
  )).join('\n\n')
}

describe('inspectSpikeChapter', () => {
  it('接受长度、标题、短段落和知识边界正常的章节', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: prose(),
        summary: '林砚确认钥匙重新生锈。',
        changes: ['留下锈样']
      },
      prior: []
    })

    expect(result.approved).toBe(true)
    expect(result.stats.characters).toBeGreaterThan(1_500)
    expect(result.stats.shortParagraphRatio).toBe(1)
  })

  it('拦截泄密、计算机比喻、重复段落和过短正文', () => {
    const duplicated = '这是一段足够长并且会被完整复制的正文证据，用于验证重复段落门禁。'
    const result = inspectSpikeChapter({
      chapterIndex: 3,
      text: {
        chapterIndex: 3,
        title: '没有编号的站台',
        chapter: `${duplicated}\n\n${duplicated}\n\n他像处理器一样精确计算。回声井底藏着活体锚。`,
        summary: '提前揭底。',
        changes: ['错误']
      },
      prior: []
    })

    expect(result.approved).toBe(false)
    expect(result.findings.map(item => item.code)).toEqual(expect.arrayContaining([
      'TOO_SHORT', 'DUPLICATE_PARAGRAPH', 'COMPUTER_METAPHOR', 'KNOWLEDGE_LEAK'
    ]))
  })

  it('识别标题重复与机械复述上一章结尾', () => {
    const tail = '卷帘门落到一半，站台外的脚步同时停住，广播里传来遗失物主人的通知。'
    const result = inspectSpikeChapter({
      chapterIndex: 2,
      text: {
        chapterIndex: 2,
        title: '第二只早餐碗',
        chapter: `${tail}\n\n${prose()}`,
        summary: '承接。',
        changes: ['无']
      },
      prior: [{ index: 1, title: '第二只早餐碗', summary: '前章', endingState: '停住', tail }]
    })

    expect(result.findings.map(item => item.code)).toEqual(expect.arrayContaining([
      'DUPLICATE_TITLE', 'REPEATED_PREVIOUS_ENDING'
    ]))
  })

  it('拦截超过六句的普通说明长段但仍保留全章内容', () => {
    const longParagraph = Array.from({ length: 7 }, (_, index) => (
      `第${index + 1}次观察里，林砚沿着钥匙齿槽记录锈层方向和颜色变化，没有增加新的剧情事实`
    )).join('。') + '。'
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: `${longParagraph}\n\n${prose()}`,
        summary: '林砚记录锈层。',
        changes: ['保存观察记录']
      },
      prior: []
    })

    expect(result.approved).toBe(false)
    expect(result.findings.map(item => item.code)).toContain('OVERLONG_EXPOSITION_PARAGRAPH')
  })
})
