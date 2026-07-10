// 东家档案：分人物档案的长期记忆，砚秋每轮 system prompt 拼入 activeProfile 那一档。
export interface MemoryEntry {
  id: string
  text: string
  createdAt: string
}

export interface MemoryStore {
  activeProfile: string
  profiles: Record<string, MemoryEntry[]>
}

function mkId(): string {
  return `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function createEntry(text: string): MemoryEntry {
  return { id: mkId(), text, createdAt: new Date().toISOString() }
}

export function addMemory(store: MemoryStore, profile: string, text: string): MemoryStore {
  const existing = store.profiles[profile] || []
  if (existing.some(e => e.text === text)) return store
  return {
    ...store,
    profiles: { ...store.profiles, [profile]: [...existing, createEntry(text)] }
  }
}

export function removeMemory(store: MemoryStore, profile: string, id: string): MemoryStore {
  const existing = store.profiles[profile] || []
  const filtered = existing.filter(e => e.id !== id)
  if (filtered.length === existing.length) return store
  return { ...store, profiles: { ...store.profiles, [profile]: filtered } }
}

export function formatMemoryForPrompt(store: MemoryStore): string {
  const entries = store.profiles[store.activeProfile] || []
  if (!entries.length) return ''
  const lines = entries.map(e => `- ${e.text}`)
  return `【东家档案（长期记忆）】\n${lines.join('\n')}`
}

export function switchProfile(store: MemoryStore, profile: string): MemoryStore {
  const profiles = store.profiles[profile] ? store.profiles : { ...store.profiles, [profile]: [] }
  return { ...store, activeProfile: profile, profiles }
}
