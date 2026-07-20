import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { loadScriptFactoryState, saveScriptFactoryState } from '@/api/ipc'
import { estimateCallCost, priceForModel } from '@/utils/modelPricing'
import type { Outline, PhaseType } from '@/types'

export interface MonitorReport {
  timestamp: string
  phase: 'script' | 'production' | 'publishing'
  round: number
  mutualPraise: boolean
  characterBreak: boolean
  plotStall: boolean
  logicError: boolean
  score: number
  warnings: string[]
  status: 'monitoring' | 'passed' | 'failed'
}

export interface ApiUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  budget: number
  // 单位：元 / 1K tokens（无模型单价时的全局回落单价，设置页可改）
  promptPrice: number
  completionPrice: number
  estimatedCost: number
  /** 分模型消耗（按 modelPricing 定价表计费；未收录模型走全局单价，不入此表） */
  byModel?: Record<string, { promptTokens: number; completionTokens: number; cost: number }>
}

export interface ChapterUsage {
  index: number
  title: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  estimatedCost: number
  timestamp: string
}

export const useProjectStore = defineStore('project', () => {
  const outline = ref<Outline | null>(null)
  const workflow = ref<WorkflowState>({
    currentPhase: 'script',
    completedPhases: [],
    isProcessing: false,
    message: '',
    progress: 0
  })

  const scriptScore = ref(0)
  const scriptRound = ref(0)
  const productionAct = ref(0)

  // 剧本工厂的当前灵感
  const currentSeedPrompt = ref('')

  // ★ 设定文件导入（世界观/人物/主线/物品等，手动输入或文件上传）
  const settingFiles = ref<Array<{ id: string; label: string; content: string }>>([])
  
  // 剧本工厂的对抗对话记录
  const battleLog = ref<Array<{id: string; speakerId: string; speakerName: string; content: string; timestamp: string}>>([])
  
  // 剧本工厂的生成大纲
  const generatedScript = ref<{ title: string; premise: string; acts: Array<{ title: string; summary: string; detail?: string; architectRaw?: string }> }>({ title: '', premise: '', acts: [] })

  // ★ 剧本工厂当前轮的原始输出（用于三栏面板展示）
  const architectContent = ref('')
  const lastCriticContent = ref('')
  const lastAuditorContent = ref('')

  // ★ timeline（扁平日志条目）+ allRounds（完整轮次记录），均持久化
  const timeline = ref<any[]>([])
  const allRounds = ref<any[]>([])

  // ★ 是否需要保存的标志（防止初始加载时触发保存）
  let isReadyToSave = false

  // ★ 断点续跑专用
  const runningPhase = ref<'idle' | 'architect' | 'critic' | 'auditor'>('idle')  // 当前运行阶段
  const archCurrentVersion = ref('')  // 最新编剧内容（用于下一轮续接）
  const criticHistory = ref<string[]>([])  // 所有审稿意见（可从allRounds重建，但存一份方便）

  // ★ 流式状态追踪（用于路由切换后恢复UI状态）
  const streamingRole = ref<string>('')  // 当前流式角色
  const streamingTaskId = ref<string>('')  // 当前流式任务ID

  // ★ 完整剧本已通过监制审查标志（控制"应用大纲"按钮）
  const fullScriptApproved = ref(false)

  // ★ 番茄投稿元数据（仅作者本人使用）
  const authorName = ref('')

  // ★ API 成本/Token 统计（默认单价按 SiliconFlow DeepSeek-V3 约 0.0012/0.006 元/1K tokens）
  const apiUsage = ref<ApiUsage>({
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    budget: 10_000_000,
    promptPrice: 0.0012,
    completionPrice: 0.006,
    estimatedCost: 0
  })
  const chapterUsage = ref<ChapterUsage[]>([])

  // 预算告警阈值（默认 80% / 100%）
  const budgetAlertRatio = ref(0.8)
  const budgetAlertFired = ref(false)

  // ★ 单章硬预算：单章成本/token 超过阈值时 ChapterRenderer 会主动 abort，
  //   避免个别章节因为反复修订/长搜索/触发递归吞掉整个项目预算。
  //   0 表示不限（默认关闭）。
  const perChapterTokenLimit = ref(0)
  const perChapterCostLimit = ref(0)

  // ★ 从文件加载状态
  async function loadFromFile() {
    try {
      const saved = await loadScriptFactoryState()
      if (saved && saved !== '{}') {
        const data = JSON.parse(saved)
        if (data.currentSeedPrompt !== undefined) currentSeedPrompt.value = data.currentSeedPrompt
        if (Array.isArray(data.settingFiles)) settingFiles.value = data.settingFiles
        if (data.battleLog !== undefined) battleLog.value = data.battleLog
        if (data.generatedScript !== undefined) generatedScript.value = data.generatedScript
        if (typeof data.scriptScore === 'number') scriptScore.value = data.scriptScore
        if (typeof data.scriptRound === 'number') scriptRound.value = data.scriptRound
        if (data.architectContent !== undefined) architectContent.value = data.architectContent
        if (data.lastCriticContent !== undefined) lastCriticContent.value = data.lastCriticContent
        if (data.lastAuditorContent !== undefined) lastAuditorContent.value = data.lastAuditorContent
        if (data.timeline !== undefined) timeline.value = data.timeline
        if (data.allRounds !== undefined) allRounds.value = data.allRounds
        if (data.runningPhase !== undefined) runningPhase.value = data.runningPhase
        if (typeof data.archCurrentVersion === 'string') archCurrentVersion.value = data.archCurrentVersion
        if (Array.isArray(data.criticHistory)) criticHistory.value = data.criticHistory
        if (typeof data.streamingRole === 'string') streamingRole.value = data.streamingRole
        if (typeof data.streamingTaskId === 'string') streamingTaskId.value = data.streamingTaskId
        if (typeof data.fullScriptApproved === 'boolean') fullScriptApproved.value = data.fullScriptApproved
        if (typeof data.authorName === 'string') authorName.value = data.authorName
        if (data.apiUsage) {
          apiUsage.value = {
            ...apiUsage.value,
            ...data.apiUsage,
            // 兼容旧数据：确保新字段存在
            promptPrice: data.apiUsage.promptPrice ?? 0.0012,
            completionPrice: data.apiUsage.completionPrice ?? 0.006,
            estimatedCost: data.apiUsage.estimatedCost ?? 0
          }
        }
        if (Array.isArray(data.chapterUsage)) chapterUsage.value = data.chapterUsage
        if (typeof data.budgetAlertRatio === 'number') budgetAlertRatio.value = data.budgetAlertRatio
        if (typeof data.perChapterTokenLimit === 'number') perChapterTokenLimit.value = Math.max(0, data.perChapterTokenLimit)
        if (typeof data.perChapterCostLimit === 'number') perChapterCostLimit.value = Math.max(0, data.perChapterCostLimit)
        console.log('[projectStore] 已从文件恢复剧本工厂状态')
      }
    } catch (e) {
      console.error('[projectStore] 加载文件失败:', e)
    } finally {
      isReadyToSave = true
    }
  }

  // ★ 保存到文件
  async function saveToFile() {
    if (!isReadyToSave) return
    try {
      const data = {
        currentSeedPrompt: currentSeedPrompt.value,
        settingFiles: settingFiles.value,
        battleLog: battleLog.value,
        generatedScript: generatedScript.value,
        scriptScore: scriptScore.value,
        scriptRound: scriptRound.value,
        architectContent: architectContent.value,
        lastCriticContent: lastCriticContent.value,
        lastAuditorContent: lastAuditorContent.value,
        timeline: timeline.value,
        allRounds: allRounds.value,
        runningPhase: runningPhase.value,
        archCurrentVersion: archCurrentVersion.value,
        criticHistory: criticHistory.value,
        streamingRole: streamingRole.value,
        streamingTaskId: streamingTaskId.value,
        fullScriptApproved: fullScriptApproved.value,
        authorName: authorName.value,
        apiUsage: apiUsage.value,
        chapterUsage: chapterUsage.value,
        budgetAlertRatio: budgetAlertRatio.value,
        perChapterTokenLimit: perChapterTokenLimit.value,
        perChapterCostLimit: perChapterCostLimit.value,
      }
      await saveScriptFactoryState(JSON.stringify(data))
    } catch (e) {
      console.error('[projectStore] 保存文件失败:', e)
    }
  }

  // 监听变化自动保存
  watch([currentSeedPrompt, settingFiles, battleLog, generatedScript, scriptScore, scriptRound, architectContent, lastCriticContent, lastAuditorContent, timeline, allRounds, runningPhase, archCurrentVersion, criticHistory, streamingRole, streamingTaskId, fullScriptApproved, authorName, apiUsage, chapterUsage], saveToFile, { deep: true })

  const monitorReports = ref<MonitorReport[]>([])
  const latestMonitor = computed(() => monitorReports.value.length > 0 ? monitorReports.value[monitorReports.value.length - 1] : null)

  const phaseUnlocked = computed(() => ({
    script: true,
    production: true,
    publishing: true
  }))

  function createProject(title: string, genre: string) {
    outline.value = { id: crypto.randomUUID(), projectId: '', premise: '', genre, themes: [], tone: '', worldSetting: { rules: '', rulesSummary: '', history: '', historySummary: '', geography: '', geographySummary: '' }, acts: [], version: 1 }
  }

  function updateOutline(updates: Partial<Outline>) { if (outline.value) outline.value = { ...outline.value, ...updates } }

  function completePhase(phase: string) {
    if (!workflow.value.completedPhases.includes(phase)) workflow.value.completedPhases.push(phase)
    const next: Record<string, PhaseType> = { script: 'production', production: 'publishing', publishing: 'publishing' }
    if (next[phase]) workflow.value.currentPhase = next[phase]
  }

  function setProcessing(processing: boolean, message: string = '') {
    workflow.value.isProcessing = processing
    workflow.value.message = message
  }

  function setProgress(progress: number) { workflow.value.progress = Math.min(100, Math.max(0, progress)) }

  function addMonitorReport(report: MonitorReport) { monitorReports.value.push(report) }

  function setSeedPrompt(prompt: string) { currentSeedPrompt.value = prompt }

  // ★ 设定文件操作
  function addSettingFile(label: string, content: string) {
    settingFiles.value.push({ id: crypto.randomUUID(), label: label.trim() || '未命名设定', content })
  }
  function removeSettingFile(id: string) {
    settingFiles.value = settingFiles.value.filter(f => f.id !== id)
  }
  function updateSettingFile(id: string, updates: Partial<{ label: string; content: string }>) {
    const f = settingFiles.value.find(f => f.id === id)
    if (f) { if (updates.label !== undefined) f.label = updates.label; if (updates.content !== undefined) f.content = updates.content }
  }
  function getSettingFilesText(): string {
    if (settingFiles.value.length === 0) return ''
    return settingFiles.value.map(f => `【${f.label}】\n${f.content}`).join('\n\n---\n\n')
  }
  
  function setBattleLog(log: Array<{id: string; speakerId: string; speakerName: string; content: string; timestamp: string}>) { battleLog.value = log }
  
  function addBattleMessage(msg: {id: string; speakerId: string; speakerName: string; content: string}) {
    battleLog.value.push({ ...msg, timestamp: new Date().toISOString() })
  }
  
  function setGeneratedScript(script: { title: string; premise: string; acts: Array<{ title: string; summary: string; detail?: string; architectRaw?: string }> }) { generatedScript.value = script }

  function setArchitectContent(content: string) { architectContent.value = content }
  function setLastCriticContent(content: string) { lastCriticContent.value = content }
  function setLastAuditorContent(content: string) { lastAuditorContent.value = content }

  async function reset() {
    outline.value = null
    workflow.value = { currentPhase: 'script', completedPhases: [], isProcessing: false, message: '', progress: 0 }
    scriptScore.value = 0
    scriptRound.value = 0
    productionAct.value = 0
    currentSeedPrompt.value = ''
    settingFiles.value = []
    battleLog.value = []
    monitorReports.value = []
    generatedScript.value = { title: '', premise: '', acts: [] }
    architectContent.value = ''
    lastCriticContent.value = ''
    lastAuditorContent.value = ''
    timeline.value = []
    allRounds.value = []
    runningPhase.value = 'idle'
    archCurrentVersion.value = ''
    criticHistory.value = []
    streamingRole.value = ''
    streamingTaskId.value = ''
    // 清除文件
    try {
      await saveScriptFactoryState('{}')
    } catch (e) {
      console.error('[projectStore] 清除文件失败:', e)
    }
  }

  // ★ 调用 OpenClaw 工具（通过 Gateway /tools/invoke）
  async function invokeTool(toolName: string, args: Record<string, unknown>): Promise<{ ok: boolean; content?: string; error?: string; result?: any }> {
    try {
      const result = await invoke<{ ok: boolean; content?: string; error?: string; result?: any }>("invoke_gateway_tool", {
        tool: toolName,
        args: JSON.stringify(args)
      })
      return result
    } catch (e: any) {
      console.error(`[invokeTool] ${toolName} 调用失败:`, e)
      return { ok: false, error: String(e) }
    }
  }

  function setFullScriptApproved(approved: boolean) { fullScriptApproved.value = approved }
  function setAuthorName(name: string) { authorName.value = name.trim() }

  function addChapterUsage(usage: any, chapterInfo: { index: number; title: string }) {
    if (!usage) return
    const promptTokens = Number(usage.prompt_tokens ?? usage.promptTokens ?? 0)
    const completionTokens = Number(usage.completion_tokens ?? usage.completionTokens ?? 0)
    const totalTokens = Number(usage.total_tokens ?? usage.totalTokens ?? (promptTokens + completionTokens))
    const estimatedCost = (promptTokens / 1000) * apiUsage.value.promptPrice + (completionTokens / 1000) * apiUsage.value.completionPrice
    chapterUsage.value.push({
      index: chapterInfo.index,
      title: chapterInfo.title,
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCost,
      timestamp: new Date().toISOString()
    })
  }

  function addApiUsage(usage: any, chapterInfo?: { index: number; title: string }) {
    if (!usage) return
    const promptTokens = Number(usage.prompt_tokens ?? usage.promptTokens ?? 0)
    const completionTokens = Number(usage.completion_tokens ?? usage.completionTokens ?? 0)
    const totalTokens = Number(usage.total_tokens ?? usage.totalTokens ?? (promptTokens + completionTokens))
    const model = typeof usage.model === 'string' ? usage.model : null
    // 分模型定价：定价表命中按模型价算，未命中回落全局单价（设置页）
    const estimatedCost = estimateCallCost(model, promptTokens, completionTokens, {
      promptPer1K: apiUsage.value.promptPrice,
      completionPer1K: apiUsage.value.completionPrice
    })
    apiUsage.value.promptTokens += promptTokens
    apiUsage.value.completionTokens += completionTokens
    apiUsage.value.totalTokens += totalTokens
    apiUsage.value.estimatedCost += estimatedCost
    if (model && priceForModel(model)) {
      const byModel = { ...(apiUsage.value.byModel || {}) }
      const cur = byModel[model] || { promptTokens: 0, completionTokens: 0, cost: 0 }
      byModel[model] = {
        promptTokens: cur.promptTokens + promptTokens,
        completionTokens: cur.completionTokens + completionTokens,
        cost: cur.cost + estimatedCost
      }
      apiUsage.value.byModel = byModel
    }
    if (chapterInfo) {
      chapterUsage.value.push({
        index: chapterInfo.index,
        title: chapterInfo.title,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost,
        timestamp: new Date().toISOString()
      })
    }
    // 预算告警
    const ratio = apiUsage.value.totalTokens / apiUsage.value.budget
    if (ratio >= 1 && !budgetAlertFired.value) {
      budgetAlertFired.value = true
      console.warn('[projectStore] ⚠️ API Token 预算已用尽！')
    } else if (ratio >= budgetAlertRatio.value && !budgetAlertFired.value) {
      budgetAlertFired.value = true
      console.warn(`[projectStore] ⚠️ API Token 已使用 ${(ratio * 100).toFixed(1)}%，接近预算上限`)
    }
  }

  function setBudget(budget: number) { apiUsage.value.budget = budget }
  function setPrices(promptPrice: number, completionPrice: number) {
    apiUsage.value.promptPrice = promptPrice
    apiUsage.value.completionPrice = completionPrice
  }
  function setBudgetAlertRatio(ratio: number) { budgetAlertRatio.value = Math.max(0, Math.min(1, ratio)) }
  function resetBudgetAlert() { budgetAlertFired.value = false }

  const remainingBudget = computed(() => Math.max(0, apiUsage.value.budget - apiUsage.value.totalTokens))
  const budgetUsageRatio = computed(() => apiUsage.value.budget > 0 ? apiUsage.value.totalTokens / apiUsage.value.budget : 0)
  const isBudgetExceeded = computed(() => apiUsage.value.totalTokens >= apiUsage.value.budget)

  // ★ 按章聚合 chapterUsage（一个章节可能有多次调用：初次撰写 + 修订 + 重写）
  //   返回 { index → { tokens, cost, calls, lastTitle } }
  const chapterCostMap = computed(() => {
    const map = new Map<number, { tokens: number; cost: number; calls: number; lastTitle: string }>()
    for (const entry of chapterUsage.value) {
      const prev = map.get(entry.index)
      if (prev) {
        prev.tokens += entry.totalTokens || 0
        prev.cost += entry.estimatedCost || 0
        prev.calls += 1
        prev.lastTitle = entry.title || prev.lastTitle
      } else {
        map.set(entry.index, {
          tokens: entry.totalTokens || 0,
          cost: entry.estimatedCost || 0,
          calls: 1,
          lastTitle: entry.title || ''
        })
      }
    }
    return map
  })

  function chapterCostAt(index: number) {
    return chapterCostMap.value.get(index)
  }

  /**
   * 检查某章节当前累计消耗是否触发单章硬预算。返回 'ok' | 'soft' | 'hard'。
   * - hard: token/cost 至少一个超上限，chronicler 应立刻停手
   * - soft: 距离上限 <=15%，可以警告用户但先跑完当前调用
   * - ok:  未接近
   * 任一 limit 为 0 视为不限。
   */
  function chapterBudgetState(index: number): 'ok' | 'soft' | 'hard' {
    const entry = chapterCostMap.value.get(index)
    if (!entry) return 'ok'
    const tokenLimit = perChapterTokenLimit.value
    const costLimit = perChapterCostLimit.value
    if (tokenLimit <= 0 && costLimit <= 0) return 'ok'
    const tokenRatio = tokenLimit > 0 ? entry.tokens / tokenLimit : 0
    const costRatio = costLimit > 0 ? entry.cost / costLimit : 0
    const ratio = Math.max(tokenRatio, costRatio)
    if (ratio >= 1) return 'hard'
    if (ratio >= 0.85) return 'soft'
    return 'ok'
  }

  function setPerChapterTokenLimit(limit: number) { perChapterTokenLimit.value = Math.max(0, Math.round(limit)) }
  function setPerChapterCostLimit(limit: number) { perChapterCostLimit.value = Math.max(0, limit) }

  return {
    outline, workflow, scriptScore, scriptRound, productionAct,
    currentSeedPrompt, settingFiles, battleLog, generatedScript,
    architectContent, lastCriticContent, lastAuditorContent,
    timeline, allRounds,
    runningPhase, archCurrentVersion, criticHistory,
    streamingRole, streamingTaskId, fullScriptApproved, authorName,
    apiUsage, chapterUsage, remainingBudget, budgetUsageRatio, isBudgetExceeded, budgetAlertRatio,
    chapterCostMap, chapterCostAt, chapterBudgetState,
    perChapterTokenLimit, perChapterCostLimit, setPerChapterTokenLimit, setPerChapterCostLimit,
    monitorReports, latestMonitor, phaseUnlocked,
    createProject, updateOutline, completePhase, setProcessing, setProgress, addMonitorReport, setSeedPrompt, setBattleLog, addBattleMessage, setGeneratedScript, setArchitectContent, setLastCriticContent, setLastAuditorContent, reset,
    addSettingFile, removeSettingFile, updateSettingFile, getSettingFilesText,
    loadFromFile, setFullScriptApproved, setAuthorName, addApiUsage, addChapterUsage, setBudget, setPrices, setBudgetAlertRatio, resetBudgetAlert,
    invokeTool
  }
})

interface WorkflowState {
  currentPhase: string
  completedPhases: string[]
  isProcessing: boolean
  message: string
  progress: number
}
