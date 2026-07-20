import { describe, expect, it } from 'vitest'
import { createSpikeEditedChapterValidator, createSpikeRevisionValidator, terminalHardGateFindings } from './spikeRevisionValidator'
import { requireChapter } from './spikeSample'
import type { SpikeMechanicalArtifact } from './spikePrompts'
import type { ReviewMergeArtifact, RevisionTextArtifact } from './spikeStageSchemas'

function actionProse(paragraphs = 100): string {
  return Array.from({ length: paragraphs }, (_, index) => (
    `林砚沿第${index + 1}级台阶俯身前进，周弥守住身后，陈叔借墙面标记确认检修通道仍通向停车场。`
  )).join('\n\n')
}

function decision(code?: string): ReviewMergeArtifact {
  return {
    chapterIndex: 4,
    approved: !code,
    summary: code ? '砚秋要求压缩行动章' : '特殊行动场景允许必要篇幅',
    requiredRevisions: code ? [{
      code,
      target: '完整正文',
      evidence: '当前正文超出本章目标',
      instruction: '删除重复解释并收紧动作'
    }] : [],
    retainedStrengths: ['行动链完整']
  }
}

function artifact(code?: string, extra = ''): RevisionTextArtifact {
  const chapter = requireChapter(4)
  return {
    chapterIndex: chapter.index,
    title: chapter.title,
    chapter: `${actionProse()}${extra}`,
    summary: '众人从旧客运站撤离。',
    changes: ['完成关键行动'],
    claims: [],
    revisionReceipts: code ? [{
      code,
      applied: true,
      evidence: '已压缩重复动作'
    }] : []
  }
}

describe('createSpikeRevisionValidator', () => {
  it('校书校验只硬拒造假/泄露类；文风类交汇合裁决处理（收敛性契约）', () => {
    const short = createSpikeEditedChapterValidator(1, [])({
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      chapter: '这不是自然锈蚀，而是人为痕迹。他的动作程序般准确。清晨六点十二分，他看了三秒。',
      summary: '错误短稿。',
      changes: ['无'],
      claims: []
    })
    expect(short.ok).toBe(false)
    if (!short.ok) {
      const messages = short.issues.map(item => item.message).join('\n')
      expect(messages).toContain('正文不得少于')
      expect(messages).not.toContain('AI_CONTRAST_FRAME')
      expect(messages).not.toContain('UNSUPPORTED_PRECISION')
    }

    const leak = createSpikeEditedChapterValidator(1, [])({
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      chapter: `${actionProse(60)}\n\n他忽然明白了回声井底藏着活体锚。`,
      summary: '泄密稿。',
      changes: ['错误'],
      claims: []
    })
    expect(leak.ok).toBe(false)
    if (!leak.ok) {
      expect(leak.issues.map(item => item.message).join('\n')).toContain('KNOWLEDGE_LEAK')
    }
  })

  it('只在砚秋明确要求压缩时把第四章 3920 字符上限设为硬契约', () => {
    const allowed = createSpikeRevisionValidator(4, decision(), [])(artifact())
    const rejected = createSpikeRevisionValidator(
      4,
      decision('CHAPTER_LENGTH_OVER_BUDGET'),
      []
    )(artifact('CHAPTER_LENGTH_OVER_BUDGET'))

    expect(allowed.ok).toBe(true)
    expect(rejected.ok).toBe(false)
    if (!rejected.ok) {
      expect(rejected.issues).toContainEqual(expect.objectContaining({
        message: expect.stringContaining('必须不超过 3920 字符')
      }))
    }
  })

  it('返修稿的文风类高危不再整件否决（改由汇合裁决驱动定向返修）', () => {
    const result = createSpikeRevisionValidator(4, decision(), [])(
      artifact(undefined, '\n\n前面出现了光。不是灯光，是月光。')
    )
    expect(result.ok).toBe(true)
  })

  it('返修稿仍硬拒造假/泄露类高危', () => {
    const result = createSpikeRevisionValidator(4, decision(), [])(
      artifact(undefined, '\n\n他忽然明白，回声井底藏着活体锚。')
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues.map(item => item.message).join('\n')).toContain('KNOWLEDGE_LEAK')
    }
  })

  it('校书稿的跨段禁句不再整件否决（改由汇合裁决驱动定向返修）', () => {
    const chapter = requireChapter(4)
    const result = createSpikeEditedChapterValidator(4, [])({
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: `${actionProse()}\n\n不是因为他需要提醒自己什么。而是照片能够成为物证。`,
      summary: '众人从旧客运站撤离。',
      changes: ['修订语言'],
      claims: []
    })

    expect(result.ok).toBe(true)
  })
})

describe('terminalHardGateFindings', () => {
  function mechanical(findings: SpikeMechanicalArtifact['findings']): SpikeMechanicalArtifact {
    return {
      approved: findings.length === 0,
      findings,
      stats: { characters: 2300, paragraphs: 36, shortParagraphRatio: 0.5, duplicateParagraphs: 0 }
    }
  }

  it('只命中 severity 达 blocker/high 且属硬闸 code 的 finding', () => {
    const result = terminalHardGateFindings(mechanical([
      { severity: 'high', code: 'AI_CONTRAST_FRAME', evidence: '不是影子，而是守夜人', message: '否定纠正句式', fix: '直接陈述' },
      { severity: 'medium', code: 'AI_CONTRAST_FRAME', evidence: '中危同码', message: '否定纠正句式', fix: '直接陈述' },
      { severity: 'high', code: 'TOO_LONG', evidence: '全文超长', message: '超长', fix: '压缩' },
      { severity: 'blocker', code: 'KNOWLEDGE_LEAK', evidence: '活体锚', message: '泄密', fix: '删除' }
    ]))

    expect(result.map(item => item.code)).toEqual(['AI_CONTRAST_FRAME', 'KNOWLEDGE_LEAK'])
  })

  it('无硬闸命中时返回空数组（清污回路不启动）', () => {
    expect(terminalHardGateFindings(mechanical([
      { severity: 'high', code: 'SHORT_PARAGRAPH_RATIO', evidence: '短段偏多', message: '节奏', fix: '合并' }
    ]))).toEqual([])
    expect(terminalHardGateFindings(mechanical([]))).toEqual([])
  })
})
