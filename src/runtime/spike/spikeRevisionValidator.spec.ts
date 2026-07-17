import { describe, expect, it } from 'vitest'
import { createSpikeEditedChapterValidator, createSpikeRevisionValidator } from './spikeRevisionValidator'
import { requireChapter } from './spikeSample'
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
  it('校书稿过短时仍一次汇总其余确定性高危问题', () => {
    const result = createSpikeEditedChapterValidator(1, [])({
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      chapter: '这不是自然锈蚀，而是人为痕迹。他的动作程序般准确。清晨六点十二分，他看了三秒。',
      summary: '错误短稿。',
      changes: ['无'],
      claims: []
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      const messages = result.issues.map(item => item.message).join('\n')
      expect(messages).toContain('正文不得少于')
      expect(messages).toContain('AI_CONTRAST_FRAME')
      expect(messages).toContain('COMPUTER_METAPHOR')
      expect(messages).toContain('UNSUPPORTED_PRECISION')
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

  it('在返修任务内部拒绝新引入的机械高危句式', () => {
    const result = createSpikeRevisionValidator(4, decision(), [])(
      artifact(undefined, '\n\n前面出现了光。不是灯光，是月光。')
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        message: expect.stringContaining('AI_CONTRAST_FRAME')
      }))
    }
  })

  it('校书稿也必须在任务内部清除跨段禁句', () => {
    const chapter = requireChapter(4)
    const result = createSpikeEditedChapterValidator(4, [])({
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: `${actionProse()}\n\n不是因为他需要提醒自己什么。而是照片能够成为物证。`,
      summary: '众人从旧客运站撤离。',
      changes: ['修订语言'],
      claims: []
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        message: expect.stringContaining('AI_CONTRAST_FRAME')
      }))
    }
  })
})
