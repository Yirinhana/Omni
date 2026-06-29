import { ref, onUnmounted } from 'vue'

export function useResizable(initSizes: number[], containerRef: () => HTMLElement | null) {
  const sizes = ref<number[]>([...initSizes])
  let draggingIdx = -1
  let startPos = 0
  let startSizes: number[] = []

  const onMouseDown = (idx: number, e: MouseEvent) => {
    e.preventDefault()
    draggingIdx = idx
    startPos = e.clientX
    startSizes = [...sizes.value]
    document.addEventListener('mousemove', onHMove)
    document.addEventListener('mouseup', onHUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const onHMove = (e: MouseEvent) => {
    if (draggingIdx < 0) return
    const container = containerRef()
    if (!container) return
    const totalWidth = container.offsetWidth
    const delta = ((e.clientX - startPos) / totalWidth) * 100

    let newLeft = startSizes[draggingIdx] + delta
    let newRight = startSizes[draggingIdx + 1] - delta
    if (newLeft < 8) { newRight -= 8 - newLeft; newLeft = 8 }
    if (newRight < 8) { newLeft -= 8 - newRight; newRight = 8 }

    const s = [...sizes.value]
    s[draggingIdx] = newLeft
    s[draggingIdx + 1] = newRight
    sizes.value = s
  }

  const onHUp = () => {
    draggingIdx = -1
    document.removeEventListener('mousemove', onHMove)
    document.removeEventListener('mouseup', onHUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  onUnmounted(() => {
    document.removeEventListener('mousemove', onHMove)
    document.removeEventListener('mouseup', onHUp)
  })

  return { sizes, onMouseDown }
}

export function useResizableV(initSizes: number[], containerRef: () => HTMLElement | null) {
  const sizes = ref<number[]>([...initSizes])
  let draggingIdx = -1
  let startPos = 0
  let startSizes: number[] = []

  const onMouseDown = (idx: number, e: MouseEvent) => {
    e.preventDefault()
    draggingIdx = idx
    startPos = e.clientY
    startSizes = [...sizes.value]
    document.addEventListener('mousemove', onVMove)
    document.addEventListener('mouseup', onVUp)
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
  }

  const onVMove = (e: MouseEvent) => {
    if (draggingIdx < 0) return
    const container = containerRef()
    if (!container) return
    const totalHeight = container.offsetHeight
    const delta = ((e.clientY - startPos) / totalHeight) * 100

    let newTop = startSizes[draggingIdx] + delta
    let newBottom = startSizes[draggingIdx + 1] - delta
    if (newTop < 10) { newBottom -= 10 - newTop; newTop = 10 }
    if (newBottom < 10) { newTop -= 10 - newBottom; newBottom = 10 }

    const s = [...sizes.value]
    s[draggingIdx] = newTop
    s[draggingIdx + 1] = newBottom
    sizes.value = s
  }

  const onVUp = () => {
    draggingIdx = -1
    document.removeEventListener('mousemove', onVMove)
    document.removeEventListener('mouseup', onVUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  onUnmounted(() => {
    document.removeEventListener('mousemove', onVMove)
    document.removeEventListener('mouseup', onVUp)
  })

  return { sizes, onMouseDown }
}
