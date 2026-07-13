import { describe, it, expect } from 'vitest'
import { pickAuthoredSettingText } from './authoredSetting'

describe('pickAuthoredSettingText', () => {
  it('短内联设定、非 fromUserMessage：直接用内联', () => {
    expect(pickAuthoredSettingText({ inline: '主角小明', recentUserTexts: ['定稿吧'] })).toBe('主角小明')
  })
  it('fromUserMessage：取最近用户消息里最长的一条（逐字），忽略内联', () => {
    const doc = '主角：沈砚舟。'.repeat(20)
    const r = pickAuthoredSettingText({
      inline: '我确认定稿',
      fromUserMessage: true,
      recentUserTexts: ['先聊聊', doc, '就用这份，定稿吧']
    })
    expect(r).toBe(doc.trim())
  })
  it('fromUserMessage 但没有够长的消息：回退到内联', () => {
    expect(pickAuthoredSettingText({
      inline: '一段够长的内联设定文字'.repeat(3),
      fromUserMessage: true,
      recentUserTexts: ['短', '也短'],
      minLen: 50
    })).toBe(('一段够长的内联设定文字'.repeat(3)))
  })
  it('非 fromUserMessage、内联为空：回退到最长用户消息', () => {
    const doc = 'x'.repeat(80)
    expect(pickAuthoredSettingText({ inline: '', recentUserTexts: ['短', doc] })).toBe(doc)
  })
  it('什么都没有：返回 null', () => {
    expect(pickAuthoredSettingText({ recentUserTexts: ['短', '也短'] })).toBeNull()
  })
})
