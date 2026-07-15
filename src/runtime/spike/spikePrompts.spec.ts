import { describe, expect, it } from 'vitest'
import type { TaskRequestContext } from '@/runtime/subagents/types'
import {
  buildBriefRequest,
  buildDraftRequest,
  buildRoleSimulationRequest,
  type SpikePriorChapter
} from './spikePrompts'
import { SPIKE_SAMPLE_BOOK } from './spikeSample'
import type { ChapterBriefArtifact, RoleSimulationArtifact } from './spikeStageSchemas'

const primary: TaskRequestContext = {
  attemptId: 'a1',
  attemptIndex: 0,
  plan: { modelRole: 'planner', kind: 'primary' },
  validationErrors: []
}

describe('spike prompt isolation', () => {
  it('角色侍从看不到终局、隐藏真相、未来章和其他角色私念', () => {
    const prompt = buildRoleSimulationRequest(3, 'zhou-mi', primary).messages[0].content

    for (const ending of SPIKE_SAMPLE_BOOK.lockedEndings) expect(prompt).not.toContain(ending.text)
    for (const fact of SPIKE_SAMPLE_BOOK.facts.filter(item => item.earliestReaderChapter === null)) {
      expect(prompt).not.toContain(fact.text)
    }
    expect(prompt).not.toContain('林砚不会向陈叔说明触物影像')
    expect(prompt).not.toContain('第十三天交接')
    expect(prompt).not.toContain('遗失物主人')
  })

  it('谋篇师能看到锁定终局并被要求逐项保留禁揭 fact id', () => {
    const prompt = buildBriefRequest(1, [], primary).messages[0].content
    expect(prompt).toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
    expect(prompt).toContain('forgetting-office')
    expect(prompt).toContain('forbiddenFacts 只能逐项原样填写')
  })

  it('史官只看到不透明禁揭标识，不看到锁定真相正文', () => {
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      globalPosition: '开篇',
      objective: '立证',
      openingState: '清晨',
      endingState: '出门',
      mustHappen: ['钥匙生锈'],
      forbiddenFacts: ['forgetting-office', 'living-anchor'],
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['钥匙'], mustNotAssume: ['真相'] }],
      foreshadowActions: [],
      hook: '照片空位'
    }
    const role: RoleSimulationArtifact = {
      chapterIndex: 1,
      roleId: 'lin-yan',
      immediateGoal: '找证据',
      emotion: '警惕',
      knownFactsUsed: ['钥匙生锈'],
      unknownsPreserved: ['原因'],
      actions: [{ action: '拍照', motive: '留证', trigger: '锈迹', expectedConsequence: '可复查' }],
      unacceptableActions: ['凭空猜中真相'],
      dialogueIntent: '确认事实'
    }
    const prior: SpikePriorChapter[] = []
    const prompt = buildDraftRequest(1, brief, [role], prior, primary).messages[0].content

    expect(prompt).toContain('LOCKED_FACT_')
    expect(prompt).not.toContain('forgetting-office')
    expect(prompt).not.toContain('living-anchor')
    expect(prompt).not.toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
  })

  it('修复尝试携带校验错误和上次原文且限制内部传输重试', () => {
    const repaired = buildRoleSimulationRequest(2, 'lin-yan', {
      ...primary,
      attemptIndex: 1,
      plan: { modelRole: 'planner', kind: 'repair' },
      previousFailureKind: 'semantic',
      previousRaw: '{"roleId":"lin-yan"}',
      validationErrors: ['$.actions: 不得为空']
    })

    expect(repaired.transportRetries).toBe(1)
    expect(repaired.messages[0].content).toContain('$.actions: 不得为空')
    expect(repaired.messages[0].content).toContain('{"roleId":"lin-yan"}')
  })
})
