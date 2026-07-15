import { describe, expect, it } from 'vitest'
import type { TaskExecutionResult } from '@/runtime/subagents/types'
import type { ChapterDagReport } from './chapterSpikeDag'
import type { SpikeBookAssets, SpikeChapterRunResult } from './spikeChapterRunner'
import { runSpikeExperiment } from './spikeExperimentRunner'
import { SpikeBookCommitStore, type SpikeFileStorage } from './spikeBookCommitStore'

class MemoryFiles implements SpikeFileStorage {
  readonly data = new Map<string, string>()
  async read(path: string) { return this.data.get(path) ?? null }
  async write(path: string, content: string) { this.data.set(path, content) }
}

function dagReport(chapterIndex: number): ChapterDagReport {
  return {
    status: 'completed',
    artifacts: {},
    stages: [{
      id: 'brief', label: '谋篇', dependencies: [], status: 'completed',
      attemptCount: 1, structuredTaskCount: 1, firstPassSuccessCount: 1,
      inputTokens: 10, outputTokens: 5, firstTokenMs: 20 + chapterIndex,
      durationMs: 100, criticalPathMs: 100
    }],
    totals: {
      stages: 1,
      completedStages: 1,
      failedStages: 0,
      skippedStages: 0,
      attemptCount: 1,
      structuredTaskCount: 1,
      firstPassSuccessCount: 1,
      syntaxRepairCount: 0,
      semanticRetryCount: 0,
      fallbackCount: 0,
      inputTokens: 10,
      outputTokens: 5,
      costCny: 0.01,
      totalDurationMs: 100,
      criticalPathMs: 100
    }
  }
}

