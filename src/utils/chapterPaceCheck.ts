// 章 pace 落地校验（漏洞5）：章纲标了节奏（fast/slow），正文未必真按这个节奏写。
// 这里做确定性检查——不调用 LLM、只产出警告文案进日志，不打回重写。
// 快章看对白密度（对白段占比过低说明"快"没落地）；慢章看章尾（末段过短且"！"收尾 = 强钩收，违背慢章余韵）。

/** 非空行里以常见中英文引号开头的对白段占比（0~1），空正文返回 0 */
export function dialogueRatio(body: string): number {
  const lines = (body || '').split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.length) return 0
  const dialogue = lines.filter(l => ['"', '“', '「', '『'].some(opener => l.startsWith(opener))).length
  return dialogue / lines.length
}

/** 章 pace 落地校验：返回警告文案数组（无问题返回空数组） */
export function checkChapterPace(pace: string | undefined, body: string): string[] {
  const warnings: string[] = []
  if (!pace || !body) return warnings
  if (pace === 'fast') {
    const ratio = dialogueRatio(body)
    if (ratio < 0.15) {
      warnings.push(`章纲标的是【快章】，但正文对白段占比仅 ${Math.round(ratio * 100)}%（<15%），快节奏没有落地`)
    }
  }
  if (pace === 'slow') {
    const paras = body.split('\n').map(l => l.trim()).filter(Boolean)
    const last = paras[paras.length - 1] || ''
    if (last.length < 20 && last.endsWith('！')) {
      warnings.push(`章纲标的是【慢章】，但章尾末段仅 ${last.length} 字且以"！"收尾（强钩收），慢章的余韵没有落地`)
    }
  }
  return warnings
}
