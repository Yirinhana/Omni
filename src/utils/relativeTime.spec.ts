import { describe, it, expect } from 'vitest'
import { relativeTime } from './relativeTime'

describe('relativeTime', () => {
  const now = new Date('2026-07-11T12:00:00.000Z')

  it('returns 刚刚 for under a minute', () => {
    expect(relativeTime('2026-07-11T11:59:30.000Z', now)).toBe('刚刚')
  })

  it('formats minutes ago', () => {
    expect(relativeTime('2026-07-11T11:55:00.000Z', now)).toBe('5分钟前')
  })

  it('formats hours ago', () => {
    expect(relativeTime('2026-07-11T09:00:00.000Z', now)).toBe('3小时前')
  })

  it('formats days ago', () => {
    expect(relativeTime('2026-07-08T12:00:00.000Z', now)).toBe('3天前')
  })

  it('falls back to a date string beyond 30 days', () => {
    expect(relativeTime('2026-05-01T12:00:00.000Z', now)).toBe('2026-05-01')
  })

  it('handles invalid input gracefully', () => {
    expect(relativeTime('', now)).toBe('')
    expect(relativeTime('not-a-date', now)).toBe('')
  })

  it('treats future timestamps as 刚刚 (clock skew tolerance)', () => {
    expect(relativeTime('2026-07-11T12:00:10.000Z', now)).toBe('刚刚')
  })
})
