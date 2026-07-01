import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useProjectStore } from './project'

// 项目 store 依赖 Tauri IPC；测试里不触发 loadFromFile / saveToFile，只操作纯字段
describe('projectStore · perChapter budget', () => {
  beforeEach(() => { setActivePinia(createPinia()) })

  function seedUsage(store: ReturnType<typeof useProjectStore>, index: number, calls: Array<{ prompt: number; completion: number }>) {
    for (const call of calls) {
      // 用 addChapterUsage 直接塞 usage（不经过 addApiUsage，避免动到 apiUsage）
      store.addChapterUsage(
        { prompt_tokens: call.prompt, completion_tokens: call.completion, total_tokens: call.prompt + call.completion },
        { index, title: `第${index + 1}章` }
      )
    }
  }

  it('returns ok when neither limit is set', () => {
    const store = useProjectStore()
    seedUsage(store, 0, [{ prompt: 5000, completion: 5000 }])
    expect(store.chapterBudgetState(0)).toBe('ok')
  })

  it('returns ok when a chapter has no usage yet', () => {
    const store = useProjectStore()
    store.setPerChapterTokenLimit(10_000)
    expect(store.chapterBudgetState(42)).toBe('ok')
  })

  it('escalates to soft at 85% of the token limit', () => {
    const store = useProjectStore()
    store.setPerChapterTokenLimit(10_000)
    seedUsage(store, 0, [{ prompt: 4500, completion: 4500 }])   // 9000/10000 = 0.9
    expect(store.chapterBudgetState(0)).toBe('soft')
  })

  it('escalates to hard once the token limit is met', () => {
    const store = useProjectStore()
    store.setPerChapterTokenLimit(10_000)
    seedUsage(store, 0, [{ prompt: 6000, completion: 5000 }])   // 11000/10000
    expect(store.chapterBudgetState(0)).toBe('hard')
  })

  it('honours the cost limit when tokens are below their limit', () => {
    const store = useProjectStore()
    store.setPerChapterCostLimit(0.05)   // 5 分钱
    // 默认单价 promptPrice 0.0012 / completionPrice 0.006 元/1K
    // (10000/1000)*0.0012 + (5000/1000)*0.006 = 0.012 + 0.030 = 0.042 元 → 84%
    seedUsage(store, 0, [{ prompt: 10_000, completion: 5000 }])
    expect(store.chapterBudgetState(0)).toBe('ok')
    // 再加一次调用推到 0.084 元 → 超过 0.05 hard
    seedUsage(store, 0, [{ prompt: 10_000, completion: 5000 }])
    expect(store.chapterBudgetState(0)).toBe('hard')
  })

  it('takes the max of token and cost ratios', () => {
    const store = useProjectStore()
    store.setPerChapterTokenLimit(100_000)   // 松
    store.setPerChapterCostLimit(0.01)         // 紧
    seedUsage(store, 0, [{ prompt: 5000, completion: 2000 }])
    // token 7000/100000 = 0.07；cost = 0.006 + 0.012 = 0.018 元 → 1.8x cost limit → hard
    expect(store.chapterBudgetState(0)).toBe('hard')
  })

  it('setters clamp negatives to zero', () => {
    const store = useProjectStore()
    store.setPerChapterTokenLimit(-5)
    store.setPerChapterCostLimit(-1.5)
    expect(store.perChapterTokenLimit).toBe(0)
    expect(store.perChapterCostLimit).toBe(0)
  })
})
