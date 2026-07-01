// 段落级 diff：面向中文散文，把「相同 / 删除 / 新增」按段落输出，方便前端渲染。
//
// 实现是标准 LCS（最长公共子序列）动态规划，O(m*n)。对小说章节（通常
// <= 几百段）够快够简单，避免引入额外依赖。行内 word-diff 不做，因为
// 中文文段的字词级 diff 反而更难读。

export type DiffKind = 'unchanged' | 'removed' | 'added'

export interface DiffChunk {
  kind: DiffKind
  text: string
}

/**
 * 按段落对比两段文本。空段落会被过滤，前后空白会被 trim。
 */
export function diffProseByParagraph(oldText: string, newText: string): DiffChunk[] {
  return diffByLcs(splitParagraphs(oldText), splitParagraphs(newText))
}

/**
 * 按行对比两段文本，保留原始行序（含空行）。
 */
export function diffByLine(oldText: string, newText: string): DiffChunk[] {
  return diffByLcs(oldText.split('\n'), newText.split('\n'))
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map(s => s.trim())
    .filter(Boolean)
}

function diffByLcs(oldItems: string[], newItems: string[]): DiffChunk[] {
  const m = oldItems.length
  const n = newItems.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = oldItems[i - 1] === newItems[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  const chunks: DiffChunk[] = []
  let i = m
  let j = n
  while (i > 0 && j > 0) {
    if (oldItems[i - 1] === newItems[j - 1]) {
      chunks.unshift({ kind: 'unchanged', text: oldItems[i - 1] })
      i--
      j--
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      // 严格大于才走 remove 分支，保证平局时先走 add 路径。
      // 反向 unshift 后，最终顺序为「先 removed 后 added」，符合 diff 阅读习惯。
      chunks.unshift({ kind: 'removed', text: oldItems[i - 1] })
      i--
    } else {
      chunks.unshift({ kind: 'added', text: newItems[j - 1] })
      j--
    }
  }
  while (i > 0) {
    chunks.unshift({ kind: 'removed', text: oldItems[i - 1] })
    i--
  }
  while (j > 0) {
    chunks.unshift({ kind: 'added', text: newItems[j - 1] })
    j--
  }
  return chunks
}

/**
 * 简易统计：给出「相同 / 删除 / 新增」的段数，用于在 UI 上显示改动摘要。
 */
export function summarizeDiff(chunks: DiffChunk[]): { unchanged: number; removed: number; added: number } {
  const s = { unchanged: 0, removed: 0, added: 0 }
  for (const c of chunks) s[c.kind]++
  return s
}
