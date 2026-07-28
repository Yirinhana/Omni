import { describe, expect, it } from 'vitest'
import { blockingConsistencyIssues, buildConsistencyAuditRecord, parseConsistencyAudit } from './consistencyAuditResult'

const chapter = '那颗兽核三天前就已经入体了，倒计时刻在他的视网膜上。\n他伸手摸进口袋，那颗暗金色珠子还在，微微发热。\n雷横笑了。「交出兽核，我饶你不死。」'

describe('parseConsistencyAudit', () => {
  it('两句引证都在正文 → 采信（兽核入体又在口袋=物件状态矛盾）', () => {
    const result = parseConsistencyAudit({
      issues: [{
        severity: 'high',
        problem: '兽核先入体吸收，后又出现在口袋里',
        quoteA: '那颗兽核三天前就已经入体了',
        quoteB: '那颗暗金色珠子还在，微微发热'
      }]
    }, chapter)
    expect(result).not.toBeNull()
    expect(result!.ok).toBe(false)
    expect(blockingConsistencyIssues(result!)).toHaveLength(1)
  })

  it('引证有一处不在正文（编造）→ 整体不可采信', () => {
    expect(parseConsistencyAudit({
      issues: [{
        severity: 'high', problem: '编造的矛盾',
        quoteA: '那颗兽核三天前就已经入体了',
        quoteB: '他把第二颗兽核吞了下去'
      }]
    }, chapter)).toBeNull()
  })

  it('引证标点差异经骨架匹配仍可采信', () => {
    const result = parseConsistencyAudit({
      issues: [{
        severity: 'medium', problem: '测试',
        quoteA: '兽核三天前就已经入体了',
        quoteB: '珠子还在微微发热'
      }]
    }, chapter)
    expect(result).not.toBeNull()
  })

  it('引证超长/过短 → null', () => {
    expect(parseConsistencyAudit({
      issues: [{ severity: 'low', problem: 'x', quoteA: '短', quoteB: '那颗暗金色珠子还在，微微发热' }]
    }, chapter)).toBeNull()
  })

  it('空 issues → ok', () => {
    const result = parseConsistencyAudit({ issues: [] }, chapter)
    expect(result).not.toBeNull()
    expect(result!.ok).toBe(true)
  })

  it('结构坏 → null', () => {
    expect(parseConsistencyAudit(null, chapter)).toBeNull()
    expect(parseConsistencyAudit({ issues: 'nope' }, chapter)).toBeNull()
  })
})

describe('buildConsistencyAuditRecord', () => {
  const issue = (severity: 'high' | 'medium' | 'low', problem: string) => ({
    severity, problem, quoteA: '兽核已然入体', quoteB: '他摸了摸口袋里的兽核'
  })

  it('无矛盾记 clean', () => {
    const r = buildConsistencyAuditRecord({
      chapterIndex: 0, audit: { ok: true, issues: [] }, reworked: false, blockingBefore: 0
    })
    expect(r.status).toBe('clean')
    expect(r.issues).toEqual([])
  })

  it('只有低风险项也算 clean，但问题要留档（否则事后无从判误报）', () => {
    const r = buildConsistencyAuditRecord({
      chapterIndex: 2, audit: { ok: false, issues: [issue('low', '措辞小出入')] }, reworked: false, blockingBefore: 0
    })
    expect(r.status).toBe('clean')
    expect(r.issues).toHaveLength(1)
    expect(r.chapterIndex).toBe(2)
  })

  it('高危返工后清零记 reworked', () => {
    const r = buildConsistencyAuditRecord({
      chapterIndex: 1, audit: { ok: true, issues: [] }, reworked: true, blockingBefore: 2
    })
    expect(r.status).toBe('reworked')
    expect(r.blockingBefore).toBe(2)
  })

  it('返工后仍有高危记 unresolved', () => {
    const r = buildConsistencyAuditRecord({
      chapterIndex: 3, audit: { ok: false, issues: [issue('high', '时间线打架')] }, reworked: true, blockingBefore: 2
    })
    expect(r.status).toBe('unresolved')
  })

  it('审计员两次无法采信记 degraded——不许当成内容通过', () => {
    const r = buildConsistencyAuditRecord({
      chapterIndex: 4, audit: { ok: true, issues: [], degraded: true }, reworked: false, blockingBefore: 0
    })
    expect(r.status).toBe('degraded')
  })

  it('引证做长度上限，避免状态文件被证据撑爆', () => {
    const long = '甲'.repeat(200)
    const r = buildConsistencyAuditRecord({
      chapterIndex: 5,
      audit: { ok: false, issues: [{ severity: 'high', problem: 'x', quoteA: long, quoteB: long }] },
      reworked: false, blockingBefore: 1
    })
    expect(r.issues[0].quoteA.length).toBeLessThanOrEqual(120)
  })
})

import { parseCrossTextConsistencyAudit } from './consistencyAuditResult'

describe('parseCrossTextConsistencyAudit', () => {
  const sideText = '老莫把那页纸从档案室深处抽出来，纸角还完好。他说这东西一直藏在这里。'
  const mainText = '老莫说那页纸早烧掉了，灰都扬进了风里。他把柜门关上，再没提过它。'

  it('quoteA 出自番外、quoteB 出自正文 → 采信', () => {
    const r = parseCrossTextConsistencyAudit({
      issues: [{
        severity: 'high', problem: '同一页纸先说烧了又说藏在档案室',
        quoteA: '老莫把那页纸从档案室深处抽出来',
        quoteB: '老莫说那页纸早烧掉了'
      }]
    }, sideText, mainText)
    expect(r).not.toBeNull()
    expect(blockingConsistencyIssues(r!)).toHaveLength(1)
  })

  it('两句都取自同一侧 → 判废（堵死"番外自己跟自己打架"的假阳性通道）', () => {
    expect(parseCrossTextConsistencyAudit({
      issues: [{
        severity: 'high', problem: '两句都来自番外',
        quoteA: '老莫把那页纸从档案室深处抽出来',
        quoteB: '他说这东西一直藏在这里'
      }]
    }, sideText, mainText)).toBeNull()
  })

  it('quoteA 与 quoteB 写反了也判废（方向必须对）', () => {
    expect(parseCrossTextConsistencyAudit({
      issues: [{
        severity: 'high', problem: '引证方向反了',
        quoteA: '老莫说那页纸早烧掉了',
        quoteB: '老莫把那页纸从档案室深处抽出来'
      }]
    }, sideText, mainText)).toBeNull()
  })

  it('没有矛盾时 ok=true', () => {
    const r = parseCrossTextConsistencyAudit({ issues: [] }, sideText, mainText)
    expect(r).toEqual({ ok: true, issues: [] })
  })

  it('parseConsistencyAudit 等价于两侧传同一份文本（原有行为一字未变）', () => {
    const payload = {
      issues: [{
        severity: 'medium', problem: '同章内部矛盾',
        quoteA: '老莫把那页纸从档案室深处抽出来',
        quoteB: '他说这东西一直藏在这里'
      }]
    }
    expect(parseConsistencyAudit(payload, sideText))
      .toEqual(parseCrossTextConsistencyAudit(payload, sideText, sideText))
    expect(parseConsistencyAudit(payload, sideText)).not.toBeNull()
  })
})
