import { describe, expect, it } from 'vitest'
import { evidenceInText, evidenceSkeleton } from './evidenceMatch'

describe('evidenceMatch', () => {
  const chapter = '陈炬握紧刀柄。\n「装备。」\n一把匕首出现在他手里，刀刃泛着冷光。'

  it('跨段/跨标点引证可采信（骨架相同）', () => {
    expect(evidenceInText('装备。一把匕首出现在他手里', chapter)).toBe(true)
  })

  it('审计员用斜杠拼接的引证可采信（真机 v42）', () => {
    expect(evidenceInText('装备。/一把匕首出现在他手里', chapter)).toBe(true)
  })

  it('编造的人名/事件照样拒', () => {
    expect(evidenceInText('黑雀一枪打穿了陈炬的胸口', chapter)).toBe(false)
  })

  it('空证据拒', () => {
    expect(evidenceInText('', chapter)).toBe(false)
    expect(evidenceSkeleton('，。！？')).toBe('')
  })
})

describe('matchEvidence 三级（v43 截断缝合/轻微改写）', () => {
  const body = '陈炬的瞳孔猛地一缩。\n「你杀了他。」\n雷横笑了。\n「那你以为呢？」'

  it('截断缝合引证：分段皆中判 exact', async () => {
    const { matchEvidence } = await import('./evidenceMatch')
    expect(matchEvidence('陈炬的瞳孔猛地一缩。「你杀了他。」「那你…', body)).toBe('exact')
  })

  it('轻微改写（个别字词替换）：fuzzy 采信', async () => {
    const { matchEvidence } = await import('./evidenceMatch')
    // 把「猛地一缩」改成「猛然一缩」、「笑了」改成「笑了一声」——整体仍高度相似
    expect(matchEvidence('陈炬的瞳孔猛然一缩。「你杀了他。」雷横笑了一声。「那你以为呢？」', body)).toBe('fuzzy')
  })

  it('重度缝合/编造：拒', async () => {
    const { matchEvidence } = await import('./evidenceMatch')
    expect(matchEvidence('陈炬拔出黑刀冲向雷横，一刀斩下了他的头颅', body)).toBe(null)
    expect(matchEvidence('苏晚在帐篷里等着他回来，手里攥着那枚旧滤芯', body)).toBe(null)
  })

  it('布尔版与三级版一致', async () => {
    const { matchEvidence, evidenceInText: inText } = await import('./evidenceMatch')
    expect(inText('陈炬的瞳孔猛地一缩。「你杀了他。」「那你…', body)).toBe(true)
    expect(matchEvidence('', body)).toBe(null)
  })
})
