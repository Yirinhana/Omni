import { describe, it, expect, beforeEach } from 'vitest'
import { resolveBookFile, setCurrentBookId } from './bookPaths'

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
