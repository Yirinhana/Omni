import { describe, expect, it } from 'vitest'
import {
  buildChapterAuthorityIndex,
  claimsStillPresent,
  reconcileChapterClaims,
  validateChapterClaims,
  withInventionRemovals,
  type ChapterClaim,
  type GroundingExtractedClaim
} from './spikeClaimLedger'

const noInventions: [] = []

describe('buildChapterAuthorityIndex', () => {
  it('第 1 章收录读者已知事实与本章契约，排除隐藏事实与锁定结局', () => {
    const index = buildChapterAuthorityIndex(1, [], noInventions)
    expect(index.ids.has('fact:rusting-key')).toBe(true)
    expect(index.ids.has('contract:mustHappen[2]')).toBe(true)
    expect(index.ids.has('role:lin-yan:belief:lin-yan:1')).toBe(true)
    expect(index.ids.has('cue:lin-yan:1')).toBe(true)
    expect(index.ids.has('fact:forgetting-office')).toBe(false)
    expect(index.ids.has('fact:key-truth')).toBe(false)
    expect(index.normalizedCorpus).not.toContain('回声井')
    expect(index.normalizedCorpus).not.toContain('索引合金')
  })

  it('角色知识包的原生 ref 形态可直接作为来源引用（真机暴露的别名摩擦）', () => {
    const index = buildChapterAuthorityIndex(1, [], noInventions)
    expect(index.ids.has('belief:lin-yan:1')).toBe(true)
    expect(index.ids.has('private-cue:1:lin-yan:1')).toBe(true)
    expect(index.ids.has('role:lin-yan:belief:lin-yan:1')).toBe(true)
  })

  it('earliestReaderChapter 晚于本章的事实不入索引', () => {
    expect(buildChapterAuthorityIndex(1, [], noInventions).ids.has('fact:archive-anomaly')).toBe(false)
    expect(buildChapterAuthorityIndex(2, [], noInventions).ids.has('fact:archive-anomaly')).toBe(true)
  })

  it('已提交章节与更早章节 adopt 的新发明入索引，本章及之后的不入', () => {
    const prior = [{ index: 1, title: '每天生锈的钥匙', summary: '摘要', endingState: '结束', tail: '尾部' }]
    const inventions = [
      { id: 'invention:1:1', chapterIndex: 1, quote: '门口的旧风铃', reason: '砚秋已采纳' },
      { id: 'invention:2:1', chapterIndex: 2, quote: '不该出现', reason: '本章产物' }
    ]
    const index = buildChapterAuthorityIndex(2, prior, inventions)
    expect(index.ids.has('prior:1:summary')).toBe(true)
    expect(index.ids.has('invention:1:1')).toBe(true)
    expect(index.ids.has('invention:2:1')).toBe(false)
  })
})

describe('validateChapterClaims', () => {
  const index = buildChapterAuthorityIndex(1, [], noInventions)
  const text = '林砚记得姐姐留下的旧钥匙每天清晨重新长出薄锈。'

  it('标点与省略号差异不阻断逐字匹配（真机暴露的引证摩擦），换词改写仍拒绝', () => {
    const claims: ChapterClaim[] = [{
      quote: '……旧钥匙每天清晨，重新长出薄锈',
      category: 'object-origin',
      sourceRefs: ['fact:rusting-key']
    }]
    expect(validateChapterClaims(claims, text, index)).toEqual([])
    const paraphrased: ChapterClaim[] = [{
      quote: '旧钥匙每天早晨重新长出薄锈',
      category: 'object-origin',
      sourceRefs: ['fact:rusting-key']
    }]
    expect(validateChapterClaims(paraphrased, text, index).length).toBeGreaterThan(0)
  })

  it('引证逐字在正文且来源有效时通过', () => {
    const claims: ChapterClaim[] = [{
      quote: '旧钥匙每天清晨重新长出薄锈',
      category: 'object-origin',
      sourceRefs: ['fact:rusting-key']
    }]
    expect(validateChapterClaims(claims, text, index)).toEqual([])
  })

  it('伪造引证（不在正文）被拒', () => {
    const claims: ChapterClaim[] = [{ quote: '他用WD-40擦过凹槽', category: 'past-event', sourceRefs: ['fact:rusting-key'] }]
    expect(validateChapterClaims(claims, text, index).length).toBeGreaterThan(0)
  })

  it('引用不存在或被排除的 source id 被拒', () => {
    const claims: ChapterClaim[] = [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: ['fact:key-truth'] }]
    expect(validateChapterClaims(claims, text, index).length).toBeGreaterThan(0)
  })

  it('非发明申报必须至少一个来源；发明申报带有效来源时按 sourced 归一化不报错', () => {
    expect(validateChapterClaims(
      [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: [] }], text, index
    ).length).toBeGreaterThan(0)
    expect(validateChapterClaims(
      [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: ['fact:rusting-key'], newInvention: true }], text, index
    )).toEqual([])
  })

  it('claims 非数组或类别非法被拒', () => {
    expect(validateChapterClaims('x', text, index).length).toBeGreaterThan(0)
    expect(validateChapterClaims([{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'vibe', sourceRefs: ['fact:rusting-key'] }], text, index).length).toBeGreaterThan(0)
  })
})

