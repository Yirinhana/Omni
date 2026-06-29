import { defineStore } from 'pinia'
import { ref } from 'vue'

interface AgentInfo {
  id: string
  displayName: string
  icon: string
  color: string
  phase: string
  status: 'idle' | 'working' | 'error'
  online: boolean
}

export const useAgentStore = defineStore('agent', () => {
  // ★ 直连 LLM API 模式 — 无端口概念，agents 始终在线
  const agents = ref<AgentInfo[]>([
    { id: 'editor', displayName: '编辑', icon: '📝', color: '#8b5cf6', phase: '出版工厂', status: 'idle', online: true },
    { id: 'architect', displayName: '编剧', icon: '🎭', color: '#f59e0b', phase: '剧本工厂', status: 'idle', online: true },
    { id: 'critic', displayName: '审稿', icon: '🔍', color: '#3b82f6', phase: '剧本工厂', status: 'idle', online: true },
    { id: 'master_director', displayName: '总导演', icon: '🎬', color: '#8b5cf6', phase: '演绎工厂', status: 'idle', online: true },
    { id: 'actor_a', displayName: '演员A', icon: '🎪', color: '#ec4899', phase: '演绎工厂', status: 'idle', online: true },
    { id: 'actor_b', displayName: '演员B', icon: '🎭', color: '#14b8a6', phase: '演绎工厂', status: 'idle', online: true },
    { id: 'auditor_prime', displayName: '监制', icon: '👁️', color: '#ef4444', phase: '全流程', status: 'idle', online: true },
    { id: 'chronicler', displayName: '史官', icon: '✍️', color: '#22c55e', phase: '演绎工厂', status: 'idle', online: true }
  ])

  function setAgentStatus(id: string, status: 'idle' | 'working' | 'error') {
    const a = agents.value.find(a => a.id === id)
    if (a) a.status = status
  }

  return { agents, setAgentStatus }
})
