// 写法资产池（C-5，G10 遗留 / 归 G7.9 技能飞轮范围）。
//
// 此前网文手法库是 styleExemplar.ts 里一个硬编码常量 STYLE_METHOD_BLOCK：
// 拆书官/采风使提炼出新写法没地方放，也没法针对某本书停用不合适的手法
// （无 cp 的书用不上感情线钩子、正剧用不上吐槽腔）。
//
// 资产化 = 常量变数据：可增删、可启停、可绑到具体书。默认全启用，行为与硬编码时代一致。

export const WRITING_METHODS_FILE = 'writing_methods.json'

export interface WritingMethod {
  id: string
  name: string
  content: string
  enabled: boolean
  /** 绑定到某本书；不给则全局生效 */
  bookId?: string
  createdAt: string
}

function mkId(): string {
  return `wm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

/** 出厂手法池：内容逐字取自原 STYLE_METHOD_BLOCK，迁移不掉料。 */
export const DEFAULT_WRITING_METHODS: readonly WritingMethod[] = [
  {
    id: 'wm-hook', name: '钩子技法', enabled: true, createdAt: '',
    content: '章首三百字内必须出一个"变数"（新冲突/新信息/新人物/金手指触发），禁止先铺环境；章尾钩三选一——危机顶脸、真相露一角、关系变天，不许用"敬请期待"式空钩'
  },
  {
    id: 'wm-twist', name: '反转工具箱', enabled: true, createdAt: '',
    content: '信息差反转（读者早知道角色不知道）、身份反转（自己人是对面的人）、代价反转（以为是好处其实是债）——每卷至少一次，提前三章埋'
  },
  {
    id: 'wm-emotion', name: '情绪弧线', enabled: true, createdAt: '',
    content: '压抑→蓄力→爆发→余韵四拍循环，单章内至少完成一个微循环；爽点必须"先给憋屈再给兑现"，白给的爽没人记得住'
  },
  {
    id: 'wm-dialogue', name: '对白写法', enabled: true, createdAt: '',
    content: '拌嘴推进信息，汇报推进事务，沉默推进关系——三种对白分工，不许用对白复述读者已知的事'
  }
]

function normalize(value: unknown): WritingMethod | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const name = String(raw.name || '').trim()
  const content = String(raw.content || '').trim()
  if (!name || !content) return null
  return {
    id: String(raw.id || mkId()),
    name,
    content,
    enabled: raw.enabled !== false,
    bookId: raw.bookId ? String(raw.bookId) : undefined,
    createdAt: String(raw.createdAt || '')
  }
}

/** 读盘。空/坏数据回落到出厂池——手法库不该因为一次写坏就凭空消失。 */
export function parseWritingMethods(raw: string): WritingMethod[] {
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_WRITING_METHODS]
    const list = parsed.map(normalize).filter((x): x is WritingMethod => x !== null)
    return list.length ? list : [...DEFAULT_WRITING_METHODS]
  } catch {
    return [...DEFAULT_WRITING_METHODS]
  }
}

export function addWritingMethod(list: readonly WritingMethod[], name: string, content: string, bookId?: string): WritingMethod[] {
  return [...list, { id: mkId(), name, content, enabled: true, bookId, createdAt: new Date().toISOString() }]
}

/** 停用只是不进 prompt，写法本身留着——将来可能又用得上。 */
export function toggleWritingMethod(list: readonly WritingMethod[], id: string, enabled: boolean): WritingMethod[] {
  return list.map(x => (x.id === id ? { ...x, enabled } : x))
}

export function removeWritingMethod(list: readonly WritingMethod[], id: string): WritingMethod[] {
  return list.filter(x => x.id !== id)
}

/** 渲染进 prompt：只出启用的；绑书手法只对那本书出。 */
export function formatMethodsForPrompt(list: readonly WritingMethod[], bookId: string | null): string {
  const usable = list.filter(x => x.enabled && (!x.bookId || x.bookId === bookId))
  if (!usable.length) return ''
  const lines = usable.map(x => `· ${x.name}：${x.content}`)
  return `【网文手法库（写章纲与正文都按此用料）】\n${lines.join('\n')}`
}