describe('reconcileChapterClaims', () => {
  const index = buildChapterAuthorityIndex(1, [], noInventions)
  const sourced: GroundingExtractedClaim = {
    quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin',
    verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '权威事实原文'
  }
  const unsourced: GroundingExtractedClaim = {
    quote: '她那天穿的是那件洗得发白的藏青色外套', category: 'past-event',
    verdict: 'unsourced', sourceRefs: [], note: '无任何来源'
  }

  it('全部 sourced 时批准且无待裁发明', () => {
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [sourced], index })
    expect(result.review.approved).toBe(true)
    expect(result.review.dimension).toBe('grounding')
    expect(result.pendingInventions).toEqual([])
  })

  it('未申报且无来源 → UNDECLARED_UNSOURCED_CLAIM high，审查拒绝', () => {
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [unsourced], index })
    expect(result.review.approved).toBe(false)
    expect(result.review.findings.some(item => item.code === 'UNDECLARED_UNSOURCED_CLAIM' && item.severity === 'high')).toBe(true)
    expect(result.review.requiredRevisions.length).toBeGreaterThan(0)
  })

  it('申报为 new-invention 的无来源主张进入待裁清单而非 finding', () => {
    const writerClaims: ChapterClaim[] = [{
      quote: '洗得发白的藏青色外套', category: 'past-event', sourceRefs: [], newInvention: true
    }]
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims, extracted: [unsourced], index })
    expect(result.review.approved).toBe(true)
    expect(result.pendingInventions).toHaveLength(1)
    expect(result.pendingInventions[0].quote).toContain('藏青色外套')
  })

  it('写作方申报的发明即使凭证官漏看也进待裁清单（申报即登记）', () => {
    const writerClaims: ChapterClaim[] = [{ quote: '门口的旧风铃', category: 'object-origin', sourceRefs: [], newInvention: true }]
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims, extracted: [], index })
    expect(result.pendingInventions).toHaveLength(1)
  })

  it('带有效来源的 new-invention 申报按 sourced 处理，不进待裁清单', () => {
    const writerClaims: ChapterClaim[] = [{
      quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin',
      sourceRefs: ['fact:rusting-key'], newInvention: true
    }]
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims, extracted: [], index })
    expect(result.pendingInventions).toEqual([])
    expect(result.review.approved).toBe(true)
  })

  it('由裁决片段与旧句拼接的主张按分片覆盖豁免，真正的新造句仍拦（终末拼接回归）', () => {
    const previousText = [
      '有两个人坐这个位置，两个人用同一只碗，坐在同一个地方，吃了很多年早饭。',
      '回执：已把"两个人用同一只碗"修改为"两个人各自用自己的碗"。'
    ].join('\n')
    const spliced: GroundingExtractedClaim = {
      quote: '两个人各自用自己的碗，坐在同一个地方，吃了很多年早饭',
      category: 'habit-relation', verdict: 'unsourced', sourceRefs: [], note: '习惯主张'
    }
    const splicedResult = reconcileChapterClaims({
      chapterIndex: 1, writerClaims: [], extracted: [spliced], index, previousText
    })
    expect(splicedResult.review.approved).toBe(true)
    const novel: GroundingExtractedClaim = {
      quote: '他昨天刚从省城的旧货市场淘回来一批黄铜锁芯', category: 'past-event',
      verdict: 'unsourced', sourceRefs: [], note: '全新往事'
    }
    const novelResult = reconcileChapterClaims({
      chapterIndex: 1, writerClaims: [], extracted: [novel], index, previousText
    })
    expect(novelResult.review.approved).toBe(false)
  })

  it('已在上一轮裁决文本中存在的无来源主张不再回溯翻案（终点闸随机死刑回归）', () => {
    const previousText = '柜门打开。里面是空的。是那种本来就空无一物的空。'
    const lateExtract: GroundingExtractedClaim = {
      quote: '是那种本来就空无一物的空', category: 'causal-conclusion',
      verdict: 'unsourced', sourceRefs: [], note: '历史空置判断无来源'
    }
    const result = reconcileChapterClaims({
      chapterIndex: 1, writerClaims: [], extracted: [lateExtract], index, previousText
    })
    expect(result.review.approved).toBe(true)
    expect(result.review.findings.some(item => item.severity === 'high')).toBe(false)
    const fresh = reconcileChapterClaims({
      chapterIndex: 1, writerClaims: [], extracted: [lateExtract], index,
      previousText: '柜门打开，里面堆着杂物。'
    })
    expect(fresh.review.approved).toBe(false)
  })

  it('凭证官自称 sourced 但引用无效 id → 防御性降级为 finding', () => {
    const fake: GroundingExtractedClaim = { ...sourced, sourceRefs: ['fact:key-truth'] }
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [fake], index })
    expect(result.review.approved).toBe(false)
    expect(result.review.findings.some(item => item.code === 'UNVERIFIED_SOURCE_REF')).toBe(true)
  })
})

