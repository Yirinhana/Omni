import { describe, it, expect } from 'vitest'
import { AGENT_TOOL_SCHEMAS, buildToolsParam } from './agentToolSchemas'
import { ACTION_NAMES } from './agentActions'

function schemaOf(name: string) {
  const s = AGENT_TOOL_SCHEMAS.find(t => t.function.name === name)
  expect(s, `缺少工具 schema：${name}`).toBeTruthy()
  return s!
}

describe('agentToolSchemas', () => {
  it('覆盖 agentActions 全部工具 + present_options', () => {
    expect(AGENT_TOOL_SCHEMAS.length).toBe(ACTION_NAMES.length + 1)
    for (const name of ACTION_NAMES) schemaOf(name)
    schemaOf('present_options')
  })

  it('每个工具都有 name/description/parameters（OpenAI tools 格式）', () => {
    for (const t of AGENT_TOOL_SCHEMAS) {
      expect(t.type).toBe('function')
      expect(typeof t.function.name).toBe('string')
      expect(t.function.name.trim()).not.toBe('')
      expect(typeof t.function.description).toBe('string')
      expect(t.function.description.trim()).not.toBe('')
      expect(t.function.parameters).toBeTruthy()
      expect(t.function.parameters.type).toBe('object')
    }
    // 名字无重复
    const names = AGENT_TOOL_SCHEMAS.map(t => t.function.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('present_options 的 options 数组结构（label/send 必填，≤4 条）', () => {
    const p = schemaOf('present_options').function.parameters as any
    expect(p.required).toContain('options')
    expect(p.properties.options.type).toBe('array')
    expect(p.properties.options.maxItems).toBe(4)
    expect(p.properties.options.items.type).toBe('object')
    expect(p.properties.options.items.required).toEqual(['label', 'send'])
    expect(p.properties.options.items.properties.label.type).toBe('string')
    expect(p.properties.options.items.properties.send.type).toBe('string')
  })

  it('关键工具的必填字段对齐 validateAction', () => {
    const requiredOf = (name: string) =>
      ((schemaOf(name).function.parameters as any).required ?? []) as string[]
    expect(requiredOf('set_seed')).toContain('seed')
    expect(requiredOf('rewrite_chapter')).toContain('number')
    expect(requiredOf('update_plan')).toContain('steps')
    expect(requiredOf('remember')).toContain('text')
    expect(requiredOf('inject_viewpoint')).toEqual(['text', 'scope'])
    expect(requiredOf('read_chapter')).toContain('number')
    expect(requiredOf('update_role_config')).toContain('role')
    // set_seed 内层必填：seedSentence/genre/targetChapters
    const seedReq = (schemaOf('set_seed').function.parameters as any).properties.seed.required
    expect(seedReq).toEqual(['seedSentence', 'genre', 'targetChapters'])
    const seedProps = (schemaOf('set_seed').function.parameters as any).properties.seed.properties
    expect(seedProps.targetVolumes.maximum).toBe(20)
    expect(seedProps.volumeChapterTargets.items.minimum).toBe(1)
  })

  it('buildToolsParam 返回 tools 数组', () => {
    const tools = buildToolsParam()
    expect(Array.isArray(tools)).toBe(true)
    expect(tools.length).toBe(AGENT_TOOL_SCHEMAS.length)
    expect(tools[0]).toBe(AGENT_TOOL_SCHEMAS[0])
  })
})
