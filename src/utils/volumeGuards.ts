// 卷层校验（三层反推架构·卷层）：卷纲出稿后逐卷核。
// 只报警不阻断——违规列表进日志/卷间汇报，先观察。
// 数据全部来自运行时卷纲，通用化（不含任何具体书名/人名/谜底）。

/** 卷纲校验所需的最小字段（LongVolume 的结构子集，便于单测与复用） */
export interface VolumeGuardInput {
  number: number
  title?: string
  arcState?: string
  pace?: 'fast' | 'slow' | 'mixed'
  irreversible?: string
}

/** 连续同节奏卷数上限：fast/slow 连排都防（疲劳/拖沓），mixed 不限 */
const MAX_CONSECUTIVE_SAME_PACE = 2

/**
 * 卷纲三道护栏：
 * ① 弧状态相叠——相邻卷 arcState 都必须非空且不雷同（第N卷开篇=第N-1卷弧状态，每卷必须把弧往前推）
 * ② 每卷必须有一个不可逆变量（地位/关系/能力/真相四选一，防中段塌陷）
 * ③ 节奏带——连续 fast 卷 ≤2、连续 slow 卷 ≤2
 * 返回违规描述列表（空 = 全过）。
 */
export function checkVolumeGuardrails(volumes: readonly VolumeGuardInput[]): string[] {
  const violations: string[] = []
  const label = (v: VolumeGuardInput, i: number) => `第${v.number || i + 1}卷${v.title ? `《${v.title}》` : ''}`

  // ① 弧状态相叠：相邻卷都非空且不雷同
  for (let i = 0; i < volumes.length; i++) {
    const cur = (volumes[i].arcState || '').trim()
    if (!cur) {
      violations.push(`${label(volumes[i], i)}缺弧状态（arcState）：每卷必须写明"本卷结束主角走到哪一步"`)
    } else if (i > 0) {
      const prev = (volumes[i - 1].arcState || '').trim()
      // 归一化去空白后完全相同才算雷同（模型偶尔只改标点，那也算没推进）
      if (prev && cur.replace(/\s+/g, '') === prev.replace(/\s+/g, '')) {
        violations.push(`${label(volumes[i], i)}弧状态与上一卷雷同：弧没有往前推（弧状态相叠铁律）`)
      }
    }
  }

  // ② 每卷一个不可逆变量
  for (let i = 0; i < volumes.length; i++) {
    if (!(volumes[i].irreversible || '').trim()) {
      violations.push(`${label(volumes[i], i)}缺不可逆变量（irreversible）：地位/关系/能力/真相四选一，本卷必须有东西被永久改变`)
    }
  }

  // ③ 节奏带：fast/slow 连排超限
  let runPace: 'fast' | 'slow' | null = null
  let runLen = 0
  for (let i = 0; i < volumes.length; i++) {
    const p = volumes[i].pace
    if (p === 'fast' || p === 'slow') {
      if (p === runPace) {
        runLen += 1
        if (runLen > MAX_CONSECUTIVE_SAME_PACE) {
          violations.push(`${label(volumes[i], i)}节奏超限：连续 ${runLen} 卷 ${p === 'fast' ? 'fast（快）' : 'slow（慢）'}，超过 ${MAX_CONSECUTIVE_SAME_PACE} 卷上限`)
        }
      } else {
        runPace = p
        runLen = 1
      }
    } else {
      // mixed / 未标注都会打断连排
      runPace = null
      runLen = 0
    }
  }

  return violations
}
