import { describe, expect, it } from 'vitest'
import { createEmptyCanon } from './storyCanon'
import {
  buildVolumeAuditEvidence,
  mergeIntersectionLedger,
  parseVolumePlotAudit,
  plannedIntersectionsForVolume,
  redactHiddenAuditEvidence,
  removeVolumeAuditArtifacts,
  toIntersectionLedgerEntries,
  shouldRetryVolumeAudit
} from './plotIntersectionAudit'

function canon() {
  const c = createEmptyCanon()
  c.darkLine = [{
    id: 'D1', surface: '婆婆夜里烧旧衣', truth: '她在祭奠青娘', revealBy: '第3卷',
    intersections: [
      { withSegment: 'B1', form: '暗示', note: '纸灰里有红线' },
      { withSegment: 'B2', form: '直接碰撞', note: '主角捡到嫁衣残片' }
    ],
    mask: { readerSees: '婆婆在烧旧衣', readerBlind: '烧的是青娘嫁衣' }
  }]
  return c
}

describe('plot intersection audit', () => {
  it('只取当前卷 segments 覆盖的计划交汇点，key 稳定且隐藏侧仅留在审计目标', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B2'])
    expect(targets).toHaveLength(1)
    expect(targets[0]).toMatchObject({ key: 'D1::B2::2', eventId: 'D1', readerBlind: '烧的是青娘嫁衣' })
  })

  it('审计公开要求同样切掉 note 中的作者解释', () => {
    const c = canon()
    c.darkLine![0].intersections[0].note = '纸灰里有红线——这说明烧的是青娘嫁衣'
    const targets = plannedIntersectionsForVolume(c, ['B1'])
    expect(targets[0].note).toBe('纸灰里有红线')
  })

  it('有效输出必须逐项覆盖计划 key，并只引用已知事件', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const valid = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: '露头', evidence: '第2章写到纸灰红线' }],
      prematureReveals: [{ eventId: 'D1', evidence: '第3章直接说出青娘' }]
    }, targets, ['D1'])
    expect(valid.valid).toBe(true)
    expect(valid.checks[0].status).toBe('exposed')
    expect(valid.prematureReveals).toHaveLength(1)

    expect(parseVolumePlotAudit({ checks: [], prematureReveals: [] }, targets, ['D1']).error).toContain('未逐项覆盖')
    expect(parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'missed', evidence: '未出现' }],
      prematureReveals: [{ eventId: 'D9', evidence: '越权' }]
    }, targets, ['D1']).error).toContain('未知事件')
  })

  it('落盘前遮蔽 Auditor 证据里复述的隐藏侧文本', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const secret = '真正的守灯人一直藏在档案室地下'
    const parsed = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'exposed', evidence: `第5章只露出雨水记忆，但${secret}` }],
      prematureReveals: [{ eventId: 'D1', evidence: `第5章提前写明${secret}` }]
    }, targets, ['D1'], [secret])
    expect(parsed.valid).toBe(true)
    expect(parsed.checks[0].evidence).not.toContain(secret)
    expect(parsed.prematureReveals[0].evidence).not.toContain(secret)
    expect(parsed.checks[0].evidence).toContain('隐藏侧证据已遮蔽')
  })

  it('落盘前同样遮蔽谜底答案与反派真实计划', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const mysteryAnswer = '失踪者都被藏进了雨水档案'
    const villainPlan = '守灯人准备借停电焚毁全部底册'
    const parsed = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'exposed', evidence: `第4章出现红线；${mysteryAnswer}` }],
      prematureReveals: [{ eventId: 'D1', evidence: `第4章写到：${villainPlan}` }]
    }, targets, ['D1'], [mysteryAnswer, villainPlan])
    expect(parsed.valid).toBe(true)
    expect(parsed.checks[0].evidence).not.toContain(mysteryAnswer)
    expect(parsed.prematureReveals[0].evidence).not.toContain(villainPlan)
    expect(JSON.stringify(parsed)).toContain('隐藏侧证据已遮蔽')
  })

  it('部分露头保守记为 missed，不把半成品算作完成', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const parsed = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'partial', evidence: '只出现旧衣，没有红线证据' }],
      prematureReveals: []
    }, targets, ['D1'])
    expect(parsed.valid).toBe(true)
    expect(parsed.checks[0].status).toBe('missed')
    expect(parsed.checks[0].evidence).toBe('本卷正文未找到公开露头证据')
  })

  it('exposed 与提前揭遮必须引用正文原句，自由解释不能落入台账', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const source = '纸灰里压着一截红线，婆婆抬脚把它踩进水里。'
    const valid = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'exposed', evidence: '纸灰里压着一截红线' }],
      prematureReveals: []
    }, targets, ['D1'], [], source)
    expect(valid.valid).toBe(true)
    expect(valid.checks[0].evidence).toBe('纸灰里压着一截红线')

    // 审计员自由解释（概述非引用）：状态采信但证据标未核验，记警告不判死（真机 v20 实证）
    const invented = parseVolumePlotAudit({
      checks: [{ key: targets[0].key, status: 'exposed', evidence: '这说明婆婆已经暴露真实身份' }],
      prematureReveals: []
    }, targets, ['D1'], [], source)
    expect(invented.valid).toBe(true)
    expect(invented.checks[0].evidence).toBe('')
    expect(invented.warnings?.some(w => w.includes('未核验'))).toBe(true)
  })

  it('同时遮蔽完整秘密与可识别长分句', () => {
    const hidden = '甲方表面合作，真正目的是借雨水抹掉所有证人。'
    expect(redactHiddenAuditEvidence('证据：真正目的是借雨水抹掉所有证人', [hidden])).not.toContain('抹掉所有证人')
  })

  it('核销条目不持久化 truth/readerBlind，并按 key 幂等覆盖', () => {
    const targets = plannedIntersectionsForVolume(canon(), ['B1'])
    const incoming = toIntersectionLedgerEntries(targets, [{ key: targets[0].key, status: 'missed', evidence: '未找到' }], 1, 5, 'now')
    expect(JSON.stringify(incoming)).not.toContain('青娘嫁衣')
    const merged = mergeIntersectionLedger(incoming, [{ ...incoming[0], status: 'exposed', evidence: '补写后已露头' }])
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ status: 'exposed', evidence: '补写后已露头' })
  })

  it('卷证据包含摘要与正文，并严格受总字符上限约束', () => {
    const text = buildVolumeAuditEvidence([
      { index: 0, title: '灰烬', summary: '看见红线', content: '正文'.repeat(100) },
      { index: 1, title: '旧衣', summary: '继续追查', content: '后文'.repeat(100) }
    ], 180)
    expect(text).toContain('摘要：看见红线')
    expect(text.length).toBeLessThanOrEqual(180)
    expect(text).toContain('第2章《旧衣》')
    expect(text).toContain('本章正文因卷审计上限截断')
  })

  it('章节变化时只作废所属卷的核销与台账', () => {
    const entry = toIntersectionLedgerEntries(plannedIntersectionsForVolume(canon(), ['B1']), [{ key: 'D1::B1::1', status: 'exposed', evidence: '证据' }], 1, 5, 'now')[0]
    const audit = { volumeNumber: 1, status: 'passed' as const, targetCount: 1, exposedCount: 1, missedCount: 0, prematureRevealCount: 0, deterministicLeakCount: 0, issues: [], auditedAtChapter: 5, updatedAt: 'now' }
    const kept = { ...audit, volumeNumber: 2 }
    const result = removeVolumeAuditArtifacts([entry, { ...entry, key: 'D2', volumeNumber: 2 }], [audit, kept], 1)
    expect(result.changed).toBe(true)
    expect(result.ledger.map(item => item.volumeNumber)).toEqual([2])
    expect(result.audits.map(item => item.volumeNumber)).toEqual([2])
  })

  it('只重试执行失败的卷审计，并在跨续跑达到上限后停止', () => {
    const base = {
      volumeNumber: 1,
      status: 'failed' as const,
      targetCount: 1,
      exposedCount: 0,
      missedCount: 1,
      prematureRevealCount: 0,
      deterministicLeakCount: 0,
      issues: ['正文确实漏埋'],
      auditedAtChapter: 5,
      updatedAt: 'now'
    }
    expect(shouldRetryVolumeAudit(null)).toBe(true)
    expect(shouldRetryVolumeAudit({ ...base, executionFailed: false })).toBe(false)
    expect(shouldRetryVolumeAudit({ ...base, executionFailed: true, executionAttempts: 2 })).toBe(true)
    expect(shouldRetryVolumeAudit({ ...base, executionFailed: true, executionAttempts: 3 })).toBe(false)
    expect(shouldRetryVolumeAudit({ ...base, issues: ['明暗线 Auditor 未完成核销：旧报告'] })).toBe(true)
  })
})

describe('groundedAuditEvidence 归一化模糊匹配（真机 v15 三卷全挂的修复）', () => {
  it('引证带标点/空白差异时仍采信', () => {
    const targets = [{ key: 'D1::B1::1', eventId: 'D1', segmentId: 'B1', surface: '灯', form: '暗示', note: '' }]
    const source = '雨还在下。沈照把灯举高，看见墙上那串被抹去的名字。'
    const parsed = parseVolumePlotAudit(
      { checks: [{ key: 'D1::B1::1', status: 'exposed', evidence: '“沈照把灯举高， 看见墙上那串被抹去的名字”' }], prematureReveals: [] },
      targets as any, ['D1'], [], source
    )
    expect(parsed.valid).toBe(true)
  })
})
