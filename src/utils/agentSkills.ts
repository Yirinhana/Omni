// 庐中技能：东家授意的长期规矩，砚秋每轮 system prompt 都带上（视同硬约束）。
export interface AgentSkill {
  id: string
  name: string
  content: string
  enabled: boolean
  createdAt: string
}

function mkId(): string {
  return `skill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function createSkill(name: string, content: string): AgentSkill {
  return { id: mkId(), name, content, enabled: true, createdAt: new Date().toISOString() }
}

export function formatSkillsForPrompt(skills: AgentSkill[]): string {
  const enabled = skills.filter(s => s.enabled)
  if (!enabled.length) return ''
  const lines = enabled.map(s => `- ${s.name}：${s.content}`)
  return `【庐中技能（东家授意的长期规矩，视同硬约束）】\n${lines.join('\n')}`
}

export function toggleSkill(list: AgentSkill[], id: string, enabled: boolean): AgentSkill[] {
  return list.map(s => (s.id === id ? { ...s, enabled } : s))
}

export function removeSkill(list: AgentSkill[], id: string): AgentSkill[] {
  return list.filter(s => s.id !== id)
}
