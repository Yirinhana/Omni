import { describe, it, expect } from 'vitest'
import {
  getAgentDisplayName,
  auditScoreClass,
  auditDimScoreClass,
  getTimestamp,
  dialogueIcon
} from './productionFormatters'

describe('getAgentDisplayName', () => {
  it('translates known role ids to Chinese', () => {
    expect(getAgentDisplayName('Master_Director')).toBe('总导演')
    expect(getAgentDisplayName('Actor_A')).toBe('演员A')
    expect(getAgentDisplayName('Actor_B')).toBe('演员B')
    expect(getAgentDisplayName('Auditor_Prime')).toBe('监制')
    expect(getAgentDisplayName('Architect')).toBe('编剧')
    expect(getAgentDisplayName('Critic')).toBe('审稿')
    expect(getAgentDisplayName('Chronicler')).toBe('史官')
  })
  it('returns the raw id when not mapped', () => {
    expect(getAgentDisplayName('Editor')).toBe('Editor')
    expect(getAgentDisplayName('')).toBe('')
  })
})

describe('auditScoreClass', () => {
  it('maps score ranges to CSS class names', () => {
    expect(auditScoreClass(90)).toBe('audit-score-high')
    expect(auditScoreClass(70)).toBe('audit-score-high')
    expect(auditScoreClass(55)).toBe('audit-score-mid')
    expect(auditScoreClass(40)).toBe('audit-score-mid')
    expect(auditScoreClass(30)).toBe('audit-score-low')
    expect(auditScoreClass(0)).toBe('audit-score-low')
  })
  it('treats -1 sentinel as low (invalid / unscored)', () => {
    expect(auditScoreClass(-1)).toBe('audit-score-low')
  })
})

describe('auditDimScoreClass', () => {
  it('uses the score/maxScore ratio', () => {
    expect(auditDimScoreClass(8, 10)).toBe('audit-score-high')
    expect(auditDimScoreClass(7, 10)).toBe('audit-score-high')
    expect(auditDimScoreClass(4, 10)).toBe('audit-score-mid')
    expect(auditDimScoreClass(3, 10)).toBe('audit-score-low')
  })
  it('treats non-positive maxScore as unscored → low', () => {
    expect(auditDimScoreClass(5, 0)).toBe('audit-score-low')
    expect(auditDimScoreClass(5, -1)).toBe('audit-score-low')
  })
})

describe('getTimestamp', () => {
  it('formats HH:mm with zero padding', () => {
    expect(getTimestamp(new Date('2026-07-02T03:07:00'))).toBe('03:07')
    expect(getTimestamp(new Date('2026-07-02T23:59:00'))).toBe('23:59')
    expect(getTimestamp(new Date('2026-07-02T00:00:00'))).toBe('00:00')
  })
  it('uses local time (function should defer to Date)', () => {
    // 不硬编码具体值，只确认调用不抛
    expect(getTimestamp()).toMatch(/^\d{2}:\d{2}$/)
  })
})

describe('dialogueIcon', () => {
  it('returns known role icons', () => {
    expect(dialogueIcon('system')).toBe('🎬')
    expect(dialogueIcon('actor_a')).toBe('🎭')
    expect(dialogueIcon('actor_b')).toBe('🎪')
    expect(dialogueIcon('extra')).toBe('👤')
    expect(dialogueIcon('narrator')).toBe('📖')
  })
  it('returns fallback for unknown role', () => {
    expect(dialogueIcon('mystery')).toBe('💬')
    expect(dialogueIcon('')).toBe('💬')
  })
})
