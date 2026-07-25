import { describe, expect, it } from 'vitest'
import {
  parseEmotionAudit,
  satisfactionTally,
  undeliveredBeats
} from './emotionAuditResult'

const chapter = '沈照把钥匙收进口袋，转身挡在陈望面前。陈望气得笑出声，抬手就掀了桌子。满室死寂。'

const beatsJson = {
  beats: [
    { index: 1, emotion: '紧张', delivered: true, evidence: '转身挡在陈望面前', note: '' },
    { index: 2, emotion: '爽', delivered: true, evidence: '陈望气得笑出声，抬手就掀了桌子', note: '打脸落地', satisfactionType: '实力碾压' },
    { index: 3, emotion: '压抑', delivered: false, evidence: '', note: '正文没有压抑段' }
  ]
}

describe('parseEmotionAudit', () => {
  it('接受一拍一条、证据为正文原句的核销结果', () => {
    const result = parseEmotionAudit(beatsJson, chapter, 3)
    expect(result).not.toBeNull()
    expect(result!.beats).toHaveLength(3)
    expect(undeliveredBeats(result!)).toHaveLength(1)
    expect(satisfactionTally(result!)).toEqual({ declared: 1, delivered: 1 })
  })

  it('证据不是正文原句（伪造）→ 整体不可采信', () => {
    const fake = JSON.parse(JSON.stringify(beatsJson))
    fake.beats[0].evidence = '他流下了伤心的泪水'
    expect(parseEmotionAudit(fake, chapter, 3)).toBeNull()
  })

  it('兑现的证据短于 8 字 → 不可采信', () => {
    const short = JSON.parse(JSON.stringify(beatsJson))
    short.beats[0].evidence = '满室死寂'
    // '满室死寂' 只有 4 字
    expect(parseEmotionAudit(short, chapter, 3)).toBeNull()
  })

  it('拍数与节拍表不符 → 不可采信', () => {
    expect(parseEmotionAudit(beatsJson, chapter, 2)).toBeNull()
    expect(parseEmotionAudit({ beats: beatsJson.beats.slice(0, 2) }, chapter, 3)).toBeNull()
  })

  it('JSON 结构坏 → null', () => {
    expect(parseEmotionAudit(null, chapter, 3)).toBeNull()
    expect(parseEmotionAudit({ beats: 'nope' }, chapter, 3)).toBeNull()
    expect(parseEmotionAudit({ beats: [{ index: 'x', emotion: '爽', delivered: true }] }, chapter, 1)).toBeNull()
  })

  it('爽点未落地时 tally 正确反映', () => {
    const miss = JSON.parse(JSON.stringify(beatsJson))
    miss.beats[1].delivered = false
    miss.beats[1].evidence = ''
    const result = parseEmotionAudit(miss, chapter, 3)!
    expect(satisfactionTally(result)).toEqual({ declared: 1, delivered: 0 })
  })

  it('证据全半角标点/空白差异经归一化后仍可采信（真机 v39：13/15 章因此全灭）', async () => {
    const { explainEmotionAuditFailure } = await import('./emotionAuditResult')
    const loose = JSON.parse(JSON.stringify(beatsJson))
    // 正文是「陈望气得笑出声，抬手就掀了桌子。」——审计员引成半角+无标点版
    loose.beats[1].evidence = '陈望气得笑出声 抬手就掀了桌子'
    const result = parseEmotionAudit(loose, chapter, 3)
    expect(result).not.toBeNull()
  })

  it('explain 给出具体失败拍与原因', async () => {
    const { explainEmotionAuditFailure } = await import('./emotionAuditResult')
    const fake = JSON.parse(JSON.stringify(beatsJson))
    fake.beats[2].delivered = true
    fake.beats[2].evidence = '一句正文里根本没有的话作证'
    expect(parseEmotionAudit(fake, chapter, 3)).toBeNull()
    expect(explainEmotionAuditFailure(fake, chapter, 3)).toContain('第 3 拍证据不在正文中')
    expect(explainEmotionAuditFailure({ beats: [] }, chapter, 3)).toContain('拍数不符')
  })
})
