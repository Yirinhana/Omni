import { describe, expect, it } from 'vitest'
import {
  createChapterSpikeDag,
  executeChapterDag,
  type ChapterSpikeWorkers,
  type SpikeStageOutput
} from './chapterSpikeDag'

function output(artifact: unknown, inputTokens = 0): SpikeStageOutput {
  return { artifact, telemetry: { inputTokens, outputTokens: 2, attemptCount: 1 } }
}

function deferred() {
  let resolve!: (value: SpikeStageOutput) => void
  const promise = new Promise<SpikeStageOutput>(r => { resolve = r })
  return { promise, resolve }
}

function workers(overrides: Partial<ChapterSpikeWorkers> = {}): ChapterSpikeWorkers {
  const immediate = async () => output('ok', 1)
  return {
    brief: immediate,
    preflight: immediate,
    briefRevision: immediate,
    preflightRecheck: immediate,
    preflightArbitration: immediate,
    briefFinalRevision: immediate,
    preflightFinalRecheck: immediate,
    preflightFinalArbitration: immediate,
    preflightTerminalRevision: immediate,
    preflightGate: immediate,
    role: async roleId => output(roleId, 1),
    draft: immediate,
    mechanical: immediate,
    edit: immediate,
    continuity: immediate,
    supervision: immediate,
    reader: immediate,
    grounding: immediate,
    groundingReconcile: immediate,
    mergeReviews: immediate,
    reviewDecisionVerification: immediate,
    reviewDecisionReconciliation: immediate,
    revision: immediate,
    revisionMechanical: immediate,
    revisionVerification: immediate,
    revisionComplianceRepair: immediate,
    finalMechanical: immediate,
    finalContinuity: immediate,
    finalSupervision: immediate,
    finalReader: immediate,
    finalGrounding: immediate,
    finalGroundingReconcile: immediate,
    finalMergeReviews: immediate,
    finalDecisionVerification: immediate,
    finalDecisionReconciliation: immediate,
    secondRevision: immediate,
    secondRevisionMechanical: immediate,
    secondRevisionVerification: immediate,
    secondRevisionComplianceRepair: immediate,
    lastMechanical: immediate,
    lastContinuity: immediate,
    lastSupervision: immediate,
    lastReader: immediate,
    lastGrounding: immediate,
    lastGroundingReconcile: immediate,
    lastMergeReviews: immediate,
    terminalRevision: immediate,
    terminalMechanical: immediate,
    terminalStyleRepair: immediate,
    terminalVerification: immediate,
    terminalGrounding: immediate,
    terminalGroundingReconcile: immediate,
    terminalClaimRepair: immediate,
    terminalClaimRecheck: immediate,
    qualityGate: immediate,
    commit: immediate,
    ...overrides
  }
}

async function waitFor(check: () => boolean) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  throw new Error('condition was not reached')
}

describe('chapter spike DAG', () => {
  it('并行执行角色推演，并在汇合后才写初稿', async () => {
    const gates = new Map(['hero', 'rival'].map(role => [role, deferred()]))
    const entered: string[] = []
    let draftStarted = false
    const dag = createChapterSpikeDag(['hero', 'rival'], workers({
      role: async roleId => {
        entered.push(roleId)
        return gates.get(roleId)!.promise
      },
      draft: async context => {
        draftStarted = true
        return output([context.get('role-hero'), context.get('role-rival')])
      }
    }))

    const running = executeChapterDag(dag, { maxConcurrency: 4 })
    await waitFor(() => entered.length === 2)
    expect(draftStarted).toBe(false)
    gates.get('hero')!.resolve(output('hero-view'))
    await Promise.resolve()
    expect(draftStarted).toBe(false)
    gates.get('rival')!.resolve(output('rival-view'))

    const report = await running
    expect(report.status).toBe('completed')
    expect(report.artifacts.draft).toEqual(['hero-view', 'rival-view'])
  })

  it('语言修订后并行执行连续性、全局监制、试读与事实来源审查', async () => {
    const continuity = deferred()
    const supervision = deferred()
    const reader = deferred()
    const grounding = deferred()
    const entered: string[] = []
    const dag = createChapterSpikeDag([], workers({
      continuity: async () => {
        entered.push('continuity')
        return continuity.promise
      },
      supervision: async () => {
        entered.push('supervision')
        return supervision.promise
      },
      reader: async () => {
        entered.push('reader')
        return reader.promise
      },
      grounding: async () => {
        entered.push('grounding')
        return grounding.promise
      }
    }))

    const running = executeChapterDag(dag, { maxConcurrency: 4 })
    await waitFor(() => entered.length === 4)
    continuity.resolve(output('continuity-ok'))
    supervision.resolve(output('supervision-ok'))
    reader.resolve(output('reader-ok'))
    grounding.resolve(output('grounding-ok'))

    const report = await running
    expect(report.status).toBe('completed')
    const merge = report.stages.find(stage => stage.id === 'review-merge')
    expect(merge?.status).toBe('completed')
    expect(merge?.dependencies).toEqual(['continuity', 'supervision', 'reader', 'grounding-reconcile'])
    expect(report.stages.find(stage => stage.id === 'grounding-reconcile')?.dependencies).toEqual(['grounding'])
  })

  it('上游失败时跳过所有依赖阶段并保留独立失败记录', async () => {
    let roleCalled = false
    const dag = createChapterSpikeDag(['hero'], workers({
      preflight: async () => { throw new Error('终局簿缺失') },
      role: async () => {
        roleCalled = true
        return output('should-not-run')
      }
    }))

    const report = await executeChapterDag(dag)

    expect(report.status).toBe('failed')
    expect(report.stages.find(stage => stage.id === 'preflight')?.status).toBe('failed')
    expect(report.stages.find(stage => stage.id === 'role-hero')?.status).toBe('skipped')
    expect(report.stages.find(stage => stage.id === 'commit')?.status).toBe('skipped')
    expect(roleCalled).toBe(false)
  })

  it('汇总 token、尝试数和结构化可靠性指标', async () => {
    const dag = createChapterSpikeDag([], workers({
      brief: async () => ({
        artifact: 'brief',
        telemetry: {
          attemptCount: 2,
          structuredTaskCount: 1,
          firstPassSuccessCount: 0,
          semanticRetryCount: 1,
          fallbackCount: 1,
          inputTokens: 20,
          outputTokens: 10,
          costCny: 0.03
        }
      })
    }))

    const report = await executeChapterDag(dag)

    expect(report.totals.stages).toBe(55)
    expect(report.totals.attemptCount).toBe(56)
    expect(report.totals.structuredTaskCount).toBe(1)
    expect(report.totals.firstPassSuccessCount).toBe(0)
    expect(report.totals.semanticRetryCount).toBe(1)
    expect(report.totals.fallbackCount).toBe(1)
    expect(report.totals.inputTokens).toBe(74)
    expect(report.totals.outputTokens).toBe(118)
    expect(report.totals.costCny).toBeCloseTo(0.03)
  })

  it('拒绝缺失依赖与循环依赖', async () => {
    await expect(executeChapterDag([
      { id: 'a', label: 'A', dependencies: ['missing'], run: async () => output('a') }
    ])).rejects.toThrow('missing')

    await expect(executeChapterDag([
      { id: 'a', label: 'A', dependencies: ['b'], run: async () => output('a') },
      { id: 'b', label: 'B', dependencies: ['a'], run: async () => output('b') }
    ])).rejects.toThrow('cycle')
  })
})
