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
  chapters_target?: number
}

export interface ExactVolumeConstraints {
  targetChapters: number
  targetVolumes?: number
  volumeChapterTargets?: readonly number[]
}

/** 连续同节奏卷数上限：fast/slow 连排都防（疲劳/拖沓），mixed 不限 */
const MAX_CONSECUTIVE_SAME_PACE = 2

/**
 * 卷纲五道护栏：
 * ① 弧状态相叠——相邻卷 arcState 都必须非空且不雷同（第N卷开篇=第N-1卷弧状态，每卷必须把弧往前推）
 * ② 每卷必须有一个不可逆变量（地位/关系/能力/真相四选一，防中段塌陷）
 * ③ 节奏带——连续 fast 卷 ≤2、连续 slow 卷 ≤2
 * ④ 规模不失真（传了 targetChapters 才核）：卷纲总章数不许超过目标的 130%——防"15 章的书拆成 15 卷×10 章=150 章"
 * ⑤ 一卷不许只有一章（多卷书时）——卷是节奏单元，不是章节别名
 * 返回违规描述列表（空 = 全过）。
 */
export function checkVolumeGuardrails(volumes: readonly VolumeGuardInput[], targetChapters?: number): string[] {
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

  // ④ 规模不失真：卷纲总章数 vs 目标（>130% 即章/卷混淆）
  if (targetChapters && targetChapters > 0) {
    const total = volumes.reduce((s, v) => s + (v.chapters_target || 0), 0)
    if (total > Math.ceil(targetChapters * 1.3)) {
      violations.push(`卷纲总章数 ${total} 远超目标 ${targetChapters} 章（>${Math.ceil(targetChapters * 1.3)}）：章/卷规模混淆——压缩卷数或单卷章数，使总章数贴近目标`)
    }
  }

  // ⑤ 一卷一章：多卷书里存在单卷不足 2 章
  if (volumes.length > 1) {
    for (let i = 0; i < volumes.length; i++) {
      const ct = volumes[i].chapters_target || 0
      if (ct > 0 && ct < 2) {
        violations.push(`${label(volumes[i], i)}只有 ${ct} 章：卷是节奏单元不是章节别名，单卷至少 2 章（少了请并卷）`)
      }
    }
  }

  return violations
}

/**
 * 用户明确给出的规模数字是开工单硬约束，和上面的创作质量警告分开处理。
 * 返回非空时，卷纲必须返工，完全访问模式也不能自行放宽。
 */
export function checkExactVolumeConstraints(
  volumes: readonly VolumeGuardInput[],
  constraints: ExactVolumeConstraints
): string[] {
  const violations: string[] = []
  const actualTargets = volumes.map(volume => Math.max(0, Math.round(Number(volume.chapters_target) || 0)))
  const actualTotal = actualTargets.reduce((sum, value) => sum + value, 0)

  if (constraints.targetVolumes !== undefined && volumes.length !== constraints.targetVolumes) {
    violations.push(`用户指定 ${constraints.targetVolumes} 卷，卷纲实际为 ${volumes.length} 卷`)
  }
  if (constraints.volumeChapterTargets?.length) {
    const expected = [...constraints.volumeChapterTargets]
    if (volumes.length !== expected.length) {
      violations.push(`用户指定逐卷章数 ${expected.join('/')}，卷纲卷数 ${volumes.length} 无法对应`)
    } else {
      for (let index = 0; index < expected.length; index++) {
        if (actualTargets[index] !== expected[index]) {
          violations.push(`第 ${index + 1} 卷应为 ${expected[index]} 章，卷纲实际为 ${actualTargets[index]} 章`)
        }
      }
    }
  }
  if (actualTotal !== constraints.targetChapters) {
    violations.push(`卷纲总章数必须为 ${constraints.targetChapters}，实际为 ${actualTotal}`)
  }
  return violations
}