describe('runSpikeExperiment', () => {
  it('顺序执行样本、持续写入 JSON/Markdown 报告并汇总可靠性指标', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<SpikeBookAssets>(files)
    const seen: number[] = []
    const snapshots: number[] = []
    const fakeRunChapter = async (options: { chapterIndex: number }): Promise<SpikeChapterRunResult> => {
      seen.push(options.chapterIndex)
      return { chapterIndex: options.chapterIndex, report: dagReport(options.chapterIndex), taskLedgers: {} }
    }

    const report = await runSpikeExperiment({
      identity: {
        bookId: 'slice-05-run-1', runId: 'run-1', batchId: 'batch-1',
        taskVersion: 1, lockVersion: 1, instructionVersion: 1
      },
      runtime: { execute: async () => { throw new Error('unused') } },
      store,
      files,
      chapterIndices: [1, 2],
      costAccounting: { kind: 'estimated-rates', note: '测试单价' },
      onReport: snapshot => snapshots.push(snapshot.summary.completedChapters),
      runChapter: fakeRunChapter as typeof import('./spikeChapterRunner').runSpikeChapter,
      now: () => '2026-07-15T08:00:00.000Z'
    })

    expect(seen).toEqual([1, 2])
    expect(report.status).toBe('completed')
    expect(report.summary.completedChapters).toBe(2)
    expect(report.summary.firstPassSuccessRate).toBe(1)
    expect(report.summary.inputTokens).toBe(20)
    expect(report.summary.costCny).toBeCloseTo(0.02)
    expect(report.summary.averageFirstTokenMs).toBe(22)
    expect(snapshots).toEqual([0, 1, 2, 2])
    expect(files.data.get('novgen_spike/runs/run-1/report.json')).toContain('real-model-risk-spike')
    expect(files.data.get('novgen_spike/runs/run-1/report.md')).toContain('人工阅读样本裁决')
  })

  it('取消信号在章节边界停止后续执行并留下可恢复报告', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<SpikeBookAssets>(files)
    const controller = new AbortController()
    const fakeRunChapter = async (options: { chapterIndex: number }): Promise<SpikeChapterRunResult> => {
      controller.abort()
      return { chapterIndex: options.chapterIndex, report: dagReport(options.chapterIndex), taskLedgers: {} }
    }

    const report = await runSpikeExperiment({
      identity: {
        bookId: 'slice-05-run-2', runId: 'run-2', batchId: 'batch-2',
        taskVersion: 1, lockVersion: 1, instructionVersion: 1
      },
      runtime: { execute: async () => { throw new Error('unused') } },
      store,
      files,
      chapterIndices: [1, 2],
      signal: controller.signal,
      runChapter: fakeRunChapter as typeof import('./spikeChapterRunner').runSpikeChapter
    })

    expect(report.status).toBe('cancelled')
    expect(report.chapters).toHaveLength(1)
    expect(files.data.get('novgen_spike/runs/run-2/report.json')).toContain('cancelled')
  })

  it('从失败任务账本汇总重试、fallback、token 与首字延迟', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<SpikeBookAssets>(files)
    const failedReport = dagReport(1)
    failedReport.status = 'failed'
    failedReport.stages[0] = {
      ...failedReport.stages[0],
      status: 'failed',
      error: 'all attempts failed'
    }
    const draftLedger: TaskExecutionResult<unknown> = {
      task: {
        taskId: 'chapter-1-draft', runId: 'run-3', taskVersion: 1,
        bookId: 'slice-05-run-3', batchId: 'batch-3', chapterIndex: 1,
        phase: 'draft', objective: '生成初稿', artifactRefs: [], constraints: [],
        toolGrant: [], modelRole: 'chronicler', createdAt: '2026-07-15T08:00:00.000Z'
      },
      status: 'failed',
      attempts: [
        {
          attemptId: 'a1', modelRole: 'chronicler', kind: 'primary',
          startedAt: '', finishedAt: '', durationMs: 10, firstTokenMs: 40,
          outcome: 'invalid-result', failureKind: 'semantic', validationErrors: ['过短'],
          repairCount: 0, retryCount: 0, usage: { prompt_tokens: 10, completion_tokens: 5 }, rawRef: 'r1'
        },
        {
          attemptId: 'a2', modelRole: 'chronicler', kind: 'repair',
          startedAt: '', finishedAt: '', durationMs: 10, firstTokenMs: 50,
          outcome: 'invalid-result', failureKind: 'semantic', validationErrors: ['仍过短'],
          repairCount: 0, retryCount: 1, usage: { prompt_tokens: 11, completion_tokens: 6 }, rawRef: 'r2'
        },
        {
          attemptId: 'a3', modelRole: 'editor', kind: 'fallback',
          startedAt: '', finishedAt: '', durationMs: 10, firstTokenMs: 60,
          outcome: 'invalid-result', failureKind: 'semantic', validationErrors: ['仍过短'],
          repairCount: 0, retryCount: 2, usage: { prompt_tokens: 12, completion_tokens: 7 }, rawRef: 'r3'
        }
      ],
      validationErrors: ['仍过短'],
      error: 'all attempts failed'
    }

    const report = await runSpikeExperiment({
      identity: {
        bookId: 'slice-05-run-3', runId: 'run-3', batchId: 'batch-3',
        taskVersion: 1, lockVersion: 1, instructionVersion: 1
      },
      runtime: { execute: async () => { throw new Error('unused') } },
      store,
      files,
      chapterIndices: [1],
      runChapter: (async () => ({
        chapterIndex: 1,
        report: failedReport,
        taskLedgers: { draft: draftLedger }
      })) as typeof import('./spikeChapterRunner').runSpikeChapter
    })

    expect(report.status).toBe('failed')
    expect(report.summary.structuredTasks).toBe(1)
    expect(report.summary.firstPassSuccessRate).toBe(0)
    expect(report.summary.semanticRetryRate).toBe(1)
    expect(report.summary.fallbackCount).toBe(1)
    expect(report.summary.inputTokens).toBe(33)
    expect(report.summary.outputTokens).toBe(18)
    expect(report.summary.averageFirstTokenMs).toBe(40)
  })
})
