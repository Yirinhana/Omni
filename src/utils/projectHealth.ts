export type HealthSeverity = 'ok' | 'info' | 'warn' | 'danger'

export interface HealthFinding {
  id: string
  area: string
  severity: HealthSeverity
  title: string
  detail: string
  action: string
}

export interface HealthMetric {
  label: string
  value: string
  hint: string
  severity: HealthSeverity
}

export interface HealthReport {
  score: number
  status: HealthSeverity
  headline: string
  metrics: HealthMetric[]
  findings: HealthFinding[]
  nextActions: string[]
  reviewQueue: ReviewQueueItem[]
}

export type ReviewReason =
  | 'forced-approval'
  | 'empty-approved'
  | 'error'
  | 'needs_review'
  | 'under_review'
  | 'unwritten'

export interface ReviewQueueItem {
  index: number
  title: string
  reason: ReviewReason
  reasonLabel: string
  severity: HealthSeverity
  detail: string
}

export interface FactoryHealthInput {
  scriptState?: unknown
  productionState?: unknown
  publishingState?: unknown
  refineryState?: unknown
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function chapterStatus(chapter: unknown): string {
  return asString(asRecord(chapter).status)
}

function chapterTitle(chapter: unknown): string {
  return asString(asRecord(chapter).title).trim()
}

function chapterContentLength(chapter: unknown): number {
  return asString(asRecord(chapter).content).length
}

function chapterForcedApproval(chapter: unknown): { at?: string; reason?: string } | null {
  const rec = asRecord(chapter).forcedApproval
  if (!rec || typeof rec !== 'object') return null
  const r = rec as JsonRecord
  return { at: asString(r.at) || undefined, reason: asString(r.reason) || undefined }
}

function normalizeTitle(title: string): string {
  return title
    .replace(/^第[一二三四五六七八九十百千万\d]+章[:：\s-]*/, '')
    .replace(/\s+/g, '')
    .trim()
}

function addFinding(findings: HealthFinding[], finding: HealthFinding) {
  findings.push(finding)
}

function severityRank(severity: HealthSeverity): number {
  return ({ ok: 0, info: 1, warn: 2, danger: 3 })[severity]
}

export function analyzeProjectHealth(input: FactoryHealthInput): HealthReport {
  const script = asRecord(input.scriptState)
  const production = asRecord(input.productionState)
  const publishing = asRecord(input.publishingState)
  const refinery = asRecord(input.refineryState)

  const settingFiles = asArray(script.settingFiles)
  const scriptRounds = asArray(script.allRounds)
  const fullScriptApproved = script.fullScriptApproved === true
  const generatedScript = asRecord(script.generatedScript)
  const acts = asArray(generatedScript.acts)

  const productionLogs = asArray(production.logs)
  const productionStatus = asString(production.status)
  const currentScene = asNumber(production.currentScene)
  const currentAct = asNumber(production.currentAct)

  const chapters = asArray(publishing.chapters)
  const approvedChapters = chapters.filter(ch => chapterStatus(ch) === 'approved')
  const forcedApprovedChapters = approvedChapters.filter(ch => chapterForcedApproval(ch) !== null)
  const cleanlyApprovedChapters = approvedChapters.filter(ch => chapterForcedApproval(ch) === null)
  const reviewNeeded = chapters.filter(ch => ['needs_review', 'under_review', 'error'].includes(chapterStatus(ch)))
  const emptyApproved = approvedChapters.filter(ch => chapterContentLength(ch) === 0)
  const chapterSummaries = asArray(publishing.chapterSummaries)
  const adversarialLog = asArray(publishing.adversarialLog)
  const planAnalysis = asRecord(publishing.planAnalysisResult)
  const targetChapters = asNumber(planAnalysis.targetChapters)
  const targetWords = asNumber(planAnalysis.targetWords)
  const outlineCoverage = asNumber(publishing.outlineCoverage)

  const duplicateTitles = new Map<string, number>()
  for (const ch of chapters) {
    const normalized = normalizeTitle(chapterTitle(ch))
    if (!normalized) continue
    duplicateTitles.set(normalized, (duplicateTitles.get(normalized) || 0) + 1)
  }
  const duplicateTitleCount = Array.from(duplicateTitles.values()).filter(count => count > 1).length

  const forcedApprovalEntries = adversarialLog.filter(entry => {
    const record = asRecord(entry)
    const summary = asString(record.summary)
    return summary.includes('强制通过') || summary.includes('递归深度超限')
  })

  const importedChapters = asArray(refinery.importedChapters)
  const refinedChapters = asArray(refinery.refinedChapters)

  const findings: HealthFinding[] = []

  if (settingFiles.length === 0) {
    addFinding(findings, {
      id: 'missing-setting-files',
      area: '用户控制',
      severity: 'warn',
      title: '缺少项目级设定材料',
      detail: '剧本工厂没有持久化的世界观、人物、禁忌和文风材料，模型只能依赖当轮提示词。',
      action: '补一个项目级“设定圣经”，并在开写前让用户确认文风、篇幅、禁忌和目标读者。'
    })
  }

  if (!fullScriptApproved && acts.length > 0) {
    addFinding(findings, {
      id: 'script-not-approved',
      area: '流程闸门',
      severity: 'warn',
      title: '大纲存在但没有明确通过标记',
      detail: '系统已经生成大纲内容，但没有完整剧本通过监制审查的状态，用户会不确定是否该进入后续工厂。',
      action: '进入演绎或出版前增加人工确认点，显示“通过原因”和“仍未解决的问题”。'
    })
  }

  if (targetChapters >= 300 || targetWords >= 800_000) {
    addFinding(findings, {
      id: 'oversized-target',
      area: '创作目标',
      severity: 'danger',
      title: '篇幅目标过大',
      detail: `当前规划约 ${targetChapters || '?'} 章 / ${targetWords ? Math.round(targetWords / 10000) : '?'} 万字，长篇目标会放大上下文污染、重复标题和审核漂移。`,
      action: '把篇幅目标变成用户可配置项，默认先跑 10-30 章试写，再决定是否扩写。'
    })
  }

  if (targetChapters > 0 && approvedChapters.length > 0) {
    const progress = approvedChapters.length / targetChapters
    if (progress < 0.25 && outlineCoverage > progress + 0.15) {
      addFinding(findings, {
        id: 'coverage-drift',
        area: '质量指标',
        severity: 'warn',
        title: '覆盖率可能虚高',
        detail: `已通过 ${approvedChapters.length}/${targetChapters} 章，但覆盖率记录为 ${(outlineCoverage * 100).toFixed(1)}%。`,
        action: '拆分“章节进度”和“大纲覆盖”，不要用单一覆盖率代表真实完成度。'
      })
    }
  }

  if (chapterSummaries.length > chapters.length && chapters.length > 0) {
    addFinding(findings, {
      id: 'summary-pollution',
      area: '上下文状态',
      severity: 'danger',
      title: '章节摘要数量超过章节数',
      detail: `当前摘要 ${chapterSummaries.length} 条，章节 ${chapters.length} 章，后续写作可能反复注入重复上下文。`,
      action: '摘要应按 chapterId 或 index 去重写入，并在恢复状态时做一次一致性校验。'
    })
  }

  if (duplicateTitleCount > 0) {
    addFinding(findings, {
      id: 'duplicate-titles',
      area: '章节结构',
      severity: 'warn',
      title: '存在重复章节标题',
      detail: `检测到 ${duplicateTitleCount} 组重复标题，读者会感觉章节推进停滞或顺序错乱。`,
      action: '保存章节前执行标题清洗、重复检测和用户确认。'
    })
  }

  if (emptyApproved.length > 0) {
    addFinding(findings, {
      id: 'empty-approved',
      area: '审核状态',
      severity: 'danger',
      title: '存在空内容已通过章节',
      detail: `${emptyApproved.length} 个章节状态为 approved 但正文为空，这是“假通过”的高风险信号。`,
      action: '通过状态必须绑定正文长度、审核记录和人工确认，空正文只能进入错误或待处理状态。'
    })
  }

  // 强制通过：优先看章节字段（forcedApproval），日志痕迹作为兜底
  if (forcedApprovedChapters.length > 0) {
    const reasonCounts = forcedApprovedChapters.reduce<Record<string, number>>((acc, ch) => {
      const r = chapterForcedApproval(ch)?.reason || 'unknown'
      acc[r] = (acc[r] || 0) + 1
      return acc
    }, {})
    const reasonSummary = Object.entries(reasonCounts).map(([k, v]) => `${k}×${v}`).join('、')
    addFinding(findings, {
      id: 'forced-approval',
      area: '审核状态',
      severity: 'danger',
      title: `${forcedApprovedChapters.length} 章处于强制通过态`,
      detail: `这些章节的 status='approved' 只是绕过了审核（原因：${reasonSummary}），并不代表真正合格，不能与正常通过章节混算。`,
      action: '在章节列表里逐章复核：接受则清除 forcedApproval 标记，不接受则改回 needs_review 或触发重写。'
    })
  } else if (forcedApprovalEntries.length > 0) {
    // 老项目：字段还没写入但日志有痕迹
    addFinding(findings, {
      id: 'forced-approval-legacy',
      area: '审核状态',
      severity: 'warn',
      title: '日志中存在强制通过痕迹',
      detail: `日志出现 ${forcedApprovalEntries.length} 条强制通过或递归保护记录，但章节本身未标记 forcedApproval —— 可能是旧数据。`,
      action: '打开对应章节手动确认或重跑一次强制通过操作，让新版把 forcedApproval 字段写入。'
    })
  }

  if (reviewNeeded.length > 0) {
    addFinding(findings, {
      id: 'review-backlog',
      area: '人工介入',
      severity: 'info',
      title: '有章节等待处理',
      detail: `${reviewNeeded.length} 个章节处于待审、审核中或错误状态。`,
      action: '提供按严重程度排序的修复队列，并允许用户逐章重写、编辑或退回细纲。'
    })
  }

  if (chapters.length === 0 && acts.length === 0 && productionLogs.length === 0) {
    addFinding(findings, {
      id: 'empty-project',
      area: '启动体验',
      severity: 'info',
      title: '项目还没有可诊断产物',
      detail: '当前没有大纲、演绎日志或出版章节，健康检查只能提供启动建议。',
      action: '先完成剧本工厂的种子、大纲和人工确认，再进入后续流程。'
    })
  }

  if (productionStatus && !['completed', 'idle'].includes(productionStatus) && currentScene > 0) {
    addFinding(findings, {
      id: 'production-in-progress',
      area: '断点续跑',
      severity: 'info',
      title: '演绎工厂存在中间状态',
      detail: `演绎状态为 ${productionStatus}，当前位置约为第 ${currentAct + 1} 卷 / 第 ${currentScene + 1} 场。`,
      action: '继续运行前先确认最近一场是否完整，避免恢复后重复演绎。'
    })
  }

  const maxSeverity = findings.reduce<HealthSeverity>((max, item) => (
    severityRank(item.severity) > severityRank(max) ? item.severity : max
  ), 'ok')

  const penalty = findings.reduce((sum, item) => {
    if (item.severity === 'danger') return sum + 22
    if (item.severity === 'warn') return sum + 12
    if (item.severity === 'info') return sum + 4
    return sum
  }, 0)
  const score = Math.max(0, Math.min(100, 100 - penalty))

  const headline = maxSeverity === 'danger'
    ? '当前项目存在会影响成稿可信度的高风险状态'
    : maxSeverity === 'warn'
      ? '当前项目可继续推进，但建议先处理结构性风险'
      : maxSeverity === 'info'
        ? '当前项目状态较轻，主要需要补足流程可见性'
        : '当前项目状态健康'

  const metrics: HealthMetric[] = [
    {
      label: '剧本轮次',
      value: `${scriptRounds.length}`,
      hint: fullScriptApproved ? '已标记通过' : '未见完整通过标记',
      severity: fullScriptApproved ? 'ok' : acts.length > 0 ? 'warn' : 'info'
    },
    {
      label: '章节进度',
      value: chapters.length > 0 ? `${cleanlyApprovedChapters.length}/${chapters.length}` : '0/0',
      hint: (() => {
        const parts: string[] = []
        if (targetChapters > 0) parts.push(`规划 ${targetChapters} 章`)
        if (forcedApprovedChapters.length > 0) parts.push(`另有 ${forcedApprovedChapters.length} 章强制通过待复核`)
        return parts.join(' · ') || '未见规划章数'
      })(),
      severity: emptyApproved.length > 0 ? 'danger'
        : forcedApprovedChapters.length > 0 ? 'warn'
        : reviewNeeded.length > 0 ? 'warn' : 'ok'
    },
    {
      label: '摘要一致性',
      value: `${chapterSummaries.length}/${chapters.length}`,
      hint: '摘要数 / 章节数',
      severity: chapterSummaries.length > chapters.length && chapters.length > 0 ? 'danger' : 'ok'
    },
    {
      label: '精修进度',
      value: `${refinedChapters.length}/${importedChapters.length}`,
      hint: importedChapters.length > 0 ? '已导入精修章节' : '未导入精修章节',
      severity: importedChapters.length > refinedChapters.length ? 'info' : 'ok'
    }
  ]

  const nextActions = findings
    .slice()
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
    .slice(0, 4)
    .map(item => item.action)

  const reviewQueue = buildReviewQueue(chapters)

  return { score, status: maxSeverity, headline, metrics, findings, nextActions, reviewQueue }
}

/**
 * 按严重度排序的章节审阅队列。用于健康度页展示"需要人工先看这几章"。
 *
 * 排序：forced-approval (最紧急，因为它被隐蔽地标记为通过) → empty-approved
 * → error → needs_review → under_review。同一批内按章节序号升序。
 */
export function buildReviewQueue(chapters: unknown[]): ReviewQueueItem[] {
  const items: ReviewQueueItem[] = []
  chapters.forEach((raw, i) => {
    const ch = asRecord(raw)
    const index = typeof ch.index === 'number' ? ch.index : i
    const title = chapterTitle(ch) || '未命名'
    const status = chapterStatus(ch)
    const contentLen = chapterContentLength(ch)
    const forced = chapterForcedApproval(ch)

    if (forced) {
      items.push({
        index, title,
        reason: 'forced-approval',
        reasonLabel: '强制通过待复核',
        severity: 'danger',
        detail: `绕过审核标记为通过（原因：${forced.reason || '未知'}）。`
      })
      return  // 一章只放一个最紧要的原因，避免队列爆炸
    }
    if (status === 'approved' && contentLen === 0) {
      items.push({
        index, title,
        reason: 'empty-approved',
        reasonLabel: '空正文却已通过',
        severity: 'danger',
        detail: '状态为 approved 但正文为空，属于假通过。'
      })
      return
    }
    if (status === 'error') {
      items.push({
        index, title,
        reason: 'error',
        reasonLabel: '撰写失败',
        severity: 'warn',
        detail: '史官撰写多次失败，需要人工重跑或跳过。'
      })
      return
    }
    if (status === 'needs_review') {
      items.push({
        index, title,
        reason: 'needs_review',
        reasonLabel: '监制建议复审',
        severity: 'warn',
        detail: '监制发现问题，建议人工评估后再决定通过/重写。'
      })
      return
    }
    if (status === 'under_review') {
      items.push({
        index, title,
        reason: 'under_review',
        reasonLabel: '审核中断',
        severity: 'info',
        detail: '审核循环没跑完就切走，重启后可能重新触发审核。'
      })
      return
    }
  })

  const reasonOrder: Record<ReviewReason, number> = {
    'forced-approval': 0,
    'empty-approved': 1,
    'error': 2,
    'needs_review': 3,
    'under_review': 4,
    'unwritten': 5
  }
  items.sort((a, b) => {
    const r = reasonOrder[a.reason] - reasonOrder[b.reason]
    return r !== 0 ? r : a.index - b.index
  })
  return items
}
