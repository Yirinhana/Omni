// 修复"流中多余闭括号"（v52 实测：canon 核心层两次都挂在这里）。
//
// 模型多吐了一个 `}`，把卡片对象提前关掉，然后继续写该对象的字段：
//   ..."fear":"公会公开分裂"},"secret":"他们知道…"
//                          ↑ 这个花括号是多余的
// 于是 `"secret":"…"` 落进了 cards 数组里，`:` 处语法崩掉。
//
// 现有三层修复都不管这种：控制字符转义管字符串内部、括号配平只在**末尾**补缺、
// 未转义引号管引号。多出来的中间闭括号没人删。
//
// 判据是结构性的、不猜内容：**当前容器是数组，却紧接着出现 `"键":`**——
// 数组元素不可能带冒号，所以前面那个闭括号一定是多余的。

/** 扫描时维护的容器栈 */
type Container = 'object' | 'array'

export function repairStrayCloserInJson(text: string): string {
  if (!text) return text
  const chars = [...text]
  const stack: Container[] = []
  const dropIndices: number[] = []
  let inString = false
  let escaped = false
  /** 最近一个被弹出的 `}` 的下标（可能是多余的那个） */
  let lastPoppedCloser = -1

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]

    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }

    if (c === '"') {
      // 数组里紧跟着 `"键":` —— 数组元素不可能带冒号，说明前面那个闭括号多余
      if (stack[stack.length - 1] === 'array' && lastPoppedCloser >= 0) {
        let j = i + 1
        let esc = false
        for (; j < chars.length; j++) {
          if (esc) { esc = false; continue }
          if (chars[j] === '\\') { esc = true; continue }
          if (chars[j] === '"') break
        }
        let k = j + 1
        while (k < chars.length && /\s/.test(chars[k])) k++
        if (chars[k] === ':') {
          dropIndices.push(lastPoppedCloser)
          stack.push('object')      // 回到本该在的对象层
          lastPoppedCloser = -1
        }
      }
      inString = true
      continue
    }

    if (c === '{') { stack.push('object'); lastPoppedCloser = -1; continue }
    if (c === '[') { stack.push('array'); lastPoppedCloser = -1; continue }
    if (c === '}') {
      stack.pop()
      lastPoppedCloser = i
      continue
    }
    if (c === ']') { stack.pop(); lastPoppedCloser = -1; continue }
    if (c === ',') continue      // 逗号不打断"刚弹出闭括号"的判定
    if (/\s/.test(c)) continue
    lastPoppedCloser = -1        // 其余任何实质字符都说明不是这个模式
  }

  if (!dropIndices.length) return text
  const drop = new Set(dropIndices)
  return chars.filter((_, i) => !drop.has(i)).join('')
}
