import { describe, it, expect } from 'vitest'
import { dialogueRatio, checkChapterPace } from './chapterPaceCheck'

describe('dialogueRatio', () => {
  it('常见中英文引号开头的非空行都算对白段', () => {
    const body = '"来了。"\n旁白一段。\n「嗯」\n“确实。”\n『走吧。』\n又一屏旁白。'
    expect(dialogueRatio(body)).toBe(4 / 6)
  })
  it('空正文返回 0', () => {
    expect(dialogueRatio('')).toBe(0)
  })
})

describe('checkChapterPace', () => {
  const dialogueHeavy = Array.from({ length: 10 }, (_, i) => (i < 3 ? `旁白第${i}段。` : `"对白第${i}句。"`)).join('\n')
  const plainProse = Array.from({ length: 10 }, (_, i) => `这是第${i}段很长的叙述文字，没有一句对白。`).join('\n')

  it('fast 章对白占比 <15% → 警告', () => {
    const w = checkChapterPace('fast', plainProse)
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('快章')
  })
  it('fast 章对白够密 → 不警告', () => {
    expect(checkChapterPace('fast', dialogueHeavy)).toEqual([])
  })
  it('slow 章章尾短促"！"强钩收 → 警告', () => {
    const body = '长长的铺垫段落，情绪慢慢沉淀下来。\n他突然拔刀！'
    const w = checkChapterPace('slow', body)
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('慢章')
  })
  it('slow 章章尾有余韵 → 不警告', () => {
    const body = '铺垫段落。\n他望着窗外的雨，很久很久都没有说话，直到灯火一盏盏熄下去。'
    expect(checkChapterPace('slow', body)).toEqual([])
  })
  it('slow 章末段够长，即使"！"收尾也不警告', () => {
    const body = `铺垫段落。\n${'这是一段足够长的收尾段落，'.repeat(3)}！`
    expect(checkChapterPace('slow', body)).toEqual([])
  })
  it('breath / 无 pace / 空正文 → 不警告', () => {
    expect(checkChapterPace('breath', plainProse)).toEqual([])
    expect(checkChapterPace(undefined, plainProse)).toEqual([])
    expect(checkChapterPace('fast', '')).toEqual([])
  })
})
