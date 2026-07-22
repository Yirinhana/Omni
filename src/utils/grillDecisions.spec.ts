import { describe, expect, it } from 'vitest'
import { fingerprintDecisionArtifact, formatAuthorDecisionGate, hasPendingAuthorDecisions, resolveDecisionGate } from './grillDecisions'
import type { AuthorDecision } from './grillLoop'

const decision: AuthorDecision = {
  id: 'decision-1',
  category: 'major-branch',
  question: '主角是否亲手公开师门罪证？',
  options: [
    { label: '公开罪证', tradeoff: '失去师门庇护，但完成价值观转变' },
    { label: '私下清算', tradeoff: '保住关系，却削弱公开决裂的高潮' }
  ],
  recommendedOption: '公开罪证',
  reason: '当前结局已经建立在主角承担公开代价之上'
}

describe('grill decision gate', () => {
  it('有问题且未决议时才算待决', () => {
    expect(hasPendingAuthorDecisions({ authorDecisions: [decision] })).toBe(true)
    expect(hasPendingAuthorDecisions({ authorDecisions: [decision], decisionResolution: { mode: 'recommended', at: 'now' } })).toBe(false)
    expect(hasPendingAuthorDecisions({ authorDecisions: [] })).toBe(false)
  })

  it('自定义方案必须检测到工件真实变化，推荐方案可直接确认', () => {
    const before = fingerprintDecisionArtifact({ ending: 'A' })
    const after = fingerprintDecisionArtifact({ ending: 'B' })
    const report = { authorDecisions: [decision], artifactFingerprint: before }
    expect(resolveDecisionGate(report, 'user-edited', before).error).toContain('还没有检测到')
    expect(resolveDecisionGate(report, 'user-edited', after, '2026-07-23T00:00:00.000Z')).toEqual({
      ok: true,
      resolution: { mode: 'user-edited', at: '2026-07-23T00:00:00.000Z' }
    })
    expect(resolveDecisionGate(report, 'recommended').ok).toBe(true)
  })

  it('一次性格式化问题、互斥方案与暂定推荐', () => {
    const text = formatAuthorDecisionGate([decision])
    expect(text).toContain('需要你定夺的 1 项')
    expect(text).toContain('【暂定推荐】公开罪证')
    expect(text).toContain('私下清算')
    expect(text).toContain('当前结局已经建立')
  })
})
