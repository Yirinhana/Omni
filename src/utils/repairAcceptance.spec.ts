import { describe, it, expect } from 'vitest'
import { pickCleanerDraft } from './repairAcceptance'

/**
 * 真机教训：明暗线校验的返工轮**无条件采纳返工稿**（canon = repaired），
 * 返工把违规改多了照样收下——而校雠官那边早就是"更少才采纳"。
 * 这条规则各程序闸共用，统一到一处并固化。
 */

const draft = (name: string, violations: string[]) => ({ artifact: name, violations })

describe('pickCleanerDraft', () => {
  it('返工更干净就采纳', () => {
    const r = pickCleanerDraft(draft('原稿', ['a', 'b', 'c']), draft('返工稿', ['a']))
    expect(r.artifact).toBe('返工稿')
    expect(r.improved).toBe(true)
  })

  it('返工清零当然采纳', () => {
    const r = pickCleanerDraft(draft('原稿', ['a']), draft('返工稿', []))
    expect(r.artifact).toBe('返工稿')
  })

  it('持平不采纳——换一稿没换来好处，白担风险', () => {
    const r = pickCleanerDraft(draft('原稿', ['a', 'b']), draft('返工稿', ['c', 'd']))
    expect(r.artifact).toBe('原稿')
    expect(r.improved).toBe(false)
  })

  it('返工更糟一律沿用原稿（这是真机踩过的坑）', () => {
    const r = pickCleanerDraft(draft('原稿', ['a']), draft('返工稿', ['a', 'b', 'c']))
    expect(r.artifact).toBe('原稿')
    expect(r.violations).toEqual(['a'])
  })

  it('原稿本来就干净时，返工再干净也不必换', () => {
    const r = pickCleanerDraft(draft('原稿', []), draft('返工稿', []))
    expect(r.artifact).toBe('原稿')
    expect(r.improved).toBe(false)
  })

  it('采纳后带回的是返工稿的违规清单，不是原稿的', () => {
    const r = pickCleanerDraft(draft('原稿', ['a', 'b']), draft('返工稿', ['b']))
    expect(r.violations).toEqual(['b'])
  })
})
