// 分层记忆：两层。
// ① 东家档案（profiles）：跨书的用户偏好/习惯/忌讳，分人物档案。
// ② 本书档案（books）：只跟某一本书走的剧情拍板、风格要求、本书专属规矩——
//    换书不带过去，压缩对话历史也压不掉（自主 agent 的跨会话记忆层，交接文档第二步）。
// 每轮 system prompt 拼入 activeProfile 那档 + 当前书那档。
export interface MemoryEntry {
  id: string
  text: string
  createdAt: string
}

export interface MemoryStore {
  activeProfile: string
  profiles: Record<string, MemoryEntry[]>
  /** 书籍级记忆：library bookId → entries。旧数据没有此字段，一律按空处理。 */
  books?: Record<string, MemoryEntry[]>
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

// ── 本书档案（书籍级记忆层）──

export function addBookMemory(store: MemoryStore, bookId: string, text: string): MemoryStore {
  const books = store.books || {}
  const existing = books[bookId] || []
  if (existing.some(e => e.text === text)) return store
  return { ...store, books: { ...books, [bookId]: [...existing, createEntry(text)] } }
}

export function removeBookMemory(store: MemoryStore, bookId: string, id: string): MemoryStore {
  const books = store.books || {}
  const existing = books[bookId] || []
  const filtered = existing.filter(e => e.id !== id)
  if (filtered.length === existing.length) return store
  return { ...store, books: { ...books, [bookId]: filtered } }
}

/** 在本书档案里按 id 找一条记忆（forget 双层查找用）。 */
export function findBookMemory(store: MemoryStore, bookId: string, id: string): MemoryEntry | null {
  return (store.books?.[bookId] || []).find(e => e.id === id) || null
}

export function formatBookMemoryForPrompt(store: MemoryStore, bookId: string | null): string {
  if (!bookId) return ''
  const entries = store.books?.[bookId] || []
  if (!entries.length) return ''
  const lines = entries.map(e => `- ${e.text}`)
  return `【本书档案（只对这本书生效的记忆）】\n${lines.join('\n')}`
}
