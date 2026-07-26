// 段落合并器：确定性合并连续碎叙述段（≤12 字），对白/分隔/长段一律不动。
// 起因：v4-flash 的番茄碎段习惯两轮 prompt 修正+返工改造均无效（v30/v31b 实测
// 段长中位 9-10/碎叙述占比 52%）——模型管不住的就交给程序（对齐密度收口教训）。
// 空行不打断碎段串（v31b 实证：模型写的就是空行分隔的碎段，空行隔断则一处都合不上）。

function isDialogue(p: string): boolean {
  return /^[“「『"']/.test(p)
}
function isSeparator(p: string): boolean {
  return /^(?:[-—*_=·…]\s*){3,}$/.test(p)
}

/** 把连续 ≤12 字的叙述段合并为自然长段（中文连写不加空格）。 */
export function mergeFragmentedParagraphs(content: string, maxFragLen = 12, targetLen = 40): string {
  const lines = content.split('\n')
  const out: string[] = []
  let bucket: string[] = []
  const flush = () => {
    if (bucket.length) {
      // 逗号链连写（公子文风实测：一段一个句号，句号只收段尾）——
      // 非末段碎段的句号改逗号，末段保留原句号
      const merged = bucket.map((frag, i) => {
        if (i === bucket.length - 1) return frag
        return frag.replace(/。$/, '，')
      }).join('')
      out.push(merged)
      bucket = []
    }
  }
  const isFragLine = (t: string) => t.length > 0 && t.length <= maxFragLen && !isDialogue(t) && !isSeparator(t)
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (isFragLine(t)) {
      bucket.push(t)
      if (bucket.join('').length >= targetLen) flush()
      continue
    }
    if (t === '') {
      // 空行：仅当"前后都是碎段"时跳过（并入串），否则截断当前串并保留空行
      let j = i + 1
      while (j < lines.length && lines[j].trim() === '') j++
      if (bucket.length && j < lines.length && isFragLine(lines[j].trim())) {
        i = j - 1
        continue
      }
      flush()
      out.push(lines[i])
      continue
    }
    flush()
    out.push(lines[i])
  }
  flush()
  return out.join('\n')
}

/** 破折号截断：每章最多保留前 2 处「——」，多余按语境降级
 * （句中→逗号，句首→直接删，句尾→省略号——句尾破折号是悬念收束，换逗号就成标点错用，
 * 真机 v44 实测 13 处逗号结尾段全是这么来的）。 */
export function capEmDashes(content: string, maxKeep = 2): { text: string; capped: number } {
  let seen = 0
  let capped = 0
  const out = content.replace(/——/g, (match, offset: number) => {
    seen++
    if (seen <= maxKeep) return match
    capped++
    const before = content.slice(Math.max(0, offset - 1), offset)
    if (before === String.fromCharCode(10) || offset === 0) return ''
    const after = content.slice(offset + 2, offset + 3)
    if (after === String.fromCharCode(10) || offset + 2 >= content.length) return '…'
    return '，'
  })
  return { text: out, capped }
}

/** 合并后指标对比（供单测与干跑验证） */
export function fragmentationStats(content: string, maxFragLen = 12): { narrativeParas: number; fragParas: number; fragRatio: number } {
  const paras = content.split('\n').map(p => p.trim()).filter(p => p && !isSeparator(p) && !isDialogue(p))
  const frags = paras.filter(p => p.length <= maxFragLen)
  return { narrativeParas: paras.length, fragParas: frags.length, fragRatio: paras.length ? frags.length / paras.length : 0 }
}
