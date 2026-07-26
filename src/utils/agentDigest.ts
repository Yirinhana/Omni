// 主理人的"眼睛"：把管线状态压成小块中文摘要。
// 状态摘要每轮都进 system prompt——查询类问题（进度/成本）agent 直接读它回答，
// 不需要任何 action，这是砍掉 report_status 工具的前提。

export interface StatusDigestInput {
  phase: string
  mode: 'short' | 'long'
  currentChapter: number
  totalChapters: number
  chaptersWritten: number
  currentVolumeIndex: number
  volumeCount: number
  volumeTitle?: string
  costEstimate: number
  volumeReview: boolean
  activeViewpoints: Array<{ id: string; text: string; scope: string }>
  lastError?: string
  seedSentence?: string
}

const PHASE_LABELS: Record<string, string> = {
  idle: '空闲（未开书或已停止）',
  'building-world': '正在构建世界设定',
  'building-canon': '正在定稿故事圣经',
  'awaiting-canon-review': '停靠中：故事圣经等用户过目',
  'awaiting-bible-review': '停靠中：设定圣经等用户过目',
  'awaiting-outline-review': '停靠中：大纲等用户过目',
  'awaiting-chapter-review': '停靠中：本章等用户放行',
  'awaiting-agent-step': '停靠中：等你（砚秋）审阅后 advance_pipeline 放行',
  'planning-outline': '正在规划大纲/卷纲',
  'expanding-volume': '正在展开当前卷章纲',
  'writing-chapters': '正在逐章写作',
  'awaiting-volume-review': '停靠中：本卷完成等用户检阅',
  completed: '全书完成',
  error: '出错停止',
  'insufficient-balance': 'API 余额不足，已暂停',
  paused: '已暂停'
}

export function buildStatusDigest(s: StatusDigestInput): string {
  const lines: string[] = []
  lines.push(`管线状态：${PHASE_LABELS[s.phase] || s.phase}`)
  if (s.seedSentence) lines.push(`当前书种子：${s.seedSentence.slice(0, 60)}`)
  if (s.totalChapters > 0) {
    const volPart = s.mode === 'long' && s.volumeCount > 0
      ? `，当前第 ${s.currentVolumeIndex + 1}/${s.volumeCount} 卷${s.volumeTitle ? `《${s.volumeTitle}》` : ''}`
      : ''
    lines.push(`进度：已写 ${s.chaptersWritten}/${s.totalChapters} 章${volPart}`)
  }
  lines.push(`卷间停靠检阅：${s.volumeReview ? '开' : '关'}`)
  if (s.costEstimate > 0) lines.push(`成本估算：约 ${s.costEstimate.toFixed(2)} 元`)
  if (s.activeViewpoints.length) {
    lines.push(`生效中的作者观点：\n${s.activeViewpoints.map(v => `  - [${v.scope}] ${v.text}（id=${v.id}）`).join('\n')}`)
  }
  if (s.lastError) lines.push(`最近错误：${s.lastError.slice(0, 200)}`)
  return `【当前管线状态（每轮自动更新；进度/成本类问题直接据此回答，不要调用工具）】\n${lines.join('\n')}`
}

export interface VolumeReportInput {
  volumeNumber: number
  volumeTitle: string
  chaptersWritten: number
  totalChapters: number
  lastSummaries: string[]
  nextVolume?: { number: number; title: string; opening: string; climax: string; hook_to_next: string }
  openForeshadows?: Array<{ plantedChapter: number; text: string; plannedPayoff?: string; plantAt?: string }>
  /** 卷间对账（三层反推架构）：本卷承诺的弧状态与不可逆变量 */
  arcCheck?: { promisedArcState?: string; irreversible?: string }
  /** 终局条件进度：X 由 world_state 推断不出来时按"已写章节数/总章数"近似，需注明 */
  endingConditionProgress?: { gatheredApprox: number; total: number; approximate: boolean }
  /** Auditor 卷末明暗线核销；程序泄露命中与模型提前揭遮分别计数。 */
  plotLineAudit?: {
    status: 'passed' | 'failed'
    targetCount: number
    exposedCount: number
    missedCount: number
    prematureRevealCount: number
    deterministicLeakCount: number
    issues: readonly string[]
  }
  /** 卷纲校验违规（弧状态相叠/不可逆变量/节奏带），来自 checkVolumeGuardrails */
  paceWarnings?: string[]
  /** 情绪落点核销（G7.6 期2）：本卷爽点声明/落地与未兑现拍汇总，来自 state.emotionAudits */
  emotionTally?: { declared: number; delivered: number; missedBeats: string[]; flatlines: number }
}

