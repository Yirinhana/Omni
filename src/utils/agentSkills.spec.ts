import { describe, it, expect } from 'vitest'
import { createSkill, formatSkillsForPrompt, toggleSkill, removeSkill, type AgentSkill } from './agentSkills'

describe('createSkill', () => {
  it('生成带 id/createdAt 的启用技能', () => {
    const s = createSkill('无cp铁律', '全书不写恋爱线')
    expect(s.name).toBe('无cp铁律')
    expect(s.content).toBe('全书不写恋爱线')
    expect(s.enabled).toBe(true)
    expect(s.id).toBeTruthy()
    expect(s.createdAt).toBeTruthy()
  })

  it('每次调用 id 不同', () => {
    const a = createSkill('a', 'x')
    const b = createSkill('b', 'y')
    expect(a.id).not.toBe(b.id)
  })
})

describe('formatSkillsForPrompt', () => {
  it('空数组返回空字符串', () => {
    expect(formatSkillsForPrompt([])).toBe('')
  })

  it('只格式化 enabled 的技能', () => {
    const skills: AgentSkill[] = [
      { id: '1', name: 'A', content: 'content-a', enabled: true, createdAt: 't1' },
      { id: '2', name: 'B', content: 'content-b', enabled: false, createdAt: 't2' }
    ]
    const out = formatSkillsForPrompt(skills)
    expect(out).toContain('content-a')
    expect(out).not.toContain('content-b')
    expect(out).toContain('【庐中技能（东家授意的长期规矩，视同硬约束）】')
  })

  it('全部禁用时返回空字符串', () => {
    const skills: AgentSkill[] = [
      { id: '1', name: 'A', content: 'content-a', enabled: false, createdAt: 't1' }
    ]
    expect(formatSkillsForPrompt(skills)).toBe('')
  })
})

describe('toggleSkill', () => {
  it('按 id 切换 enabled，不改动原数组', () => {
    const list: AgentSkill[] = [
      { id: '1', name: 'A', content: 'x', enabled: true, createdAt: 't1' },
      { id: '2', name: 'B', content: 'y', enabled: true, createdAt: 't2' }
    ]
    const out = toggleSkill(list, '1', false)
    expect(out).not.toBe(list)
    expect(out.find(s => s.id === '1')?.enabled).toBe(false)
    expect(out.find(s => s.id === '2')?.enabled).toBe(true)
    expect(list.find(s => s.id === '1')?.enabled).toBe(true)
  })

  it('id 不存在时返回等价数组', () => {
    const list: AgentSkill[] = [{ id: '1', name: 'A', content: 'x', enabled: true, createdAt: 't1' }]
    const out = toggleSkill(list, 'nope', false)
    expect(out).toEqual(list)
  })
})

describe('removeSkill', () => {
  it('按 id 移除，不改动原数组', () => {
    const list: AgentSkill[] = [
      { id: '1', name: 'A', content: 'x', enabled: true, createdAt: 't1' },
      { id: '2', name: 'B', content: 'y', enabled: true, createdAt: 't2' }
    ]
    const out = removeSkill(list, '1')
    expect(out).not.toBe(list)
    expect(out.length).toBe(1)
    expect(out[0].id).toBe('2')
    expect(list.length).toBe(2)
  })
})
