import { describe, it, expect } from 'vitest'
import { analyzeProjectHealth, buildReviewQueue } from './projectHealth'

describe('projectHealth · forcedApproval semantics', () => {
  it('separates forced-approval chapters from clean approvals in the progress metric', () => {
    const publishingState = {
      chapters: [
        { index: 0, title: '第1章', content: 'A'.repeat(500), status: 'approved' },
        { index: 1, title: '第2章', content: 'B'.repeat(500), status: 'approved' },
        { index: 2, title: '第3章', content: 'C'.repeat(500), status: 'approved',
          forcedApproval: { at: '2026-07-01T00:00:00Z', reason: 'auditor-timeout' } }
      ]
    }
    const report = analyzeProjectHealth({ publishingState })
    const chapterMetric = report.metrics.find(m => m.label === '章节进度')
    expect(chapterMetric?.value).toBe('2/3')            // 只算真正通过的
    expect(chapterMetric?.hint).toContain('1 章强制通过待复核')
    expect(chapterMetric?.severity).toBe('warn')         // 有强制通过 → warn
  })

  it('emits a danger finding when forcedApproval fields are set', () => {
    const publishingState = {
      chapters: [
        { index: 0, title: '第1章', content: 'A'.repeat(200), status: 'approved',
          forcedApproval: { at: '2026-07-01T00:00:00Z', reason: 'intervention' } },
        { index: 1, title: '第2章', content: 'B'.repeat(200), status: 'approved',
          forcedApproval: { at: '2026-07-01T00:00:00Z', reason: 'auditor-timeout' } }
      ]
    }
    const report = analyzeProjectHealth({ publishingState })
    const finding = report.findings.find(f => f.id === 'forced-approval')
    expect(finding).toBeDefined()
    expect(finding?.severity).toBe('danger')
    expect(finding?.title).toContain('2 章')
    expect(finding?.detail).toContain('intervention×1')
    expect(finding?.detail).toContain('auditor-timeout×1')
  })

  it('falls back to legacy warn when only log traces exist', () => {
    const publishingState = {
      chapters: [
        { index: 0, title: '第1章', content: 'A'.repeat(200), status: 'approved' }
      ],
      adversarialLog: [
        { summary: '递归深度超限，强制通过' }
      ]
    }
    const report = analyzeProjectHealth({ publishingState })
    const legacy = report.findings.find(f => f.id === 'forced-approval-legacy')
    expect(legacy).toBeDefined()
    expect(legacy?.severity).toBe('warn')
    // 而 forced-approval（严格版）不应出现
    expect(report.findings.find(f => f.id === 'forced-approval')).toBeUndefined()
  })

  it('does not raise forced-approval issues when nothing is forced', () => {
    const publishingState = {
      chapters: [
        { index: 0, title: '第1章', content: 'A'.repeat(500), status: 'approved' }
      ]
    }
    const report = analyzeProjectHealth({ publishingState })
    expect(report.findings.find(f => f.id === 'forced-approval')).toBeUndefined()
    expect(report.findings.find(f => f.id === 'forced-approval-legacy')).toBeUndefined()
  })
})

describe('buildReviewQueue', () => {
  it('sorts by severity: forced > empty > error > needs_review > under_review', () => {
    const chapters = [
      { index: 0, title: 'under', content: 'x'.repeat(500), status: 'under_review' },
      { index: 1, title: 'error', content: '', status: 'error' },
      { index: 2, title: 'forced', content: 'x'.repeat(500), status: 'approved',
        forcedApproval: { at: 't', reason: 'manual' } },
      { index: 3, title: 'needs', content: 'x'.repeat(500), status: 'needs_review' },
      { index: 4, title: 'empty', content: '', status: 'approved' }
    ]
    const q = buildReviewQueue(chapters)
    expect(q.map(item => item.reason)).toEqual([
      'forced-approval', 'empty-approved', 'error', 'needs_review', 'under_review'
    ])
  })

  it('emits one entry per chapter and picks the most severe reason', () => {
    // 空正文 + 强制通过：应报为 forced-approval（更紧急），不重复报 empty-approved
    const chapters = [
      { index: 0, title: '灾难章', content: '', status: 'approved',
        forcedApproval: { at: 't', reason: 'intervention' } }
    ]
    const q = buildReviewQueue(chapters)
    expect(q).toHaveLength(1)
    expect(q[0].reason).toBe('forced-approval')
  })

  it('returns empty queue for a healthy project', () => {
    const chapters = [
      { index: 0, title: 'ok1', content: 'x'.repeat(500), status: 'approved' },
      { index: 1, title: 'ok2', content: 'x'.repeat(500), status: 'approved' }
    ]
    expect(buildReviewQueue(chapters)).toEqual([])
  })

  it('carries index and human-readable label for each item', () => {
    const q = buildReviewQueue([
      { index: 42, title: '战狼', content: '', status: 'error' }
    ])
    expect(q[0].index).toBe(42)
    expect(q[0].title).toBe('战狼')
    expect(q[0].reasonLabel).toBe('撰写失败')
    expect(q[0].severity).toBe('warn')
  })
})
