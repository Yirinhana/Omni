import { describe, it, expect } from 'vitest'
import {
  createDefaultStudioBible,
  normalizeStudioBible,
  formatStudioBibleForPrompt,
  countStudioBibleEntries,
  STUDIO_BIBLE_SECTIONS
} from './novelStudioArchitecture'

describe('StudioBible defaults & normalization', () => {
  it('creates empty section arrays', () => {
    const b = createDefaultStudioBible()
    expect(b.version).toBe(1)
    for (const s of STUDIO_BIBLE_SECTIONS) {
      expect(Array.isArray(b[s.key])).toBe(true)
      expect(b[s.key]).toEqual([])
    }
  })

  it('normalizes partial input by falling back to defaults', () => {
    const b = normalizeStudioBible({ characters: [{ id: '1', name: '主角', content: 'x' }] } as any)
    expect(b.characters).toHaveLength(1)
    expect(b.worldRules).toEqual([])
    expect(b.version).toBe(1)
  })

  it('drops garbage array fields safely', () => {
    const b = normalizeStudioBible({ characters: 'not an array' } as any)
    expect(b.characters).toEqual([])
  })
})

describe('formatStudioBibleForPrompt', () => {
  it('renders only non-empty sections', () => {
    const b = createDefaultStudioBible()
    b.characters.push({ id: '1', name: '林黛玉', content: '多愁善感，寄人篱下' })
    b.worldRules.push({ id: '2', name: '灵气', content: '此界灵气日渐稀薄' })
    b.factions.push({ id: '3', name: '', content: '   ' })   // empty content skipped
    const text = formatStudioBibleForPrompt(b)
    expect(text).toContain('【世界规则】')
    expect(text).toContain('【人物卡】')
    expect(text).not.toContain('【派系势力】')       // 只有空 content 那条被跳过
    expect(text).toContain('林黛玉：多愁善感，寄人篱下')
  })

  it('returns empty string when everything is empty', () => {
    expect(formatStudioBibleForPrompt()).toBe('')
    expect(formatStudioBibleForPrompt(createDefaultStudioBible())).toBe('')
  })
})

describe('countStudioBibleEntries', () => {
  it('sums across all sections', () => {
    const b = createDefaultStudioBible()
    b.characters.push({ id: '1', name: 'A', content: 'x' })
    b.characters.push({ id: '2', name: 'B', content: 'y' })
    b.worldRules.push({ id: '3', name: 'C', content: 'z' })
    expect(countStudioBibleEntries(b)).toBe(3)
  })

  it('handles nullish input', () => {
    expect(countStudioBibleEntries(null)).toBe(0)
    expect(countStudioBibleEntries(undefined)).toBe(0)
  })
})
