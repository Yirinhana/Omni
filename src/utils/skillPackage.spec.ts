import { describe, it, expect } from 'vitest'
import { parseSkillPackage, formatSkillPackage } from './skillPackage'

describe('skillPackage（G11 技能包格式）', () => {
  it('frontmatter 解析：name/description/version + 正文', () => {
    const raw = '---\nname: 主人文风\ndescription: 花影翊柠的笔法规则\nversion: "2"\n---\n\n正文第一条规则。\n第二条。'
    const r = parseSkillPackage(raw)
    expect(r.meta?.name).toBe('主人文风')
    expect(r.meta?.description).toBe('花影翊柠的笔法规则')
    expect(r.meta?.version).toBe('2')
    expect(r.body).toBe('正文第一条规则。\n第二条。')
  })
  it('无 frontmatter 按整篇正文（向后兼容）', () => {
    const r = parseSkillPackage('就是一段普通文本')
    expect(r.meta).toBeNull()
    expect(r.body).toBe('就是一段普通文本')
  })
  it('frontmatter 缺 name 不认定 meta', () => {
    const r = parseSkillPackage('---\ndescription: 只有描述\n---\n正文')
    expect(r.meta).toBeNull()
  })
  it('序列化→解析往返一致', () => {
    const text = formatSkillPackage({ name: '拷问规则', description: '六支', version: '3' }, '规则一\n规则二')
    const r = parseSkillPackage(text)
    expect(r.meta?.name).toBe('拷问规则')
    expect(r.body).toBe('规则一\n规则二')
  })
})
