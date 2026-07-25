import { describe, it, expect } from 'vitest'
import { DISPATCH_ROLES, DISPATCH_ROLE_NAMES, isDispatchRole, buildDispatchUserMsg } from './dispatchRoles'

describe('dispatchRoles 岗位定义', () => {
  it('五个岗位齐备且字段完整（含拆书官）', () => {
    expect(DISPATCH_ROLE_NAMES.sort()).toEqual(['decomposer', 'editor', 'polisher', 'scout', 'structor'].sort())
    for (const def of Object.values(DISPATCH_ROLES)) {
      expect(def.label).toBeTruthy()
      expect(def.modelRole).toBeTruthy()
      expect(def.system.length).toBeGreaterThan(20)
      expect(def.maxTokens).toBeGreaterThan(1000)
    }
  })

  it('只有采风使联网', () => {
    expect(DISPATCH_ROLES.scout.webSearch).toBe(true)
    expect(DISPATCH_ROLES.polisher.webSearch).toBe(false)
    expect(DISPATCH_ROLES.editor.webSearch).toBe(false)
    expect(DISPATCH_ROLES.structor.webSearch).toBe(false)
  })

  it('isDispatchRole 守卫', () => {
    expect(isDispatchRole('polisher')).toBe(true)
    expect(isDispatchRole('nobody')).toBe(false)
  })

  it('buildDispatchUserMsg 组装任务书与材料', () => {
    const msg = buildDispatchUserMsg('scout', '查番茄热门题材', '背景：写西幻', '1. 结果A\n2. 结果B')
    expect(msg).toContain('【任务书】查番茄热门题材')
    expect(msg).toContain('【材料】')
    expect(msg).toContain('【联网检索结果（系统代搜）】')
  })

  it('无材料时不出现材料块', () => {
    const msg = buildDispatchUserMsg('polisher', '写一段打斗')
    expect(msg).not.toContain('【材料】')
    expect(msg).not.toContain('【联网检索结果')
  })
})
