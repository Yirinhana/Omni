import { describe, expect, it } from 'vitest'
import {
  analyzeStyleFingerprint,
  attachSkillRegressionAlerts,
  buildSkillReport,
  createSkillTelemetry,
  detectSkillRegressions,
  formatSkillReportSummary,
  normalizeSkillTelemetry,
  parseSkillReportIndex,
  recordProgramGate,
  recordReaderReview,
  upsertSkillReportIndex,
  type SkillReportIndexEntry
} from './skillReport'

function chapter(paragraphs: string[]) {
  return { content: paragraphs.join('\n') }
}

describe('analyzeStyleFingerprint', () => {
  it('按全量画像口径计算句长、段长、对白与分隔符', () => {
    const report = analyzeStyleFingerprint([
      chapter(['“这是一段长度适中的人物对白，正好用来推动剧情。”', '这是一个长度适中的叙述段落，人物正在认真盘算接下来该怎么办。', '***']),
      chapter(['「另一句对白，用来维持人物交谈在全部段落里的真实占比。」', '第二个叙述段落仍旧承载具体动作，不用氛围代替事件。'])
    ])

    expect(report.sentenceCount).toBeGreaterThan(0)
    expect(report.paragraphCount).toBe(5)
    expect(report.dialogueParagraphRatio.actual).toBe(0.4)
    expect(report.separatorDensity.actual).toBe(0.2)
    expect(report.overallScore).toBeGreaterThanOrEqual(0)
  })

  it('空书返回零样本，不产生 NaN', () => {
    const report = analyzeStyleFingerprint([])
    expect(report.sentenceCount).toBe(0)
    expect(report.overallScore).toBeTypeOf('number')
    expect(Number.isNaN(report.overallScore)).toBe(false)
  })
})

describe('skill telemetry', () => {
  it('旧存档缺字段时补全，并累计检查/触发/发现/失败', () => {
    const migrated = normalizeSkillTelemetry({ programGates: { maskLeak: { checks: 2, findings: 3 } } })
    const next = recordProgramGate(migrated, 'maskLeak', 2)
    const failed = recordProgramGate(next, 'motivationAudit', 0, true)

    expect(failed.programGates.maskLeak).toEqual({ checks: 3, triggeredChecks: 1, findings: 5, failures: 0 })
    expect(failed.programGates.motivationAudit).toEqual({ checks: 1, triggeredChecks: 0, findings: 0, failures: 1 })
    expect(failed.programGates.plotLine).toEqual({ checks: 0, triggeredChecks: 0, findings: 0, failures: 0 })
  })
})

