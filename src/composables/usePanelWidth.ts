// 三栏分界线拖拽：sidebar/assets-panel 边缘把手，改一个 CSS 变量的 px 值。
// 与 useResizable（百分比、双栏联动）不同——这里是单栏对视口边缘、px 单位、localStorage 持久化。
import { onUnmounted } from 'vue'

export function clampPanelWidth(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, value))
}

export interface UsePanelWidthOptions {
  /** 目标 CSS 自定义属性名，如 '--sidebar-width' */
  cssVar: string
  /** localStorage key，统一用 novgen.ui. 前缀 */
  storageKey: string
  min: number
  max: number
  defaultWidth: number
  /** 'right' = 把手在面板右缘拖动增大宽度；'left' = 把手在面板左缘拖动增大宽度 */
  edge: 'left' | 'right'
}

/** 启动时从 localStorage 恢复宽度并写入 CSS 变量；无存值或越界时落回默认。 */
export function restorePanelWidth(opts: Pick<UsePanelWidthOptions, 'cssVar' | 'storageKey' | 'min' | 'max' | 'defaultWidth'>): void {
  let width = opts.defaultWidth
  try {
    const raw = localStorage.getItem(opts.storageKey)
    if (raw) {
      const parsed = Number(raw)
      if (!Number.isNaN(parsed)) width = clampPanelWidth(parsed, opts.min, opts.max)
    }
  } catch { /* localStorage 不可用（隐私模式等），用默认值 */ }
  document.documentElement.style.setProperty(opts.cssVar, `${width}px`)
}

export function usePanelWidth(opts: UsePanelWidthOptions) {
  let dragging = false
  let startX = 0
  let startWidth = opts.defaultWidth

  function currentWidth(): number {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(opts.cssVar).trim()
    const px = parseFloat(raw)
    return Number.isNaN(px) ? opts.defaultWidth : px
  }

  function persist(width: number) {
    try { localStorage.setItem(opts.storageKey, String(width)) } catch { /* 忽略持久化失败 */ }
  }

  function onMove(e: PointerEvent) {
    if (!dragging) return
    const delta = e.clientX - startX
    const signedDelta = opts.edge === 'right' ? delta : -delta
    const next = clampPanelWidth(startWidth + signedDelta, opts.min, opts.max)
    document.documentElement.style.setProperty(opts.cssVar, `${next}px`)
  }

  function onUp() {
    if (!dragging) return
    dragging = false
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    persist(currentWidth())
  }

  function onDown(e: PointerEvent) {
    e.preventDefault()
    dragging = true
    startX = e.clientX
    startWidth = currentWidth()
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  onUnmounted(() => {
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
  })

  return { onDown }
}
