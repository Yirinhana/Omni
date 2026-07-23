import { describe, expect, it } from 'vitest'
import {
  blockingMotivationIssues,
  motivationIssueScore,
  parseMotivationAudit
} from './motivationAuditResult'

const chapter = '沈照把钥匙收进口袋，转身挡在陈望面前。'

describe('parseMotivationAudit', () => {
  it('接受有正文原句作证的审计结果', () => {
    const result = parseMotivationAudit({
      ok: false,
      issues: [{ severity: '高', who: '沈照', problem: '无铺垫违背底线', quote: '转身挡在陈望面前'
      }]
    }, chapter)

    expect(result?.issues[0].severity).toBe('high')
    expect(blockingMotivationIssues(result!)).toHaveLength(1)
  })

  it('拒绝找不到原文证据的推测', () => {
    expect(parseMotivationAudit({
      ok: false,
      issues: [{ severity: '中', who: '沈照', problem: '工具人化', quote: '正文里没有这句话' }]
    }, chapter)).toBeNull()
  })

  it('拒绝超出证据长度上限的审计项', () => {
    const longChapter = `沈照${'往前走'.repeat(20)}`
    expect(parseMotivationAudit({
      ok: false,
      issues: [{ severity: '高', who: '沈照', problem: '证据过长', quote: longChapter.slice(0, 31) }]
    }, longChapter)).toBeNull()
  })

  it('以有源证据的 issues 归一化 ok，不因模型布尔值矛盾重写整章', () => {
    const result = parseMotivationAudit({ ok: true, issues: [{ severity: '低', who: '陈望', problem: '可疑', quote: '陈望' }] }, chapter)
    expect(result).toEqual({
      ok: false,
      issues: [{ severity: 'low', who: '陈望', problem: '可疑', quote: '陈望' }]
    })
  })

  it('仅把中高风险当作返工阻断项', () => {
    const result = {
      ok: false,
      issues: [
        { severity: 'high' as const, who: 'A', problem: 'a', quote: 'a' },
        { severity: 'medium' as const, who: 'B', problem: 'b', quote: 'b' },
        { severity: 'low' as const, who: 'C', problem: 'c', quote: 'c' }
      ]
    }
    expect(blockingMotivationIssues(result)).toHaveLength(2)
    expect(motivationIssueScore(result.issues)).toBe(111)
  })
})