describe('buildSkillReport', () => {
  it('聚合程序闸、拷问闭环并如实标记未接入的试读数据', () => {
    let telemetry = createSkillTelemetry()
    telemetry = recordProgramGate(telemetry, 'chapterPace', 2)
    telemetry = recordProgramGate(telemetry, 'chapterPace', 0)
    telemetry = recordProgramGate(telemetry, 'maskLeak', 1)
    const report = buildSkillReport({
      bookId: 'book-1', title: '测试书', appVersion: '0.9.0', generatedAt: '2026-07-23T00:00:00.000Z',
      chapters: [chapter(['“有人说话。”', '他继续做事。'])], telemetry,
      grillReports: [{ scope: 'canon', rounds: 3, repairs: 2, converged: false, unresolvedTotal: 1, findingsByRound: [3, 2, 1] }]
    })

    expect(report.programGates.chapterPace).toMatchObject({ checks: 2, triggeredChecks: 1, findings: 2, triggerRate: 0.5 })
    expect(report.grill).toMatchObject({ assessments: 3, repairs: 2, initialFindings: 3, findingObservations: 6, unresolved: 1 })
    // 这条断言原来固化的是**错公式** (首轮数−末轮数)/首轮数 = 2/3。
    // 末轮那些多半是拷问官对修订稿提的新问题，不是首轮没改掉的（v54 实测）。
    // 没有问题原文就配不了对——报 null，不给错数字。
    expect(report.grill.closureRate).toBeNull()
    expect(report.grill.residualFindings).toBe(1)
    expect(report.readerReview.status).toBe('not-collected')
    expect(report.readerReview.rejectionRate).toBeNull()
    expect(report.limitations.some(item => item.includes('不能把缺失数据记作 0%'))).toBe(true)
    expect(formatSkillReportSummary(report)).toContain('未采集（不冒充 0%）')
  })

  it('闭环率按问题身份配对：末轮全是新问题时算全闭环，而不是按数量相减', () => {
    const report = buildSkillReport({
      bookId: 'b', title: 't', appVersion: '0', generatedAt: '2026-07-28T00:00:00.000Z',
      chapters: [chapter(['“有人说话。”', '他继续做事。'])], telemetry: createSkillTelemetry(),
      grillReports: [{
        scope: 'canon', rounds: 3, repairs: 2, converged: false, unresolvedTotal: 2,
        findingsByRound: [2, 3, 2],
        firstRoundIssues: ['老周的行为逻辑断档，性格不支持这个举动', '林织的交流全是功能性的，读者记不住她'],
        latestIssues: ['深渊之主的镜像关系没有被场景化利用', '残党在终局的处境读者完全不知道']
      }]
    })
    // 首轮两条都不在末轮里 = 都改掉了；末轮那两条是新提的，算"还欠着"，不算没闭环
    expect(report.grill.closureRate).toBe(1)
    expect(report.grill.residualFindings).toBe(2)
  })

  it('首轮问题原封不动留到末轮 → 闭环率 0', () => {
    const stuck = ['老周的行为逻辑断档，性格不支持这个举动']
    const report = buildSkillReport({
      bookId: 'b', title: 't', appVersion: '0', generatedAt: '2026-07-28T00:00:00.000Z',
      chapters: [chapter(['“有人说话。”', '他继续做事。'])], telemetry: createSkillTelemetry(),
      grillReports: [{
        scope: 'canon', rounds: 2, repairs: 1, converged: false, unresolvedTotal: 1,
        findingsByRound: [1, 1], firstRoundIssues: stuck, latestIssues: [...stuck]
      }]
    })
    expect(report.grill.closureRate).toBe(0)
  })

  it('检查失败不冒充洁净命中率，并显式降低覆盖率', () => {
    let telemetry = createSkillTelemetry()
    telemetry = recordProgramGate(telemetry, 'motivationAudit', 0, true)
    telemetry = recordProgramGate(telemetry, 'motivationAudit', 1)
    const report = buildSkillReport({
      bookId: 'book-gate', title: '闸门测试', appVersion: '0.9.0', chapters: [], telemetry, grillReports: []
    })

    expect(report.programGates.motivationAudit).toMatchObject({
      checks: 2, successfulChecks: 1, failures: 1, coverageRate: 0.5, triggerRate: 1
    })
    expect(report.scores.motivationAuditClean).toBe(0)
  })

  it('试读调用全部失败时仍标为未采集，不生成虚假 0% 打回率', () => {
    const telemetry = recordReaderReview(createSkillTelemetry(), false, true)
    const report = buildSkillReport({
      bookId: 'book-reader', title: '试读测试', appVersion: '0.9.0', chapters: [], telemetry, grillReports: []
    })

    expect(report.readerReview).toMatchObject({ attempts: 1, reviews: 0, failures: 1, status: 'not-collected' })
    expect(report.readerReview.rejectionRate).toBeNull()
    expect(report.scores.readerAcceptance).toBeNull()
  })
})

describe('parseSkillReportIndex', () => {
  it('损坏索引只读恢复，不允许覆盖原文件', () => {
    expect(parseSkillReportIndex('{broken')).toMatchObject({ entries: [], canWrite: false })
    expect(parseSkillReportIndex('{}')).toEqual({ entries: [], canWrite: true })
  })
})

describe('detectSkillRegressions', () => {
  const entry = (bookId: string, score: number): SkillReportIndexEntry => ({
    bookId, title: bookId, generatedAt: `2026-07-2${bookId.slice(-1)}T00:00:00.000Z`, reportFile: `${bookId}.json`,
    scores: { styleFingerprint: score }
  })

  it('仅在同一指标连续两次下降时提示该修技能了', () => {
    const current = buildSkillReport({
      bookId: 'book-3', title: '第三本', appVersion: '0.9.0', chapters: [], telemetry: createSkillTelemetry(), grillReports: []
    })
    current.scores.styleFingerprint = 70
    const alerts = detectSkillRegressions([entry('book-1', 90), entry('book-2', 80)], current)
    expect(alerts).toHaveLength(1)
    expect(alerts[0].message).toContain('该修技能了')
    expect(alerts[0].values).toEqual([90, 80, 70])
  })

  it('只有一本历史或中间回升时不误报', () => {
    const current = buildSkillReport({
      bookId: 'book-3', title: '第三本', appVersion: '0.9.0', chapters: [], telemetry: createSkillTelemetry(), grillReports: []
    })
    current.scores.styleFingerprint = 70
    expect(detectSkillRegressions([entry('book-1', 90)], current)).toEqual([])
    expect(detectSkillRegressions([entry('book-1', 70), entry('book-2', 80)], current)).toEqual([])
    expect(attachSkillRegressionAlerts(current, [entry('book-1', 90), entry('book-2', 80)]).alerts).toHaveLength(1)
  })

  it('同一本书重新生成报告时覆盖旧样本并按时间排序', () => {
    const next = upsertSkillReportIndex(
      [entry('book-2', 80), entry('book-1', 90)],
      { ...entry('book-1', 85), generatedAt: '2026-07-24T00:00:00.000Z' }
    )
    expect(next.map(item => item.bookId)).toEqual(['book-2', 'book-1'])
    expect(next).toHaveLength(2)
    expect(next[1].scores.styleFingerprint).toBe(85)
  })
})
