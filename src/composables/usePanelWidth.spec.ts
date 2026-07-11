import { describe, it, expect } from 'vitest'
import { clampPanelWidth } from './usePanelWidth'

describe('clampPanelWidth', () => {
  it('区间内原样返回', () => {
    expect(clampPanelWidth(240, 160, 320)).toBe(240)
  })
  it('小于下限夹到下限', () => {
    expect(clampPanelWidth(100, 160, 320)).toBe(160)
  })
  it('大于上限夹到上限', () => {
    expect(clampPanelWidth(500, 160, 320)).toBe(320)
  })
  it('边界值原样返回', () => {
    expect(clampPanelWidth(160, 160, 320)).toBe(160)
    expect(clampPanelWidth(320, 160, 320)).toBe(320)
  })
  it('NaN 落回下限', () => {
    expect(clampPanelWidth(NaN, 160, 320)).toBe(160)
  })
})