export function buildVolumeReport(r: VolumeReportInput): string {
  const lines: string[] = []
  lines.push(`第 ${r.volumeNumber} 卷《${r.volumeTitle}》写完了，全书进度 ${r.chaptersWritten}/${r.totalChapters} 章。`)
  if (r.lastSummaries.length) {
    lines.push(`卷末剧情落点：\n${r.lastSummaries.map(s => `- ${s}`).join('\n')}`)
  }
  if (r.nextVolume) {
    lines.push(`下一卷预告 · 第 ${r.nextVolume.number} 卷《${r.nextVolume.title}》：`)
    lines.push(`- 开篇：${r.nextVolume.opening}`)
    lines.push(`- 高潮：${r.nextVolume.climax}`)
    lines.push(`- 卷末钩子：${r.nextVolume.hook_to_next}`)
    lines.push('说"继续"放行；想调整下一卷直接讲，我来改卷纲。')
    lines.push(`路径假释：第 ${r.nextVolume.number} 卷的弧状态是当前最佳猜测不是铁律——若本卷走向给出了更好的路线，可提议改道（update_volume_outline），前提：本卷不可逆变量已落地、终局条件进度不倒退；改道会记入路径假释台账备查。`)
  } else {
    lines.push('这是最后一卷，全书到此完成。')
  }
  // 伏笔台账：卷末是天然检查点；未到埋设段的是计划，已埋设未兑现的是叙事债务。
  if (r.openForeshadows?.length) {
    lines.push(`伏笔计划与剧情债务 ${r.openForeshadows.length} 条（未到埋设段的按计划保留；已埋设的逐条定夺：兑现/延期/废弃）：\n${r.openForeshadows.map(f => {
      const placement = f.plantedChapter > 0 ? `埋于第 ${f.plantedChapter} 章` : `计划于 ${f.plantAt || '未定弧段'} 埋设`
      return `- （${placement}）${f.text}${f.plannedPayoff ? `（计划兑现：${f.plannedPayoff}）` : ''}`
    }).join('\n')}`)
  }
  // ── 卷间对账（三层反推架构）：弧状态 / 终局条件 / 不可逆变量 / 节奏带 ──
  if (r.arcCheck?.promisedArcState) {
    lines.push(`弧状态对账：本卷卷纲承诺的终点是「${r.arcCheck.promisedArcState}」——对照上面的卷末剧情落点，判断实际推进是否兑现；没兑现要明说，不许含糊带过。`)
  }
  if (r.endingConditionProgress && r.endingConditionProgress.total > 0) {
    const p = r.endingConditionProgress
    lines.push(`终局条件进度：已集约 ${p.gatheredApprox}/${p.total}${p.approximate ? '（按已写章节数近似估算，非精确账本，供参考）' : ''}`)
  }
  if (r.plotLineAudit) {
    const audit = r.plotLineAudit
    if (audit.status === 'passed') {
      lines.push(`明暗线交汇核销：计划交汇点 ${audit.exposedCount}/${audit.targetCount} 已露头；未发现漏埋或提前揭遮。`)
    } else {
      lines.push(`明暗线交汇核销【需处理】：计划交汇点 ${audit.exposedCount}/${audit.targetCount} 已露头；漏埋 ${audit.missedCount}；模型发现提前揭遮 ${audit.prematureRevealCount}；程序泄露闸命中 ${audit.deterministicLeakCount}。`)
      if (audit.issues.length) lines.push(`明暗线核销问题：\n${audit.issues.slice(0, 5).map(issue => `- ${issue}`).join('\n')}`)
    }
  }
  if (r.arcCheck?.irreversible) {
    lines.push(`不可逆变量落地：本卷承诺的不可逆改变是「${r.arcCheck.irreversible}」——核对正文是否真的落地；没落地的卷等于原地踏步，下卷开篇前要先补。`)
  }
  if (r.emotionTally) {
    const e = r.emotionTally
    const missed = e.missedBeats.length ? `；未兑现拍：${e.missedBeats.slice(0, 5).join('、')}` : ''
    const flat = e.flatlines ? `；连续 800 字无情绪转折红线 ${e.flatlines} 处` : ''
    lines.push(`情绪落点核销：本卷爽点声明 ${e.declared} / 落地 ${e.delivered}${missed}${flat}`)
  }
  if (r.paceWarnings?.length) {
    lines.push(`卷纲校验警告（先观察，不阻断）：\n${r.paceWarnings.map(w => `- ${w}`).join('\n')}`)
  }
  return lines.join('\n')
}

export interface CanonDigestInput {
  protagonist: string
  cards: ReadonlyArray<{ name: string }>
  endingDirection?: string
  mysteries?: ReadonlyArray<{ question: string }>
  foreshadowPlan?: ReadonlyArray<{ content: string }>
}

export function buildCanonDigest(c: CanonDigestInput): string {
  const lines: string[] = []
  lines.push(`主角：${c.protagonist || '（未定）'}`)
  lines.push(`共 ${c.cards.length} 张角色卡：${c.cards.slice(0, 10).map(x => x.name).join('、')}${c.cards.length > 10 ? ' 等' : ''}`)
  if (c.endingDirection) lines.push(`结局走向：${c.endingDirection}`)
  if (c.mysteries?.length) lines.push(`核心谜底 ${c.mysteries.length} 条（如：${c.mysteries[0].question}）`)
  if (c.foreshadowPlan) lines.push(`伏笔计划 ${c.foreshadowPlan.length} 条（已按弧段安排埋设与兑现）`)
  return lines.join('\n')
}
