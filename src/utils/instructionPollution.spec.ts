import { describe, it, expect } from 'vitest'
import { scanInstructionPollution, collectCanonTerms } from './instructionPollution'
import { createEmptyCanon } from './storyCanon'

describe('scanInstructionPollution', () => {
  const terms = ['幽灵船长', '灰烬复燃', '死海灯典', '伊登']

  it('命中：指令文本出现上一本书人名/机制名', () => {
    const text = '写打脸戏时参照幽灵船长立威章的节奏，灰烬复燃的揭示放在第三卷'
    expect(scanInstructionPollution(text, terms)).toEqual(['幽灵船长', '灰烬复燃'])
  })

  it('命中：英文/拼音术语不区分大小写', () => {
    expect(scanInstructionPollution('像 iden 那样处理', ['Iden'])).toEqual(['Iden'])
  })

  it('不命中：泛用写作规矩不含旧书专有名词', () => {
    const text = '每章结尾必须落在钩子上，对白要带语气词，禁止碎句瀑布'
    expect(scanInstructionPollution(text, terms)).toEqual([])
  })

  it('空术语表：无锚可验，直接返回空', () => {
    expect(scanInstructionPollution('幽灵船长又出现了', [])).toEqual([])
  })

  it('空指令文本返回空', () => {
    expect(scanInstructionPollution('', terms)).toEqual([])
  })

  it('单字术语不纳入扫描（防误报）', () => {
    expect(scanInstructionPollution('他心里窝着一团火', ['火', '灰烬'])).toEqual([])
  })

  it('同一术语多次出现只报一次', () => {
    const text = '伊登出场，伊登拔刀，伊登收刀'
    expect(scanInstructionPollution(text, terms)).toEqual(['伊登'])
  })
})

describe('collectCanonTerms', () => {
  it('提取书名/主角/卡名/别名/花名册并去重', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '伊登'
    canon.cards = [
      { name: '伊登', aliases: ['船长阁下'] },
      { name: '露西亚', aliases: [] }
    ] as any
    canon.roster = [{ name: '奥托' }, { name: '伊登' }] as any
    const terms = collectCanonTerms(canon, '冥渊幽舫')
    expect(terms).toEqual(['冥渊幽舫', '伊登', '船长阁下', '露西亚', '奥托'])
  })

  it('空 canon 返回空表', () => {
    expect(collectCanonTerms(null, '某书')).toEqual([])
    expect(collectCanonTerms(createEmptyCanon())).toEqual([])
  })
})
