import { describe, it, expect } from 'vitest'
import { createEntry, addMemory, removeMemory, formatMemoryForPrompt, switchProfile, type MemoryStore } from './agentMemory'

describe('createEntry', () => {
  it('生成带 id/createdAt 的记忆条目', () => {
    const e = createEntry('公子喜欢西幻')
    expect(e.text).toBe('公子喜欢西幻')
    expect(e.id).toBeTruthy()
    expect(e.createdAt).toBeTruthy()
  })

  it('每次调用 id 不同', () => {
    const a = createEntry('a')
    const b = createEntry('b')
    expect(a.id).not.toBe(b.id)
  })
})

describe('addMemory', () => {
  const empty: MemoryStore = { activeProfile: 'default', profiles: { default: [] } }

  it('往 activeProfile 指定的 profile 加一条记忆，不改动原对象', () => {
    const out = addMemory(empty, 'default', '公子喜欢西幻')
    expect(out).not.toBe(empty)
    expect(out.profiles.default.length).toBe(1)
    expect(out.profiles.default[0].text).toBe('公子喜欢西幻')
    expect(empty.profiles.default.length).toBe(0)
  })

  it('同 profile 内相同 text 不重复添加', () => {
    const once = addMemory(empty, 'default', '公子讨厌卡文')
    const twice = addMemory(once, 'default', '公子讨厌卡文')
    expect(twice.profiles.default.length).toBe(1)
  })

  it('profile 不存在时自动新建', () => {
    const out = addMemory(empty, 'wife', '喜欢盘丝洞梗')
    expect(out.profiles.wife?.length).toBe(1)
    expect(out.profiles.default.length).toBe(0)
  })
})

describe('removeMemory', () => {
  it('按 id 从指定 profile 移除，不改动原对象', () => {
    const store = addMemory({ activeProfile: 'default', profiles: { default: [] } }, 'default', 'x')
    const id = store.profiles.default[0].id
    const out = removeMemory(store, 'default', id)
    expect(out).not.toBe(store)
    expect(out.profiles.default.length).toBe(0)
    expect(store.profiles.default.length).toBe(1)
  })

  it('id 不存在时返回等价 store', () => {
    const store: MemoryStore = { activeProfile: 'default', profiles: { default: [{ id: '1', text: 'x', createdAt: 't' }] } }
    const out = removeMemory(store, 'default', 'nope')
    expect(out.profiles.default).toEqual(store.profiles.default)
  })
})

describe('formatMemoryForPrompt', () => {
  it('只格式化 activeProfile 的记忆', () => {
    const store: MemoryStore = {
      activeProfile: 'default',
      profiles: {
        default: [{ id: '1', text: '公子喜欢西幻', createdAt: 't' }],
        wife: [{ id: '2', text: '喜欢盘丝洞梗', createdAt: 't' }]
      }
    }
    const out = formatMemoryForPrompt(store)
    expect(out).toContain('公子喜欢西幻')
    expect(out).not.toContain('喜欢盘丝洞梗')
    expect(out).toContain('【东家档案（长期记忆）】')
  })

  it('activeProfile 无记忆时返回空字符串', () => {
    expect(formatMemoryForPrompt({ activeProfile: 'default', profiles: { default: [] } })).toBe('')
  })

  it('activeProfile 指向不存在的 profile 时返回空字符串', () => {
    expect(formatMemoryForPrompt({ activeProfile: 'ghost', profiles: { default: [] } })).toBe('')
  })
})

describe('switchProfile', () => {
  it('切换 activeProfile', () => {
    const store: MemoryStore = { activeProfile: 'default', profiles: { default: [], wife: [] } }
    const out = switchProfile(store, 'wife')
    expect(out.activeProfile).toBe('wife')
    expect(out).not.toBe(store)
  })

  it('目标 profile 不存在时自动新建空档案', () => {
    const store: MemoryStore = { activeProfile: 'default', profiles: { default: [] } }
    const out = switchProfile(store, 'newperson')
    expect(out.activeProfile).toBe('newperson')
    expect(out.profiles.newperson).toEqual([])
  })
})

// ── 本书档案（书籍级记忆层）──
import { addBookMemory, removeBookMemory, findBookMemory, formatBookMemoryForPrompt } from './agentMemory'

describe('本书档案（书籍级记忆）', () => {
  const empty: MemoryStore = { activeProfile: 'default', profiles: { default: [] } }

  it('加/查/删本书记忆，旧数据无 books 字段也安全', () => {
    let s = addBookMemory(empty, 'book_1', '第三章起主角失明')
    expect(s.books?.book_1?.length).toBe(1)
    const id = s.books!.book_1[0].id
    expect(findBookMemory(s, 'book_1', id)?.text).toBe('第三章起主角失明')
    s = removeBookMemory(s, 'book_1', id)
    expect(s.books?.book_1?.length).toBe(0)
    expect(findBookMemory(s, 'book_1', id)).toBeNull()
  })

  it('书籍之间隔离：book_2 看不到 book_1 的记忆', () => {
    const s = addBookMemory(empty, 'book_1', '无cp')
    expect(formatBookMemoryForPrompt(s, 'book_1')).toContain('无cp')
    expect(formatBookMemoryForPrompt(s, 'book_2')).toBe('')
    expect(formatBookMemoryForPrompt(s, null)).toBe('')
  })

  it('同书重复文本不重复记', () => {
    let s = addBookMemory(empty, 'book_1', '无cp')
    s = addBookMemory(s, 'book_1', '无cp')
    expect(s.books?.book_1?.length).toBe(1)
  })

  it('本书档案与东家档案互不干扰', () => {
    let s = addMemory(empty, 'default', '公子喜欢西幻')
    s = addBookMemory(s, 'book_1', '主角姓林')
    expect(formatMemoryForPrompt(s)).toContain('公子喜欢西幻')
    expect(formatMemoryForPrompt(s)).not.toContain('主角姓林')
    expect(formatBookMemoryForPrompt(s, 'book_1')).toContain('主角姓林')
  })
})