describe('withInventionRemovals', () => {
  it('remove 裁定强制 approved=false 并追加 REMOVE_INVENTION_n 返修项', () => {
    const decision = {
      chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: [],
      inventionRulings: [
        { quote: '门口的旧风铃', ruling: 'adopt' as const, reason: '无害且有戏剧价值' },
        { quote: '藏青色外套', ruling: 'remove' as const, reason: '反向固化人物旧事' }
      ]
    }
    const pending = [
      { quote: '门口的旧风铃', category: 'object-origin' as const, note: '' },
      { quote: '藏青色外套', category: 'past-event' as const, note: '' }
    ]
    const result = withInventionRemovals(decision, pending)
    expect(result.decision.approved).toBe(false)
    expect(result.decision.requiredRevisions.some(item => item.code === 'REMOVE_INVENTION_2')).toBe(true)
    expect(result.removedQuotes).toEqual(['藏青色外套'])
  })

  it('全部 adopt 时裁决原样返回', () => {
    const decision = {
      chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: [],
      inventionRulings: [{ quote: '门口的旧风铃', ruling: 'adopt' as const, reason: '采纳' }]
    }
    const result = withInventionRemovals(decision, [{ quote: '门口的旧风铃', category: 'object-origin', note: '' }])
    expect(result.decision.approved).toBe(true)
    expect(result.removedQuotes).toEqual([])
  })
})

describe('claimsStillPresent', () => {
  const extracted: GroundingExtractedClaim[] = [
    { quote: '旧客运站停运三年了', category: 'object-origin', verdict: 'unsourced', sourceRefs: [], note: '权威来源中没有该细节' },
    { quote: '林砚留下锈样', category: 'past-event', verdict: 'unsourced', sourceRefs: [], note: '无来源' }
  ]

  it('只保留引证仍逐字留在当前正文的提取条目（已删除/改写的不再追责）', () => {
    const kept = claimsStillPresent(extracted, '林砚留下锈样，决定核对旧照片。')
    expect(kept.map(item => item.quote)).toEqual(['林砚留下锈样'])
    expect(claimsStillPresent(extracted, '全部改写后的正文。')).toEqual([])
  })

  it('引证匹配按归一化规则忽略空白与标点', () => {
    const kept = claimsStillPresent(extracted, '旧客运站，停运三年了。雨还在下。')
    expect(kept.map(item => item.quote)).toEqual(['旧客运站停运三年了'])
  })
})
