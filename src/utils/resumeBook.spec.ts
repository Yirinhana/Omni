import { describe, it, expect } from 'vitest'
import { pickResumeBook, type ResumeCandidate } from './resumeBook'

/**
 * G8 期1 留下的真 bug：按书分目录后，根目录的 auto_novel_state.json 不再刷新，
 * 而开机恢复读的正是它——重启应用会读回一份停在"开书那一刻"的陈旧档，
 * 等于**关掉应用就丢当前书**。这违反项目最硬的一条承诺：中途关应用要能续跑。
 *
 * 修法：开机时从 books/ 里挑出该续的那本。挑选规则是纯函数，能测。
 */
describe('pickResumeBook', () => {
  const at = (iso: string, over: Partial<ResumeCandidate> = {}): ResumeCandidate => ({
    bookId: iso, updatedAt: iso, phase: 'writing-chapters', chapters: 3, hasSeed: true, ...over
  })

  it('挑最近动过的那本', () => {
    const picked = pickResumeBook([
      at('2026-07-01T00:00:00Z', { bookId: '旧' }),
      at('2026-07-20T00:00:00Z', { bookId: '新' })
    ])
    expect(picked?.bookId).toBe('新')
  })

  it('没有种子的书不是候选（空目录/半截档）', () => {
    const picked = pickResumeBook([
      at('2026-07-20T00:00:00Z', { bookId: '空壳', hasSeed: false }),
      at('2026-07-01T00:00:00Z', { bookId: '真书' })
    ])
    expect(picked?.bookId).toBe('真书')
  })

  it('未完本优先于已完本——哪怕完本的更近', () => {
    const picked = pickResumeBook([
      at('2026-07-20T00:00:00Z', { bookId: '完本', phase: 'completed' }),
      at('2026-07-10T00:00:00Z', { bookId: '在写' })
    ])
    expect(picked?.bookId).toBe('在写')
  })

  it('全都完本了就挑最近那本（公子多半想看它）', () => {
    const picked = pickResumeBook([
      at('2026-07-10T00:00:00Z', { bookId: '早完', phase: 'completed' }),
      at('2026-07-20T00:00:00Z', { bookId: '晚完', phase: 'completed' })
    ])
    expect(picked?.bookId).toBe('晚完')
  })

  it('空清单返回 null（首次使用，没有书）', () => {
    expect(pickResumeBook([])).toBeNull()
  })

  it('时间戳缺失的排在有时间戳的后面，但仍是候选', () => {
    const picked = pickResumeBook([
      at('', { bookId: '无戳' }),
      at('2026-07-01T00:00:00Z', { bookId: '有戳' })
    ])
    expect(picked?.bookId).toBe('有戳')
    expect(pickResumeBook([at('', { bookId: '只有它' })])?.bookId).toBe('只有它')
  })

  it('出错态也算未完本（它正等着续跑）', () => {
    const picked = pickResumeBook([
      at('2026-07-20T00:00:00Z', { bookId: '完本', phase: 'completed' }),
      at('2026-07-10T00:00:00Z', { bookId: '出错', phase: 'error' })
    ])
    expect(picked?.bookId).toBe('出错')
  })
})
