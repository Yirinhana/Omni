import { describe, it, expect } from 'vitest'
import { checkTuningDoc, type TuningDoc } from './tuning'

/** 造一份全绿的定调文档：road 够长且含动作字，两个元素都落在推导链里。 */
function makeDoc(overrides: Partial<TuningDoc> = {}): TuningDoc {
  return {
    elements: ['灰烬', '幽灵船长'],
    road: '主角用灰烬把将死的世界重新点燃，代价是忘掉自己的名字',
    justification: '幽灵船长世代守着火种，只有他能把灰烬带回死海对岸',
    sellingPoint: {
      concept: '灰烬复燃',
      manifestation: '绿火在灰烬里复燃的那一刻，整片死海被点亮',
      whySticky: '死灰复燃的画面与翻盘爽感直接咬合'
    },
    narrativeStrategy: {
      povPolicy: '主角与读者同等限知',
      suspenseDesign: '船长身份代持，第三卷揭示',
      positioning: '升级流',
      hookSequence: '先被绿火画面吸引，再被船长身份吊住'
    },
    worldEcology: {
      factions: [
        { name: '灯塔会', backing: '守火母题', dyingProof: '灯塔逐座熄灭' }
      ],
      worldDecayEvidence: '港口的灯一座接一座灭掉',
      saviorDemand: '民众要火，神明要祭品',
      routeMap: '开局灰烬灭港→锚点亮灯→幽灵船长立威→原因回收→分卷对抗→终局对话'
    },
    ...overrides
  }
}

describe('checkTuningDoc 原有结构校验', () => {
  it('全绿文档零违规', () => {
    expect(checkTuningDoc(makeDoc())).toEqual([])
  })

  it('缺道路/缺势力仍按原规则报违规', () => {
    const doc = makeDoc({ road: '', worldEcology: { ...makeDoc().worldEcology, factions: [] } })
    const v = checkTuningDoc(doc)
    expect(v.some(s => s.includes('定调缺"道路"'))).toBe(true)
    expect(v.some(s => s.includes('定调缺"世界生态"'))).toBe(true)
  })
})

describe('checkTuningDoc 推托话术禁令（横向三追问兜底）', () => {
  it('任何字段出现「待定」判违规', () => {
    const doc = makeDoc({ justification: '船长的来历待定，但他能把灰烬带回来' })
    const v = checkTuningDoc(doc)
    expect(v.some(s => s.includes('justification') && s.includes('待定'))).toBe(true)
  })

  it('「后续再定」「以后再」同样判违规', () => {
    const a = makeDoc({ road: '主角用灰烬点燃世界，细节后续再定，代价是忘名' })
    const b = makeDoc({ worldEcology: { ...makeDoc().worldEcology, routeMap: '开局灭港→以后再补齐，幽灵船长立威' } })
    expect(checkTuningDoc(a).some(s => s.includes('后续再定'))).toBe(true)
    expect(checkTuningDoc(b).some(s => s.includes('以后再'))).toBe(true)
  })

  it('势力字段里的推托话术也能扫到', () => {
    const doc = makeDoc()
    doc.worldEcology.factions[0].backing = '母题待定'
    expect(checkTuningDoc(doc).some(s => s.includes('灯塔会') && s.includes('待定'))).toBe(true)
  })
})

describe('checkTuningDoc 哲学命题式道路禁令', () => {
  it('短抽象道路（寻找自我）判违规', () => {
    const doc = makeDoc({ road: '寻找自我' })
    expect(checkTuningDoc(doc).some(s => s.includes('哲学命题式'))).toBe(true)
  })

  it('长但无动作字的抽象道路（存在即虚无一类）判违规', () => {
    const doc = makeDoc({ road: '存在的虚无与意义的消解与重生之路，终点是空' })
    expect(checkTuningDoc(doc).some(s => s.includes('哲学命题式'))).toBe(true)
  })

  it('含动作字且够长的具体道路放行', () => {
    const doc = makeDoc({ road: '主角以灰烬为燃料把死海烧回生海，代价是沉掉幽灵船' })
    expect(checkTuningDoc(doc)).toEqual([])
  })
})

describe('checkTuningDoc 核心元素移除测试', () => {
  it('元素在推导链全文查无踪影 → 装饰标签违规', () => {
    const doc = makeDoc({ elements: ['灰烬', '琉璃鲸'] })
    const v = checkTuningDoc(doc)
    expect(v).toContain('元素「琉璃鲸」是装饰标签：移除后推导链不受任何影响')
  })

  it('元素以 2-4 字片段形式出现即算命中（滑窗弱匹配）', () => {
    // "幽灵船长"整体不出现，但 3 字切片"幽灵船"落在 road 里 → 不算装饰标签
    const doc = makeDoc({ road: '主角用灰烬点燃幽灵船的火种，把死海烧回生海' })
    expect(checkTuningDoc(doc)).toEqual([])
  })

  it('单字元素按整体匹配兜底', () => {
    const doc = makeDoc({ elements: ['火'] })
    // justification 里有"火种" → 命中；改成全无"火"字则违规
    expect(checkTuningDoc(doc)).toEqual([])
    const miss = makeDoc({
      elements: ['钥'],
      justification: '幽灵船长世代守着灰烬，只有他能把灰带回死海对岸'
    })
    // routeMap/road/manifestation 里也无"钥"字
    expect(checkTuningDoc(miss).some(s => s.includes('元素「钥」是装饰标签'))).toBe(true)
  })

  it('调性/平台标签不参与移除测试（真机 v37：调性标签误杀定调）', () => {
    const doc = makeDoc({ elements: ['灰烬', '番茄无敌流爽文', '开篇即爽', '战斗干脆'] })
    expect(checkTuningDoc(doc)).toEqual([])
  })

  it('契约类调性标签同样跳过（真机 v38：无cp/独狼误杀定调）', () => {
    const doc = makeDoc({ elements: ['灰烬', '无cp', '独狼'] })
    expect(checkTuningDoc(doc)).toEqual([])
  })
})

describe('coerceTuningDoc 元素清单修剪', () => {
  it('定调师自给的 elements 优先于提取层粗筛（真机 v38：提取层混进调性标签删不掉）', async () => {
    const { coerceTuningDoc } = await import('./tuning')
    const raw = { ...makeDoc(), elements: ['灰烬'] }
    const doc = coerceTuningDoc(raw, ['灰烬', '无cp', '独狼'])!
    expect(doc.elements).toEqual(['灰烬'])
  })

  it('模型没给/给空 elements 时回退到提取层清单', async () => {
    const { coerceTuningDoc } = await import('./tuning')
    const raw = { ...makeDoc() }
    delete (raw as any).elements
    const doc = coerceTuningDoc(raw, ['灰烬', '幽灵船长'])!
    expect(doc.elements).toEqual(['灰烬', '幽灵船长'])
    const doc2 = coerceTuningDoc({ ...makeDoc(), elements: [] }, ['灰烬'])!
    expect(doc2.elements).toEqual(['灰烬'])
  })
})
