import { describe, it, expect } from 'vitest'
import { buildMotivationBlock } from './motivationCard'
import { createEmptyCanon, type StoryCanon } from './storyCanon'

// 造一份含两张卡的 canon：一张四件套+秘密齐全，一张只有部分字段
function makeCanon(): StoryCanon {
  const canon = createEmptyCanon()
  canon.cards = [
    {
      name: '甲', aliases: ['甲某'], role: 'major', attributes: {}, relationships: [],
      motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' },
      want: '想要X', need: '缺Y', fear: '怕失去Z', arc: '最终成为W', secret: '他的真实身份'
    },
    {
      name: '乙', aliases: [], role: 'secondary', attributes: {}, relationships: [],
      motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' },
      want: '想要Q'
    },
    {
      name: '丙', aliases: [], role: 'secondary', attributes: {}, relationships: [],
      motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' }
    }
  ]
  return canon
}

describe('buildMotivationBlock', () => {
  it('写作侧渲染 want/need/fear/arc，默认隔离 secret', () => {
    const out = buildMotivationBlock(makeCanon(), ['甲'])
    expect(out).toContain('【登场人物动机卡')
    expect(out).toContain('- 甲')
    expect(out).toContain('表层想要：想要X')
    expect(out).toContain('深层动机：缺Y')
    expect(out).toContain('最怕失去：怕失去Z')
    expect(out).toContain('结局方向：最终成为W')
    expect(out).not.toContain('只有TA知道')
    expect(out).not.toContain('他的真实身份')
  })

  it('全知审计侧可显式读取 secret', () => {
    const out = buildMotivationBlock(makeCanon(), ['甲'], { includeSecrets: true })
    expect(out).toContain('只有TA知道')
    expect(out).toContain('他的真实身份')
  })

  it('支持按别名匹配，且同名角色只渲染一次', () => {
    const out = buildMotivationBlock(makeCanon(), ['甲某', '甲'])
    expect(out).toContain('- 甲')
    expect(out.match(/- 甲/g)).toHaveLength(1)
  })

  it('只渲染非空字段（乙只有 want）', () => {
    const out = buildMotivationBlock(makeCanon(), ['乙'])
    expect(out).toContain('表层想要：想要Q')
    expect(out).not.toContain('深层动机')
    expect(out).not.toContain('只有TA知道')
  })

  it('四件套与 secret 全空的卡不渲染（丙）', () => {
    expect(buildMotivationBlock(makeCanon(), ['丙'])).toBe('')
  })

  it('匹配不到任何卡 / canon 为空 / 名单为空都返回空串', () => {
    expect(buildMotivationBlock(makeCanon(), ['不存在的人'])).toBe('')
    expect(buildMotivationBlock(null, ['甲'])).toBe('')
    expect(buildMotivationBlock(makeCanon(), [])).toBe('')
  })
})
