import { describe, it, expect, beforeEach } from 'vitest'
import { resolveBookFile, setCurrentBookId, resolveBookFileFor, isPipelineStateFile } from './bookPaths'

describe('bookPaths（G8 期1 按书分文件）', () => {
  beforeEach(() => setCurrentBookId(null))
  it('无当前书时全部透传', () => {
    expect(resolveBookFile('auto_novel_state.json')).toBe('auto_novel_state.json')
    expect(resolveBookFile('story_canon.json')).toBe('story_canon.json')
  })
  it('管线私有状态文件按书隔离，全局文件不动', () => {
    setCurrentBookId('book_x')
    expect(resolveBookFile('auto_novel_state.json')).toBe('books/book_x/auto_novel_state.json')
    expect(resolveBookFile('tuning.json')).toBe('books/book_x/tuning.json')
    expect(resolveBookFile('library_index.json')).toBe('library_index.json')
    expect(resolveBookFile('agent_chats_index.json')).toBe('agent_chats_index.json')
    expect(resolveBookFile('factory_config.json')).toBe('factory_config.json')
  })
  it('切书后路径跟书走', () => {
    setCurrentBookId('book_a')
    expect(resolveBookFile('auto_novel_state.json')).toBe('books/book_a/auto_novel_state.json')
    setCurrentBookId('book_b')
    expect(resolveBookFile('auto_novel_state.json')).toBe('books/book_b/auto_novel_state.json')
  })
})

/**
 * G8 期3 的硬障碍：上面那个映射读的是**模块级可变**的"当前书 id"，而且是在
 * IPC 那一刻才解析。两条管线同时跑时，谁最后 setCurrentBookId，谁就把对方的
 * 章节写进自己目录——这是真并发前必须先拆掉的雷。
 *
 * 解法：解析改成显式传 bookId 的纯函数，管线实例各自持有自己的 id。
 * 老的全局映射器保留给视图层（它们看的就是"聚焦书"，语义没变）。
 */
describe('resolveBookFileFor（G8 期3 显式按书解析）', () => {
  it('管线私有状态文件映射到该书目录', () => {
    expect(resolveBookFileFor('book_a', 'auto_novel_state.json')).toBe('books/book_a/auto_novel_state.json')
    expect(resolveBookFileFor('book_b', 'story_canon.json')).toBe('books/book_b/story_canon.json')
  })

  it('两本书解析出互不相同的路径（并发不串门）', () => {
    expect(resolveBookFileFor('book_a', 'world_state.json'))
      .not.toBe(resolveBookFileFor('book_b', 'world_state.json'))
  })

  it('不受全局当前书影响（这正是它存在的理由）', () => {
    setCurrentBookId('book_别的书')
    expect(resolveBookFileFor('book_a', 'auto_novel_state.json')).toBe('books/book_a/auto_novel_state.json')
  })

  it('全局资产不按书分（书库索引/技能是全局的）', () => {
    expect(resolveBookFileFor('book_a', 'library_index.json')).toBe('library_index.json')
    expect(resolveBookFileFor('book_a', 'agent_skills.json')).toBe('agent_skills.json')
  })

  it('没有书 id 时原样返回（未开书阶段）', () => {
    expect(resolveBookFileFor(null, 'auto_novel_state.json')).toBe('auto_novel_state.json')
  })

  it('已经是按书路径的不再二次映射（防 books/x/books/x/）', () => {
    expect(resolveBookFileFor('book_a', 'books/book_b/auto_novel_state.json'))
      .toBe('books/book_b/auto_novel_state.json')
  })

  it('诊断落盘/备份这类非清单文件不按书分', () => {
    expect(resolveBookFileFor('book_a', 'canon_last_failed_核心层.txt')).toBe('canon_last_failed_核心层.txt')
  })

  it('isPipelineStateFile 认得清单内外', () => {
    expect(isPipelineStateFile('publishing_state.json')).toBe(true)
    expect(isPipelineStateFile('library_index.json')).toBe(false)
  })
})
