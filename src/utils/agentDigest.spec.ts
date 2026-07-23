import { describe, it, expect } from 'vitest'
import { buildStatusDigest, buildVolumeReport, buildCanonDigest } from './agentDigest'

describe('buildStatusDigest', () => {
  it('包含 phase 中文、进度、卷信息、观点', () => {
    const t = buildStatusDigest({
      phase: 'writing-chapters', mode: 'long', currentChapter: 531, totalChapters: 800,
      chaptersWritten: 530, currentVolumeIndex: 6, volumeCount: 10, volumeTitle: '北境',
      costEstimate: 12.5, volumeReview: true,
      activeViewpoints: [{ id: 'vp-1', text: '压抑一点', scope: 'volume' }],
      lastError: undefined, seedSentence: '西幻大女主'
    })
    expect(t).toContain('逐章写作')
    expect(t).toContain('530/800')
    expect(t).toContain('第 7/10 卷')
    expect(t).toContain('北境')
    expect(t).toContain('vp-1')
    expect(t).toContain('停靠检阅：开')
  })
  it('idle 且无书时不带进度行', () => {
    const t = buildStatusDigest({
      phase: 'idle', mode: 'short', currentChapter: 0, totalChapters: 0, chaptersWritten: 0,
      currentVolumeIndex: 0, volumeCount: 0, costEstimate: 0, volumeReview: false, activeViewpoints: []
    })
    expect(t).toContain('空闲')
    expect(t).not.toContain('进度：')
  })
})

describe('buildVolumeReport', () => {
  it('带卷号、最近摘要、下卷预告', () => {
    const t = buildVolumeReport({
      volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800,
      lastSummaries: ['她拿到了钥匙', '塔楼崩塌'],
      nextVolume: { number: 4, title: '深渊', opening: '她坠入裂隙', climax: '直面深渊之主', hook_to_next: '王都来信' }
    })
    expect(t).toContain('第 3 卷《风暴》')
    expect(t).toContain('塔楼崩塌')
    expect(t).toContain('第 4 卷《深渊》')
    expect(t).toContain('240/800')
  })
  it('最后一卷没有下卷预告', () => {
    const t = buildVolumeReport({ volumeNumber: 10, volumeTitle: '终章', chaptersWritten: 800, totalChapters: 800, lastSummaries: [] })
    expect(t).not.toContain('下一卷')
  })
  it('末尾追加伏笔计划与剧情债务清单（埋设章 + 正文 + 计划兑现）', () => {
    const t = buildVolumeReport({
      volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800, lastSummaries: [],
      openForeshadows: [
        { plantedChapter: 12, text: '林晚的钥匙每天重新长锈', plannedPayoff: '卷二末' },
        { plantedChapter: 30, text: '井底的第二双脚印' },
        { plantedChapter: 0, plantAt: 'B6', text: '尚未出现的旧车票', plannedPayoff: 'B8' }
      ]
    })
    expect(t).toContain('伏笔计划与剧情债务 3 条')
    expect(t).toContain('（埋于第 12 章）林晚的钥匙每天重新长锈（计划兑现：卷二末）')
    expect(t).toContain('（埋于第 30 章）井底的第二双脚印')
    expect(t).toContain('（计划于 B6 埋设）尚未出现的旧车票（计划兑现：B8）')
    expect(t.indexOf('伏笔计划与剧情债务')).toBeGreaterThan(t.indexOf('写完了'))
    const bare = buildVolumeReport({ volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800, lastSummaries: [] })
    expect(bare).not.toContain('伏笔计划与剧情债务')
  })
  it('卷间对账：弧状态/终局条件进度（近似注明）/不可逆变量/校验警告', () => {
    const t = buildVolumeReport({
      volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800, lastSummaries: [],
      arcCheck: { promisedArcState: '她取得议会席位', irreversible: '兄长之死' },
      endingConditionProgress: { gatheredApprox: 2, total: 5, approximate: true },
      paceWarnings: ['第4卷节奏超限：连续 3 卷 fast（快），超过 2 卷上限']
    })
    expect(t).toContain('弧状态对账')
    expect(t).toContain('她取得议会席位')
    expect(t).toContain('终局条件进度：已集约 2/5')
    expect(t).toContain('近似估算')
    expect(t).toContain('不可逆变量落地')
    expect(t).toContain('兄长之死')
    expect(t).toContain('卷纲校验警告')
    expect(t).toContain('连续 3 卷')
  })
  it('对账字段缺省时一个对账段都不出现', () => {
    const t = buildVolumeReport({ volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800, lastSummaries: [] })
    expect(t).not.toContain('弧状态对账')
    expect(t).not.toContain('终局条件进度')
    expect(t).not.toContain('不可逆变量落地')
    expect(t).not.toContain('卷纲校验警告')
  })
  it('终局条件 total 为 0 时不渲染进度行', () => {
    const t = buildVolumeReport({
      volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800, lastSummaries: [],
      endingConditionProgress: { gatheredApprox: 0, total: 0, approximate: true }
    })
    expect(t).not.toContain('终局条件进度')
  })
  it('卷末汇报明暗线交汇核销与提前揭遮问题', () => {
    const t = buildVolumeReport({
      volumeNumber: 2, volumeTitle: '灰烬', chaptersWritten: 10, totalChapters: 15, lastSummaries: [],
      plotLineAudit: {
        status: 'failed', targetCount: 3, exposedCount: 2, missedCount: 1,
        prematureRevealCount: 1, deterministicLeakCount: 1,
        issues: ['计划交汇点漏埋 D1::B2::1', '第 8 章越过暗线遮罩']
      }
    })
    expect(t).toContain('明暗线交汇核销【需处理】')
    expect(t).toContain('2/3 已露头')
    expect(t).toContain('漏埋 1')
    expect(t).toContain('程序泄露闸命中 1')
    expect(t).toContain('D1::B2::1')
  })
})

describe('buildCanonDigest', () => {
  it('汇总主角、角色卡、结局走向、谜底数', () => {
    const t = buildCanonDigest({
      protagonist: '艾琳',
      cards: [{ name: '艾琳' }, { name: '老登' }],
      endingDirection: '她成为守望者',
      mysteries: [{ question: '父亲之死' }],
      foreshadowPlan: [{ content: '旧怀表每天慢一分钟' }]
    })
    expect(t).toContain('艾琳')
    expect(t).toContain('2 张角色卡')
    expect(t).toContain('守望者')
    expect(t).toContain('1 条')
    expect(t).toContain('伏笔计划 1 条')
  })
})
