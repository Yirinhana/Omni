import { ref, computed, watch, onMounted, onActivated, onUnmounted, nextTick } from 'vue'
import { useAgentStream } from './useAgentStream'
import {
  filterThinkingContent,
  parseScriptActs,
  parseScenesFromDirectorOutput,
  parseCharactersFromDirectorOutput,
  parseCharacterBlock,
  sanitizeScene,
  validateScene
} from '@/utils/productionParsers'
import {
  buildDirectorParseScenesPrompt,
  buildSceneAuditPrompt,
  buildSupplementScenesPrompt,
  buildDirectorCreateCharactersPrompt,
  buildAddCharacterPrompt,
  buildDirectorNarratePrompt,
  buildActorPrompt,
  buildDirectorJudgeProgressPrompt,
  buildDirectorOrchestratePrompt,
  buildSupervisorCheckPrompt,
  buildAuditorReviewDecisionPrompt,
  buildRetryPrompt
} from '@/prompts/agents/director'

// ===== 类型定义 =====
export interface Character {
  id: string
  name: string
  role: '主角' | '配角' | '龙套'
  avatar: string
  status: 'idle' | 'speaking'
  profile: string
  actor: 'actor_a' | 'actor_b' | 'extra'
}

export interface Scene {
  title: string
  description: string
  events: string[]
  requiredChars: string[]
}

export interface DialogueMessage {
  id: string
  type: 'dialogue' | 'system' | 'character' | 'director'
  role: string
  speaker: string
  content: string
  summary?: string
  profile?: string
  expanded?: boolean
  timestamp: string
  sceneTitle?: string
  eventIndex?: number
}

export interface OutlineData {
  title?: string
}

export interface Chapter {
  index: number
  title: string
  summary: string
  content: string
}

export interface ProductionState {
  status: 'idle' | 'running' | 'paused' | 'stopped'
  pausedReason: string
  waitingForAgent: string
  concurrentAgents: string[]
  failedMessageId: string
  retryCount: number
  retryDelay: number
}

export interface LogEntry {
  timestamp: string
  level: 'info' | 'warn' | 'error' | 'success'
  category: string
  message: string
  details?: string
}

export interface AuditResult {
  id: string
  timestamp: string
  sceneTitle: string
  score: number
  threshold: number
  dimensions: { name: string; score: number; maxScore: number; reason: string }[]
  passed: boolean
  reason: string
  missing: string
  fabricated?: string
}

export interface JudgmentEntry {
  id: string
  timestamp: string
  sceneTitle: string
  eventIndex: number
  action: string
  actorOrder?: string[]
  redoTarget?: string
  redoReason?: string
}

export interface DirectorDecision {
  action: 'continue' | 'next_event' | 'add_char' | 'next_scene' | 'redo_scene' | 'redo_actor'
  actorOrder?: ('actor_a' | 'actor_b')[]
  reason?: string
  redoTarget?: 'actor_a' | 'actor_b'
  redoReason?: string
  narrate?: boolean
  narratorContent?: string
}

export interface ChatGroup {
  type: 'system' | 'speaker'
  speakerName: string
  speakerRole: string
  avatar: string
  messages: DialogueMessage[]
}

export function useProduction() {
  // ===== Agent 流式调用 =====
  const directorStream = useAgentStream()
  const actorAStream = useAgentStream()
  const actorBStream = useAgentStream()
  const auditorStream = useAgentStream()

  const invokeStream = async (agent: 'Master_Director' | 'Actor_A' | 'Actor_B' | 'Auditor_Prime', params: any, timeout = 120000) => {
    const startTime = Date.now()
    const streamName = agent
    logInfo('invokeStream', `调用 ${agent}...`, `timeout=${timeout}ms`)
    try {
      const streams: Record<string, any> = {
        'Master_Director': directorStream,
        'Actor_A': actorAStream,
        'Actor_B': actorBStream,
        'Auditor_Prime': auditorStream
      }
      const result = await streams[agent].invokeStream(agent, params, timeout)
      const duration = Date.now() - startTime
      if (result.success) {
        logSuccess('invokeStream', `${agent} 成功`, `耗时${duration}ms, 内容${result.content.length}字`)
      } else {
        logError('invokeStream', `${agent} 失败`, result.error || '未知错误')
      }
      return result
    } catch (e: any) {
      const duration = Date.now() - startTime
      logError('invokeStream', `${agent} 异常`, `${e?.message || e}, 耗时${duration}ms`)
      throw e
    }
  }

  // ===== 自愈系统:无限重试调用 =====
  const callAgentWithRetry = async (
    agent: 'Master_Director' | 'Actor_A' | 'Actor_B' | 'Auditor_Prime',
    params: any,
    timeout = 120000
  ): Promise<{ success: boolean; content: string; error?: string }> => {
    let delay = 2000
    productionState.value.retryCount = 0

    while (true) {
      try {
        productionState.value.retryCount++
        logInfo('callAgentWithRetry', `[${agent}] 调用尝试 #${productionState.value.retryCount}...`)

        const result = await invokeStream(agent, params, timeout)
        if (!result.success) {
          if (result.content && result.content.length > 500) {
            logInfo('callAgentWithRetry', `[${agent}] 部分成功(${result.content.length}字),视为有效结果`)
            productionState.value.retryDelay = 2000
            return { success: true, content: result.content }
          }
          logError('callAgentWithRetry', `[${agent}] 返回失败(#${productionState.value.retryCount})`, result.error || '未知错误')
          await new Promise(resolve => setTimeout(resolve, delay))
          delay = Math.min(delay * 2, 300000)
          productionState.value.retryDelay = delay
          continue
        }
        if (!result.content || result.content.trim().length === 0) {
          logError('callAgentWithRetry', '[' + agent + '] 返回成功但内容为空(#' + productionState.value.retryCount + '),视为失败重试')
          await new Promise(resolve => setTimeout(resolve, delay))
          delay = Math.min(delay * 2, 300000)
          productionState.value.retryDelay = delay
          continue
        }
        productionState.value.retryDelay = 2000

        return result
      } catch (e: any) {
        logError('callAgentWithRetry', `[${agent}] 失败(#${productionState.value.retryCount})`, `${e?.message || e}`)
        await new Promise(resolve => setTimeout(resolve, delay))
        delay = Math.min(delay * 2, 300000)
        productionState.value.retryDelay = delay
      }
    }
  }

  // ===== 自愈系统:全局暂停与恢复 =====
  const getAgentDisplayName = (agent: string): string => {
    const map: Record<string, string> = {
      'Master_Director': '总导演',
      'Actor_A': '演员A',
      'Actor_B': '演员B',
      'Auditor_Prime': '监制'
    }
    return map[agent] || agent
  }

  const auditScoreClass = (score: number): string => {
    if (score === -1) return 'audit-score-low'
    if (score >= 70) return 'audit-score-high'
    if (score >= 40) return 'audit-score-mid'
    return 'audit-score-low'
  }

  const auditDimScoreClass = (score: number, maxScore: number): string => {
    const ratio = maxScore > 0 ? score / maxScore : 0
    if (ratio >= 0.7) return 'audit-score-high'
    if (ratio >= 0.4) return 'audit-score-mid'
    return 'audit-score-low'
  }

  const waitForConcurrentAgentsToFinish = async () => {
    while (productionState.value.concurrentAgents.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 500))
    }
  }

  const handleAgentFailure = async (
    agent: string,
    failedMessageId: string,
    retryPrompt?: string
  ) => {
    productionState.value.status = 'paused'
    productionState.value.waitingForAgent = agent
    productionState.value.pausedReason = `等待 ${getAgentDisplayName(agent)} 恢复`
    productionState.value.failedMessageId = failedMessageId

    logWarn('handleAgentFailure', `⚠️ 全局暂停:${productionState.value.pausedReason}`)

    await waitForConcurrentAgentsToFinish()

    while (true) {
      try {
        const failedMsg = dialogueLog.value.find(m => m.id === failedMessageId)
        const scene = scenes.value[currentSceneIndex.value]
        const prompt = retryPrompt || buildRetryPrompt(
          agent,
          failedMsg?.content || '',
          scene?.title || '',
          scene?.description || ''
        )
        const correctContent = await callAgentWithRetry(agent as any, {
          messages: [{ role: 'user', content: prompt }]
        })

        if (!correctContent.success) {
          throw new Error(correctContent.error || 'Agent 返回失败')
        }

        const idx = dialogueLog.value.findIndex(m => m.id === failedMessageId)
        if (idx !== -1) {
          dialogueLog.value[idx].content = correctContent.content
          dialogueLog.value[idx].timestamp = getTimestamp()
          logSuccess('handleAgentFailure', `[${agent}] 内容已替换`)
        } else {
          dialogueLog.value.push({
            id: crypto.randomUUID(),
            type: 'dialogue',
            role: 'character',
            speaker: getAgentDisplayName(agent),
            content: correctContent.content,
            timestamp: getTimestamp()
          })
          logInfo('handleAgentFailure', `[${agent}] 添加恢复内容到日志`)
        }

        productionState.value.status = 'running'
        productionState.value.waitingForAgent = ''
        productionState.value.pausedReason = ''
        productionState.value.failedMessageId = ''
        logSuccess('handleAgentFailure', `✅ ${getAgentDisplayName(agent)} 已恢复,演绎继续`)

        break
      } catch (e: any) {
        logError('handleAgentFailure', `[${agent}] 恢复失败,继续等待`, `${e?.message || e}`)
        await new Promise(resolve => setTimeout(resolve, 5000))
      }
    }
  }

  // ===== 响应式状态 =====
  const productionProjectTitle = ref('')

  const characters = ref<Character[]>([])
  const expandedCharId = ref<string | null>(null)
  const dialogueLog = ref<DialogueMessage[]>([])
  const showTimelineView = ref(true)
  const isRunning = ref(false)

  const productionState = ref<ProductionState>({
    status: 'idle',
    pausedReason: '',
    waitingForAgent: '',
    concurrentAgents: [],
    failedMessageId: '',
    retryCount: 0,
    retryDelay: 2000
  })

  const messagesRef = ref<HTMLElement | null>(null)

  const activeCharacters = computed(() =>
    characters.value.filter(c => c.status === 'speaking')
  )

  const chatMessageGroups = computed<ChatGroup[]>(() => {
    const groups: ChatGroup[] = []
    for (const msg of dialogueLog.value) {
      if (msg.type === 'system' || msg.role === 'system') {
        groups.push({ type: 'system', speakerName: msg.speaker, speakerRole: 'system', avatar: '📢', messages: [msg] })
      } else {
        const last = groups[groups.length - 1]
        if (last && last.type === 'speaker' && last.speakerRole === msg.role && last.speakerName === msg.speaker) {
          last.messages.push(msg)
        } else {
          const char = characters.value.find(c => c.name === msg.speaker)
          const roleMap: Record<string, string> = {
            director: '🎬', actor_a: '🎭', actor_b: '🎪', narrator: '📖', character: '👤'
          }
          groups.push({
            type: 'speaker',
            speakerName: msg.speaker,
            speakerRole: msg.role,
            avatar: char?.avatar || roleMap[msg.role] || '💬',
            messages: [msg]
          })
        }
      }
    }
    return groups
  })

  // ===== 日志系统 =====
  const logs = ref<LogEntry[]>([])
  const showLogs = ref(false)

  const auditResults = ref<AuditResult[]>([])
  const lastSceneAuditResult = computed(() => auditResults.value.length > 0 ? auditResults.value[auditResults.value.length - 1] : null)

  const AUDIT_THRESHOLD = 70

  const addLog = (level: LogEntry['level'], category: string, message: string, details?: string) => {
    const now = new Date()
    const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    logs.value.push({ timestamp, level, category, message, details })
    if (logs.value.length > 500) logs.value = logs.value.slice(-100)
  }

  const logInfo = (category: string, message: string, details?: string) => addLog('info', category, message, details)
  const logWarn = (category: string, message: string, details?: string) => addLog('warn', category, message, details)
  const logError = (category: string, message: string, details?: string) => addLog('error', category, message, details)
  const logSuccess = (category: string, message: string, details?: string) => addLog('success', category, message, details)

  const outlineData = ref<OutlineData>({})
  const outlineRawContent = ref('')
  const hasOutline = computed(() => !!outlineData.value.title)

  // 场景状态
  const scenes = ref<Scene[]>([])
  const currentSceneIndex = ref(0)
  const currentEventIndex = ref(0)
  const sceneEventProgress = ref(new Map<number, number>())

  const getSceneEventIndex = (sceneIdx: number): number => sceneEventProgress.value.get(sceneIdx) ?? 0
  const setSceneEventIndex = (sceneIdx: number, val: number) => {
    sceneEventProgress.value.set(sceneIdx, val)
    writeDebugLog('PROG', `setSceneEventIndex: sceneIdx=${sceneIdx} val=${val} currentSceneIdx=${currentSceneIndex.value} willUpdateCurrentEventIdx=${sceneIdx === currentSceneIndex.value}`)
    if (sceneIdx === currentSceneIndex.value) { currentEventIndex.value = val; writeDebugLog('PROG', `currentEventIndex updated to ${val}`) }
  }
  const advanceSceneEventIndex = (sceneIdx: number) => setSceneEventIndex(sceneIdx, getSceneEventIndex(sceneIdx) + 1)
  const resetSceneEventIndex = (sceneIdx: number) => setSceneEventIndex(sceneIdx, 0)
  const totalScenes = computed(() => scenes.value.length)
  const currentScene = computed(() => scenes.value[currentSceneIndex.value] || null)

  // 断点续跑专用
  const runningPhase = ref<'idle' | 'parsing_scenes' | 'creating_characters' | 'narrating' | 'acting' | 'judging'>('idle')
  const eventTurnCount = ref(0)
  const sceneRetryCount = ref(0)

  const hasResumableState = ref(false)

  // UI 状态
  const dialogueExpandedId = ref<string | null>(null)
  const scriptExpanded = ref(false)
  const parsedScenes = ref<Scene[]>([])
  const parsedCharacters = ref<Character[]>([])
  function toggleScriptExpand() { scriptExpanded.value = !scriptExpanded.value }
  const containerRef = ref<HTMLElement | null>(null)
  const dialogueAreaRef = ref<HTMLElement | null>(null)
  const chaptersRef = ref<HTMLElement | null>(null)

  // 总导演判定记录
  const judgments = ref<JudgmentEntry[]>([])

  // 流式状态
  const streamingStatus = computed(() => {
    if (directorStream.isStreaming.value) return { text: '🎬 总导演分析中...', active: true }
    if (actorAStream.isStreaming.value) return { text: '🎭 演员A表演中...', active: true }
    if (actorBStream.isStreaming.value) return { text: '🎪 演员B表演中...', active: true }
    return { text: isRunning.value ? '处理中' : '待机', active: isRunning.value }
  })

  // ===== 工具函数 =====
  const debugLogLines: string[] = []
  const writeDebugLog = (category: string, message: string) => {
    const ts = getTimestamp()
    const line = `[${ts}] [${category}] ${message}`
    debugLogLines.push(line)
    console.log(`[DEBUG ${category}]`, message)
  }

  const getTimestamp = () => {
    const h = new Date().getHours().toString().padStart(2, '0')
    const m = new Date().getMinutes().toString().padStart(2, '0')
    return `${h}:${m}`
  }

  const scrollToBottom = async () => {
    await nextTick()
    if (messagesRef.value) {
      messagesRef.value.scrollTop = messagesRef.value.scrollHeight
    }
  }

  const dialogueIcon = (role: string): string => {
    const icons: Record<string, string> = {
      system: '🎬',
      actor_a: '🎭',
      actor_b: '🎪',
      extra: '👤',
      director: '🎬',
      narrator: '📖',
      character: '👤'
    }
    return icons[role] || '💬'
  }

  const isMsgStreaming = (msg: DialogueMessage): boolean => {
    if (!streamingStatus.value.active) return false
    return msg.id === dialogueLog.value[dialogueLog.value.length - 1]?.id
  }

  const toggleDialogueExpand = (id: string) => {
    dialogueExpandedId.value = dialogueExpandedId.value === id ? null : id
  }

  const toggleCharExpand = (id: string) => {
    const char = characters.value.find(c => c.id === id)
    if (!char) return

    const existingIdx = dialogueLog.value.findIndex(m => m.type === 'character' && m.speaker === char.name)
    if (existingIdx >= 0) {
      dialogueLog.value[existingIdx].expanded = !dialogueLog.value[existingIdx].expanded
    } else {
      dialogueLog.value.push({
        id: crypto.randomUUID(),
        type: 'character',
        role: 'character',
        speaker: char.name,
        content: `【${char.role}】${char.profile.slice(0, 100)}...`,
        summary: `【${char.role}】${char.name}`,
        profile: char.profile,
        expanded: true,
        timestamp: getTimestamp()
      })
      scrollToBottom()
    }
    expandedCharId.value = expandedCharId.value === id ? null : id
  }

  // ===== 核心逻辑:剧本加载 =====
  async function loadOutlineFromScriptFactory(silent = false, skipRestore = false) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const content = await invoke<string>('read_shared_file', { filename: 'outline_for_production.json' })
      const data = JSON.parse(content)

      outlineRawContent.value = data.architectRawContent || content

      outlineData.value = {
        title: data.title || ''
      }

      if (!silent) {
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `📥 已加载剧本《${data.title || '未命名'}》(完整剧本已加载)`,
          timestamp: getTimestamp()
        })
      }

      buildChapters()

      if (!skipRestore && outlineData.value.title) {
        await loadProductionState(outlineData.value.title)
      }
      enableSaving()
    } catch (e: any) {
      outlineRawContent.value = ''
      outlineData.value = {}
      const errorMsg = e?.message || String(e)
      if (!silent) {
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `❌ 加载剧本失败:${errorMsg.includes('not found') || errorMsg.includes('不存在') ? 'outline_for_production.json 文件不存在,请先在剧本工厂生成大纲' : errorMsg}`,
          timestamp: getTimestamp()
        })
      }
      console.error('[DirectorControl] 加载大纲失败:', e)
    }
  }

  // ===== 演绎状态持久化 =====
  let isReadyToSave = false

  function enableSaving() { isReadyToSave = true }

  async function saveProductionState() {
    if (!isReadyToSave) return
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const data = {
        title: outlineData.value.title,
        characters: characters.value,
        dialogueLog: dialogueLog.value,
        scenes: scenes.value,
        parsedScenes: parsedScenes.value,
        currentSceneIndex: currentSceneIndex.value,
        currentEventIndex: currentEventIndex.value,
        sceneEventProgress: Object.fromEntries(sceneEventProgress.value),
        sceneRetryCount: sceneRetryCount.value,
        eventTurnCount: eventTurnCount.value,
        runningPhase: runningPhase.value,
        judgments: judgments.value,
        auditResults: auditResults.value,
        savedAt: new Date().toISOString(),
      }
      await invoke('save_production_factory_state', { state: JSON.stringify(data) })
    } catch (e) { console.error('[saveProductionState]', e) }
  }

  async function loadProductionState(title: string): Promise<boolean> {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const content = await invoke<string>('load_production_factory_state')
      if (!content || content === '{}') return false
      const data = JSON.parse(content)
      if (data.characters?.length > 0) characters.value = data.characters
      if (data.dialogueLog?.length > 0) dialogueLog.value = data.dialogueLog
      if (data.scenes?.length > 0) scenes.value = data.scenes
      if (data.parsedScenes?.length > 0) parsedScenes.value = data.parsedScenes
      if (typeof data.currentSceneIndex === 'number') currentSceneIndex.value = data.currentSceneIndex
      if (typeof data.currentEventIndex === 'number') currentEventIndex.value = data.currentEventIndex
      if (data.sceneEventProgress && typeof data.sceneEventProgress === 'object') {
        sceneEventProgress.value = new Map(Object.entries(data.sceneEventProgress).map(([k, v]) => [Number(k), Number(v)]))
      }
      if (typeof data.sceneRetryCount === 'number') sceneRetryCount.value = data.sceneRetryCount
      if (typeof data.eventTurnCount === 'number') eventTurnCount.value = data.eventTurnCount
      if (data.runningPhase) runningPhase.value = data.runningPhase
      if (data.judgments?.length > 0) judgments.value = data.judgments
      if (data.auditResults?.length > 0) auditResults.value = data.auditResults
      if (data.characters?.length > 0 || data.scenes?.length > 0) {
        hasResumableState.value = true
      }

      productionProjectTitle.value = title
      console.log(`[loadProductionState] 已恢复: 场景${data.scenes?.length || 0}个, 日志${data.dialogueLog?.length || 0}条, 章节${data.chapters?.length || 0}章, runningPhase=${data.runningPhase}`)
      return data.characters?.length > 0 || data.scenes?.length > 0
    } catch (e) { return false }
  }

  async function resetProductionState() {
    characters.value = []
    dialogueLog.value = []
    scenes.value = []
    currentSceneIndex.value = 0
    currentEventIndex.value = 0
    sceneEventProgress.value.clear()
    sceneRetryCount.value = 0
    runningPhase.value = 'idle'
    judgments.value = []
    auditResults.value = []
    hasResumableState.value = false
    expandedCharId.value = null
    productionProjectTitle.value = ''

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('delete_production_factory_state')
    } catch (e) { console.error('[resetProductionState]', e) }

    dialogueLog.value.push({
      id: crypto.randomUUID(),
      type: 'system',
      role: 'system',
      speaker: '系统',
      content: '🗑️ 演绎状态已重置',
      timestamp: getTimestamp()
    })
  }

  function buildChapters() { /* 章节由出版工厂管理 */ }

  // ===== 核心逻辑:总导演解析场景 =====
  async function directorParseScenes(): Promise<Scene[]> {
    const scriptContent = outlineRawContent.value
    const prompt = buildDirectorParseScenesPrompt(scriptContent)

    dialogueLog.value.push({
      id: crypto.randomUUID(),
      type: 'director',
      role: 'director',
      speaker: '总导演',
      content: '正在分析完整剧本,提取场景和事件序列...',
      timestamp: getTimestamp()
    })
    scrollToBottom()

    let result = await callAgentWithRetry('Master_Director', {
      system: '【禁止思考】你是总导演。你必须且只能从剧本原文中忠实提取场景。禁止自行创作、编造任何剧本中没有的内容。场景标题必须来自剧本原文,事件必须逐一对应剧本情节点。输出完所有场景后,最后必须输出【完毕】。必须严格按照 ===场景N=== 格式输出。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      maxTokens: 32768
    }, 600000)

    const MAX_DIRECTOR_RETRIES = 5
    for (let di = 0; di < MAX_DIRECTOR_RETRIES; di++) {
      if (!result.success) {
        throw new Error(`场景解析失败: ${result.error}`)
      }

      writeDebugLog('PARSE-DEBUG', `content长度=${result.content.length} 前200=${result.content.slice(0, 200).replace(/\n/g, '↵')}`)
      writeDebugLog('PARSE-DEBUG', `末尾200=${result.content.slice(-200).replace(/\n/g, '↵')}`)

      const parsedResult = parseScenesFromDirectorOutput(result.content, addLog)
      writeDebugLog('PARSE-DEBUG', `parseScenes返回${parsedResult.length}个场景`)

      let auditPassed = true
      let auditReason = ''
      const GARBAGE_PATTERNS = [
        '根据用户的提示', '根据您的提示', '用户提到', '场景9、16缺少',
        '用户要求我', '你已经成功', '请严格按照', '严格按照剧本原文',
        '正在分析您的需求', '我已经成功', 'scene_index', '场景编号缺失',
        '正式场景编号', '请检查场景', '解析结果如下'
      ]
      const hasGarbage = GARBAGE_PATTERNS.some(p => result.content.includes(p))
      if (hasGarbage) {
        writeDebugLog('WARN', `场景解析输出疑似垃圾内容,触发重试`)
        auditPassed = false
        auditReason = '输出包含非场景内容(prompt回显或分析文字)'
        continue
      }

      let auditMissing = ''

      const hasCompletionMarker = /【完毕】/.test(result.content)
      writeDebugLog('PARSE-DEBUG', `完毕标记=${hasCompletionMarker} 解析场景数=${parsedResult.length}`)
      if (parsedResult.length === 0) {
        writeDebugLog('WARN', '场景解析返回0个场景,触发重试')
        auditPassed = false
        auditReason = '场景解析返回0个场景'
        continue
      }

      try {
        const auditPrompt = buildSceneAuditPrompt(outlineRawContent.value, result.content)
        const auditResult = await callAgentWithRetry('Auditor_Prime', {
          system: '你是监制。你的核心任务是检查总导演的场景解析是否忠实于剧本原文。如果总导演编造了剧本中没有的场景、事件或角色,必须判定 FAIL。严格按格式输出。',
          messages: [{ role: 'user', content: auditPrompt }],
          temperature: 0.3,
          maxTokens: 4000
        }, 120000)

        if (auditResult.success) {
          if (!auditResult.content || auditResult.content.trim().length === 0) {
            writeDebugLog('ERROR', '监制返回成功但内容为空,视为审核失败')
            auditPassed = false
            auditReason = '监制未输出任何内容'
            auditResults.value.push({
              id: crypto.randomUUID(), timestamp: new Date().toLocaleTimeString(), sceneTitle: '场景解析审核',
              score: 0, threshold: AUDIT_THRESHOLD,
              dimensions: [
                { name: '剧本忠实度', score: 0, maxScore: 40, reason: '监制无输出' },
                { name: '场景覆盖率', score: 0, maxScore: 30, reason: '监制无输出' },
                { name: '结局覆盖', score: 0, maxScore: 30, reason: '监制无输出' }
              ],
              passed: false, reason: '监制未输出任何内容', missing: '', fabricated: ''
            })
          } else {
            const auditText = auditResult.content
            writeDebugLog('AUDIT', `监制原文: ${auditText.slice(0, 500)}`)
            const auditTextNorm = auditText
              .replace(/：/g, ':')
              .replace(/—/g, '-')
              .replace(/／/g, '/')
              .replace(/（/g, '(')
              .replace(/）/g, ')')

            auditPassed = /审核结论[:]\s*PASS/i.test(auditTextNorm)

            const totalMatch = auditTextNorm.match(/总分[:]\s*(\d+)/)
            const parseDimension = (name: string): { score: number, reason: string } => {
              const normalized = auditText
                .replace(/\*\*/g, '')
                .replace(/：/g, ':')
                .replace(/—/g, '-')
                .replace(/／/g, '/')
                .replace(/（/g, '(')
                .replace(/）/g, ')')
                .replace(/\u2014/g, '-')
              const clean = normalized
              let m = clean.match(new RegExp(name + '[:]\s*(\d+)\s*\/\s*\d+\s*[-]\s*(.+)'))
              if (m) return { score: parseInt(m[1]), reason: m[2].trim() }
              m = clean.match(new RegExp(name + '[:]\s*(\d+)\s*\/\s*\d+\s*\n([\s\S]+?)(?=\n\n|\n[\u4e00-\u9fa5]+:|\n缺失|\n编造|\n理由|$)'))
              if (m) return { score: parseInt(m[1]), reason: m[2].trim().split('\n').join(' ').slice(0, 100) }
              m = clean.match(new RegExp(name + '[:]\s*(\d+)\s*\/\s*\d+'))
              if (m) return { score: parseInt(m[1]), reason: '合格' }
              m = clean.match(new RegExp(name + '[:]\s*(\d+)\s*分'))
              if (m) return { score: parseInt(m[1]), reason: '合格' }
              m = clean.match(new RegExp(name + '[:]\s*(\d+)'))
              if (m) return { score: parseInt(m[1]), reason: '' }
              const fullLineRegex = new RegExp('.*' + name + '.*', 'i')
              for (const line of clean.split('\n')) {
                if (fullLineRegex.test(line)) {
                  const nums = line.match(/\d+/g)
                  if (nums && nums.length >= 2) {
                    return { score: parseInt(nums[0]), reason: '(自动提取)' }
                  } else if (nums && nums.length === 1) {
                    return { score: parseInt(nums[0]), reason: '(自动提取)' }
                  }
                }
              }
              return { score: 0, reason: '未解析' }
            }
            const fidelity = parseDimension('剧本忠实度')
            const coverage = parseDimension('场景覆盖率')
            const ending = parseDimension('结局覆盖')
            const dimensionSum = fidelity.score + coverage.score + ending.score
            const totalScore = totalMatch ? parseInt(totalMatch[1]) : (dimensionSum > 0 ? dimensionSum : 0)
            if (totalScore === 0 && fidelity.reason === '未解析' && coverage.reason === '未解析' && ending.reason === '未解析') {
              writeDebugLog('AUDIT', `⚠️ 评分解析全失败! fidelity=${fidelity.score} coverage=${coverage.score} ending=${ending.score} auditTextNorm=${auditTextNorm.substring(0, 200)}`)
            }
            auditResults.value.push({
              id: crypto.randomUUID(), timestamp: new Date().toLocaleTimeString(), sceneTitle: '场景解析审核',
              score: totalScore,
              threshold: AUDIT_THRESHOLD,
              dimensions: [
                { name: '剧本忠实度', score: fidelity.score, maxScore: 40, reason: fidelity.reason },
                { name: '场景覆盖率', score: coverage.score, maxScore: 30, reason: coverage.reason },
                { name: '结局覆盖', score: ending.score, maxScore: 30, reason: ending.reason }
              ],
              passed: auditPassed,
              reason: (auditTextNorm.match(/理由[:]([^\n]+)/) || [])[1]?.trim() || '',
              missing: (auditTextNorm.match(/缺失[:]([^\n]+)/) || [])[1]?.trim() || '',
              fabricated: (auditTextNorm.match(/编造[:]([^\n]+)/) || [])[1]?.trim() || ''
            })

            if (!auditPassed) {
              const reasonMatch = auditTextNorm.match(/理由[:]([^\n]+)/)
              auditReason = reasonMatch ? reasonMatch[1].trim() : '监制认为场景解析不完整'
              const missingMatch = auditTextNorm.match(/缺失[:]([^\n]+)/)
              auditMissing = missingMatch ? missingMatch[1].trim() : ''
              writeDebugLog('WARN', `监制审核不通过: ${auditReason}`)
              if (auditMissing) {
                writeDebugLog('WARN', `缺失内容: ${auditMissing}`)
              }
            } else {
              writeDebugLog('PERSIST', '监制审核通过')
            }
          }
        }
      } catch (e: any) {
        writeDebugLog('WARN', `监制审核异常: ${e?.message || e}, 跳过审核`)
      }

      if (auditPassed) {
        writeDebugLog('PERSIST', `场景解析完成: ${parsedResult.length}个场景/${result.content.length}字符, 审核通过`)
        return parsedResult
      }

      writeDebugLog('WARN', `场景解析审核未通过 #${di + 1}: ${auditReason || '审核未知失败'}`)

      if (di >= MAX_DIRECTOR_RETRIES - 1) {
        writeDebugLog('ERROR', `场景解析 ${MAX_DIRECTOR_RETRIES} 次均未通过审核,返回 ${parsedResult.length} 个场景(可能不完整)`)
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `⚠️ 场景解析 ${MAX_DIRECTOR_RETRIES} 次未通过监制审核,返回 ${parsedResult.length} 个场景。部分场景可能缺失,可在出版阶段补充。`,
          timestamp: getTimestamp()
        })
        return parsedResult
      }

      await new Promise(r => setTimeout(r, 5000))

      const existingTitles = parsedResult.map(s => s.title).join('、')
      const retryPrompt = buildSupplementScenesPrompt(outlineRawContent.value, existingTitles, auditReason, auditMissing)

      const supplementResult = await callAgentWithRetry('Master_Director', {
        system: '你是总导演。必须严格按照剧本原文补充遗漏场景,不得自行编造。只输出遗漏场景,不要重复已有场景。必须严格按照 ===场景N=== 格式输出,每个场景必须有标题、描述、事件、需要角色。',
        messages: [{ role: 'user', content: retryPrompt }],
        temperature: 0.5,
        maxTokens: 32000
      }, 300000)

      if (supplementResult.success) {
        const newScenes = parseScenesFromDirectorOutput(supplementResult.content, addLog)
        const existingTitlesSet = new Set(parsedResult.map(s => s.title))
        let addedCount = 0
        for (const ns of newScenes) {
          const sanitized = sanitizeScene(ns)
          if (!validateScene(sanitized)) {
            addLog('warn', 'supplement', `补充场景被过滤: "${ns.title.slice(0, 20)}"`)
            continue
          }
          if (!existingTitlesSet.has(sanitized.title)) {
            parsedResult.push(sanitized)
            existingTitlesSet.add(sanitized.title)
            addedCount++
          }
        }
        addLog('info', 'supplement', `补充场景: 新增${addedCount}个, 过滤后总${parsedResult.length}个`)
        if (addedCount === 0) {
          addLog('warn', 'supplement', '补充场景为0,可能模型输出格式异常或全被validateScene过滤')
        }
        result = {
          success: true,
          content: parsedResult.map((s, i) => '===场景' + (i + 1) + '===\n标题:' + s.title + '\n描述:' + s.description + '\n事件:\n' + s.events.map((e, ei) => (ei + 1) + '. ' + e).join('\n') + '\n需要角色:' + s.requiredChars.join('、')).join('\n\n')
        }
      }
    }

    writeDebugLog('ERROR', '场景解析异常退出(for循环意外结束)')
    return []
  }

  // ===== 核心逻辑:总导演创建角色 =====
  async function directorCreateInitialCharacters(scene: Scene): Promise<Character[]> {
    logInfo('directorCreateInitialCharacters', `开始为场景创建角色`, `scene: ${scene.title}, 需要角色: ${scene.requiredChars.join(', ')}`)
    const prompt = buildDirectorCreateCharactersPrompt(outlineRawContent.value, scene)

    dialogueLog.value.push({
      id: crypto.randomUUID(),
      type: 'director',
      role: 'director',
      speaker: '总导演',
      content: `正在为场景《${scene.title}》创建初始角色...`,
      timestamp: getTimestamp()
    })
    scrollToBottom()

    const result = await callAgentWithRetry('Master_Director', {
      system: '【禁止思考】你是总导演。角色必须来自剧本中的实际人物,性格背景必须与剧本一致。必须严格按照 ===演员A=== / ===演员B=== / ===龙套=== 分区,每个角色用 {姓名:xxx} 等格式输出。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      maxTokens: 8000
    }, 120000)

    if (!result.success) {
      throw new Error(`角色创建失败: ${result.error}`)
    }

    return parseCharactersFromDirectorOutput(filterThinkingContent(result.content), writeDebugLog)
  }

  // ===== 核心逻辑:动态补充角色 =====
  async function directorAddCharacter(scene: Scene, currentChars: Character[], reason: string): Promise<Character | null> {
    const existingNames = currentChars.map(c => c.name).join('、')
    const prompt = buildAddCharacterPrompt(scene, existingNames, reason)

    dialogueLog.value.push({
      id: crypto.randomUUID(),
      type: 'director',
      role: 'director',
      speaker: '总导演',
      content: `根据剧情需要,补充新角色...`,
      timestamp: getTimestamp()
    })
    scrollToBottom()

    const result = await callAgentWithRetry('Master_Director', {
      system: '【禁止思考】你是总导演。只输出一个角色的完整信息,使用 {姓名:xxx} 等格式。不要添加任何其他内容。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      maxTokens: 2000
    }, 120000)

    if (!result.success) return null

    const char = parseCharacterBlock(result.content, '龙套', 'extra')
    if (char) {
      dialogueLog.value.push({
        id: crypto.randomUUID(),
        type: 'system',
        role: 'system',
        speaker: '系统',
        content: `✨ 新角色登场:${char.name}`,
        timestamp: getTimestamp()
      })
    }
    return char
  }

  // ===== 核心逻辑:总导演旁白 =====
  async function directorNarrate(scene: Scene, event: string, eventType: 'scene_open' | 'event_start' | 'event_transition') {
    const eventTypeLabel = eventType === 'scene_open' ? '场景开场' : eventType === 'event_start' ? '事件开始' : '事件过渡'
    const dialogueHistory = dialogueLog.value.slice(-8).map(m => `[${m.speaker}] ${m.content.slice(0, 80)}`).join('\n')
    const prompt = buildDirectorNarratePrompt(scene, event, eventTypeLabel, dialogueHistory, outlineRawContent.value)

    const result = await callAgentWithRetry('Master_Director', {
      system: '你是总导演兼旁白。用简洁有力的文字描写场景环境和氛围,为演员演绎铺路。只输出旁白,不要任何格式。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      maxTokens: 8000
    }, 60000)

    if (result.success) {
      const cleanContent = filterThinkingContent(result.content)
      const isPromptEcho =
        cleanContent.toLowerCase().startsWith('the user wants me to be') ||
        cleanContent.includes('用户希望我') ||
        cleanContent.includes('让我为当前') ||
        cleanContent.includes('let me write a narration') ||
        cleanContent.includes('我需要为当前') ||
        (cleanContent.toLowerCase().includes('narrat') && cleanContent.toLowerCase().includes('scene')) ||
        (cleanContent.includes('描述') && cleanContent.includes('场景')) ||
        (cleanContent.length < 15)

      if (isPromptEcho) {
        writeDebugLog('NARRATOR', `⚠️ 旁白被丢弃(疑似prompt回显):${cleanContent.slice(0, 60)}...`)
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'narrator',
          speaker: '旁白',
          content: `⚠️ 旁白生成失败(疑似模型回显),请重试`,
          sceneTitle: scene.title,
          timestamp: getTimestamp()
        })
        scrollToBottom()
      } else {
        writeDebugLog('NARRATOR', `旁白完成:${cleanContent.slice(0, 30)}...`)
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'narrator',
          speaker: '旁白',
          content: cleanContent,
          sceneTitle: scene.title,
          timestamp: getTimestamp()
        })
        scrollToBottom()
      }
    } else {
      writeDebugLog('NARRATOR', `旁白失败:${result.error || 'unknown'}`)
      dialogueLog.value.push({
        id: crypto.randomUUID(),
        type: 'system',
        role: 'narrator',
        speaker: '旁白',
        content: `⚠️ 旁白超时失败:${result.error || 'unknown'}`,
        sceneTitle: scene.title,
        timestamp: getTimestamp()
      })
      scrollToBottom()
    }
  }

  // ===== 核心逻辑:演员演绎 =====
  async function callActor(
    actorType: 'actor_a' | 'actor_b',
    char: Character,
    scene: Scene,
    event: string,
    context: string
  ) {
    const allCharsProfile = characters.value.map(c => {
      return `[${c.name}] ${c.profile}`
    }).join('\n\n')

    const prompt = buildActorPrompt(char, scene, event, allCharsProfile, context)

    characters.value = characters.value.map(c =>
      c.id === char.id ? { ...c, status: 'speaking' } : c
    )

    const agentName = actorType === 'actor_a' ? 'Actor_A' : 'Actor_B'
    productionState.value.concurrentAgents.push(agentName)

    let result
    try {
      result = await invokeStream(agentName, {
        system: `你是${char.name}。不是在"演"${char.name},你就是${char.name}本人。

**核心原则:沉浸式角色扮演**
- 你拥有${char.name}的全部记忆、性格、情感、习惯
- 你以第一人称视角体验这个世界
- 你的每句话、每个动作、每个想法都源于角色的真实内心
- 你不是在"写小说",你是在"生活"--用身体感受、用语言表达

**输出格式(必须遵守):**
- 对话:直接说,用引号包裹--"你的话"
- 心理:角色内心独白,用【】--【我的想法】
- 动作:身体行为,用()--(抬手)
- 三者自然穿插,像真实生活中那样

**行为规则(最重要):**
- 你的反应必须符合【表/里性格】和【行事风格】。性格写在角色卡里,第一反应就得是那个性格
- 对手说什么、你之前做过什么,直接决定回应。不用铺垫、不用层次、不用递进
- 你不是作家,你在生活。人在情境里直接反应:害怕就害怕,冷静就冷静
- 禁止通用模板

只输出角色本人的对话/动作/心理,不要剧本分析或导演注释
- 【】仅限角色此刻真实的内心感受,不是编剧笔记或导演指示
- 如果你需要思考怎么写,把思考放在输出之外。输出里只能有角色的内容
`,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.8,
        maxTokens: 8000
      }, 120000)
    } catch (e: any) {
      productionState.value.concurrentAgents = productionState.value.concurrentAgents.filter(a => a !== agentName)
      const placeholderMsgId = crypto.randomUUID()
      dialogueLog.value.push({ id: placeholderMsgId, type: 'dialogue', role: actorType, speaker: char.name, content: `⚠️ ${char.name}正在等待恢复...`, sceneTitle: scene.title, eventIndex: currentEventIndex.value + 1, timestamp: getTimestamp() })
      scrollToBottom()
      await handleAgentFailure(agentName, placeholderMsgId, prompt)
      throw e
    }

    productionState.value.concurrentAgents = productionState.value.concurrentAgents.filter(a => a !== agentName)

    if (!result.success) {
      const placeholderMsgId = crypto.randomUUID()
      dialogueLog.value.push({ id: placeholderMsgId, type: 'dialogue', role: actorType, speaker: char.name, content: `⚠️ ${char.name}正在等待恢复...`, sceneTitle: scene.title, eventIndex: currentEventIndex.value + 1, timestamp: getTimestamp() })
      await handleAgentFailure(agentName, placeholderMsgId, prompt)
      scrollToBottom()
      return
    }

    if (result.success) {
      const cleanContent = filterThinkingContent(result.content)
      const isPromptEcho =
        cleanContent.toLowerCase().startsWith('the user wants me to be') ||
        cleanContent.includes('用户希望我') ||
        cleanContent.includes('让我扮演') ||
        cleanContent.includes('我需要扮演') ||
        cleanContent.includes('let me write') ||
        cleanContent.includes('我是一个角色') ||
        cleanContent.includes('我会为') ||
        (cleanContent.toLowerCase().includes('actor') && cleanContent.toLowerCase().includes('character')) ||
        (cleanContent.includes('我要') && cleanContent.includes('演绎')) ||
        (cleanContent.length < 15)

      if (isPromptEcho) {
        writeDebugLog('ACTOR', `⚠️ ${actorType}(${char.name})演绎被丢弃(疑似prompt回显):${cleanContent.slice(0, 60)}...`)
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `⚠️ ${char.name}演绎生成失败(疑似模型回显),请重试`,
          sceneTitle: scene.title,
          eventIndex: currentEventIndex.value + 1,
          timestamp: getTimestamp()
        })
        scrollToBottom()
      } else {
        writeDebugLog('ACTOR', `${actorType}饰演${char.name}演绎完成,内容长度${cleanContent.length}字`)
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'dialogue',
          role: actorType,
          speaker: char.name,
          content: cleanContent,
          sceneTitle: scene.title,
          eventIndex: currentEventIndex.value + 1,
          timestamp: getTimestamp()
        })
        scrollToBottom()
      }
    } else {
      const placeholderMsgId = crypto.randomUUID()
      dialogueLog.value.push({
        id: placeholderMsgId,
        type: 'dialogue',
        role: actorType,
        speaker: char.name,
        content: `⚠️ ${char.name}正在等待恢复...`,
        sceneTitle: scene.title,
        eventIndex: currentEventIndex.value + 1,
        timestamp: getTimestamp()
      })
      await handleAgentFailure(agentName, placeholderMsgId, prompt)
      scrollToBottom()
    }
  }

  // ===== 核心逻辑:监制质量评估 =====
  async function supervisorCheck(scene: Scene): Promise<{ quality: number; decision: string; target?: string; reason?: string; dimensions?: Record<string, number> }> {
    const sceneDialogues = dialogueLog.value
      .filter(d => d.sceneTitle === scene.title && d.type === 'dialogue')
      .map(d => `[${d.speaker}] ${d.content}`).join('\n')

    const prompt = buildSupervisorCheckPrompt(scene, sceneDialogues)

    const result = await callAgentWithRetry('Auditor_Prime', {
      system: '你是资深监制。评估质量时JSON格式:{"quality":分数,"d1":角色一致性,"d2":剧情合理性,"d3":文学表现力,"d4":场景完整性,"decision":"continue或redo","target":"actor_a或actor_b","reason":"原因+改进建议"}。分数<80需要重来。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      maxTokens: 4000
    }, 60000)

    if (!result.success) return { quality: 90, decision: 'continue' }

    const text = filterThinkingContent(result.content).trim()
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        return {
          quality: Number(parsed.quality) || 90,
          decision: parsed.decision?.toLowerCase() || 'continue',
          target: parsed.target || 'actor_a',
          reason: parsed.reason || '',
          dimensions: {
            characterConsistency: Number(parsed.d1) || 20,
            plotLogic: Number(parsed.d2) || 20,
            literaryQuality: Number(parsed.d3) || 20,
            sceneCompleteness: Number(parsed.d4) || 20
          }
        }
      }
    } catch (e) { /* ignore */ }

    return { quality: 90, decision: 'continue' }
  }

  // ===== 核心逻辑:总导演判定 =====
  async function directorJudgeProgress(scene: Scene, dialogueHistory: string): Promise<DirectorDecision> {
    const retryInfo = sceneRetryCount.value > 0 ? `重试第${sceneRetryCount.value}次` : '首次判定'
    logInfo('directorJudgeProgress', `开始判定 ${scene.title}`, `${retryInfo}, 对话${dialogueHistory.split('\n').length}条`)
    const sceneDialogues = dialogueLog.value
      .filter(d => d.sceneTitle === scene.title && d.type === 'dialogue')
      .map(d => `[${d.speaker}] ${d.content}`).join('\\n')

    const scriptSummary = outlineRawContent.value

    const prompt = buildDirectorJudgeProgressPrompt(
      scene,
      currentEventIndex.value,
      scriptSummary,
      sceneDialogues,
      dialogueHistory,
      retryInfo
    )

    const result = await callAgentWithRetry('Master_Director', {
      system: '【禁止思考】你是总导演兼监制。你必须严格对照剧本判定演绎是否偏离。如果演员演绎偏离剧本剧情,必须判定 redo_scene 或 redo_actor。用JSON格式回复。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      maxTokens: 8000
    }, 90000)

    if (!result.success) return { action: 'continue', actorOrder: ['actor_a', 'actor_b'] }

    const text = filterThinkingContent(result.content).trim()
    writeDebugLog('DIRECTOR', `判定完成,内容长度${text.length}字`)

    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        const decision = parsed.decision?.trim().toLowerCase()
        const score = parsed.assessment?.总分 || 0
        const actorOrder = parsed.actorOrder || ['actor_a', 'actor_b']

        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'director',
          speaker: '总导演',
          content: `📊 质量评估:合理性${parsed.assessment?.合理性 || '?'} 角色塑造${parsed.assessment?.角色塑造 || '?'} 文学性${parsed.assessment?.文学性 || '?'} 完整性${parsed.assessment?.完整性 || '?'} 总分${score} | ${parsed.reasoning || ''}`,
          timestamp: getTimestamp()
        })

        if (decision === 'next_scene') {
          sceneRetryCount.value = 0
          return { action: 'next_scene' }
        }
        if (decision === 'next_event') return { action: 'next_event' }
        if (decision === 'add_char') return { action: 'add_char' }
        if (decision === 'redo_scene') {
          sceneRetryCount.value++
          return { action: 'redo_scene' }
        }
        if (decision === 'redo_actor') {
          const redoTarget = parsed.redoTarget || 'actor_a'
          const redoReason = parsed.redoReason || '演绎质量不佳'
          dialogueLog.value.push({
            id: crypto.randomUUID(),
            type: 'system',
            role: 'director',
            speaker: '总导演',
            content: `🔄 导演要求 ${redoTarget === 'actor_a' ? '演员A' : '演员B'} 重来:${redoReason}`,
            timestamp: getTimestamp()
          })
          return { action: 'redo_actor', redoTarget, redoReason, actorOrder }
        }
        return { action: 'continue', actorOrder }
      }
    } catch (e) { /* JSON解析失败 */ }

    if (text.includes('next_scene')) return { action: 'next_scene' }
    if (text.includes('next_event')) return { action: 'next_event' }
    if (text.includes('add_char')) return { action: 'add_char' }
    if (text.includes('redo_actor')) return { action: 'redo_actor', redoTarget: 'actor_a', redoReason: '导演要求重来' }
    if (text.includes('redo_scene') || (text.includes('redo') && !text.includes('redo_reason') && !text.includes('原因'))) return { action: 'redo_scene' }
    return { action: 'continue', actorOrder: ['actor_a', 'actor_b'] }
  }

  // ===== 核心逻辑:总导演调度 =====
  async function callDirectorOrchestrate(scene: Scene, event: string, turnCount: number): Promise<{
    actorOrder: string[]
    narrate: boolean
    isEventDone: boolean
    instruction: string
  }> {
    const recentDialogue = dialogueLog.value.slice(-8).map(d => `[${d.speaker}] ${d.content.slice(0, 100)}`).join('\n')
    const charActorMap = characters.value.map(c => {
      const actorLabel = c.actor === 'actor_a' ? '演员A' : c.actor === 'actor_b' ? '演员B' : '龙套'
      return `${c.name}→${actorLabel}`
    }).join('、')

    const normalizeN = (n: string) => (n || '').split('·')[0].trim()
    const eventActors = scene.requiredChars
      .map(name => {
        const char = characters.value.find(c => normalizeN(c.name) === normalizeN(name))
        return char ? `${char.name}(${char.actor === 'actor_a' ? '演员A' : char.actor === 'actor_b' ? '演员B' : '龙套'})` : null
      }).filter(Boolean).join('、')

    const prompt = buildDirectorOrchestratePrompt(scene, event, turnCount, recentDialogue, charActorMap, eventActors)

    const result = await callAgentWithRetry('Master_Director', {
      system: '【禁止思考】你是总导演,只负责调度。决定谁上场、是否旁白、事件是否完成。用JSON格式回复。不参与演绎。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      maxTokens: 4000
    }, 90000)

    if (!result.success) {
      return { actorOrder: ['actor_a', 'actor_b'], narrate: false, isEventDone: false, instruction: '' }
    }

    const text = filterThinkingContent(result.content).trim()
    try {
      let jsonStr = null
      const lastBraceOpen = text.lastIndexOf('{')
      const lastBraceClose = text.lastIndexOf('}')
      if (lastBraceOpen !== -1 && lastBraceClose > lastBraceOpen) {
        jsonStr = text.substring(lastBraceOpen, lastBraceClose + 1)
      }
      if (!jsonStr) {
        const jsonMatch = text.match(/\{[\s\S]*\}/)
        if (jsonMatch) jsonStr = jsonMatch[0]
      }
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr)
        writeDebugLog('ORCH', `JSON OK: isEventDone=${parsed.isEventDone}`)
        let isDone = parsed.isEventDone ?? false
        if (turnCount === 0 && isDone) {
          writeDebugLog('ORCH', `Override: first turn, forcing isEventDone=false (no acting yet)`)
          isDone = false
        }
        const forcedDone = turnCount >= 5 ? true : isDone
        if (forcedDone && !isDone) writeDebugLog('ORCH', `Fallback: forcing isEventDone=true (turn ${turnCount})`)
        return {
          actorOrder: parsed.actorOrder || ['actor_a', 'actor_b'],
          narrate: parsed.narrate ?? false,
          isEventDone: forcedDone,
          instruction: parsed.instruction || ''
        }
      }
    } catch (e) {
      writeDebugLog('ORCH', `JSON parse failed: ${e}`)
    }

    return { actorOrder: ['actor_a', 'actor_b'], narrate: false, isEventDone: false, instruction: '' }
  }

  // ===== 核心逻辑:监制审核裁定 =====
  async function callAuditorReviewDecision(
    scene: Scene,
    directorDecision: DirectorDecision,
    recentDialogue: string
  ): Promise<{
    verdict: 'agree' | 'disagree'
    override?: DirectorDecision
    reason: string
  }> {
    const charList = characters.value.map(c => `${c.name}(${c.actor})`).join('、')
    const prompt = buildAuditorReviewDecisionPrompt(scene, directorDecision, recentDialogue, charList)

    const result = await callAgentWithRetry('Auditor_Prime', {
      system: '【禁止思考】你是监制,凌驾于总导演之上。审核导演裁定,防止误判和死循环。用JSON格式回复。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      maxTokens: 4000
    }, 90000)

    if (!result.success) {
      return { verdict: 'agree', reason: '监制调用失败,默认同意导演裁定' }
    }

    const text = filterThinkingContent(result.content).trim()
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        return {
          verdict: parsed.verdict === 'disagree' ? 'disagree' : 'agree',
          override: parsed.override,
          reason: parsed.reason || ''
        }
      }
    } catch (e) { /* JSON parse failed */ }

    return { verdict: 'agree', reason: '解析失败,默认同意' }
  }

  // ===== 重新演绎(保留已解析的场景/角色,只重置演绎状态) =====
  async function reActProduction() {
    if (parsedScenes.value.length === 0) {
      writeDebugLog('PERSIST', '无解析地基,走完整重新演绎')
      await restartProduction()
      return
    }

    if (!confirm('确认重新开始演绎?场景解析结果将保留,但演绎进度将重置。')) return

    scenes.value = JSON.parse(JSON.stringify(parsedScenes.value))
    characters.value = []
    parsedCharacters.value = []

    dialogueLog.value = []
    currentSceneIndex.value = 0
    currentEventIndex.value = 0
    sceneEventProgress.value.clear()
    eventTurnCount.value = 0
    sceneRetryCount.value = 0
    judgments.value = []
    auditResults.value = []
    hasResumableState.value = false
    runningPhase.value = 'idle'
    isRunning.value = false
    expandedCharId.value = null

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('save_production_factory_state', {
        title: outlineData.value.title || 'untitled',
        data: JSON.stringify({
          title: outlineData.value.title || 'untitled',
          characters: [],
          dialogueLog: [],
          scenes: scenes.value,
          parsedScenes: parsedScenes.value,
          currentSceneIndex: 0,
          currentEventIndex: 0,
          sceneEventProgress: Object.fromEntries(sceneEventProgress.value),
          eventTurnCount: 0,
          sceneRetryCount: 0,
          judgments: [],
          auditResults: []
        })
      })
    } catch (e) { /* ignore */ }

    dialogueLog.value.push({
      id: crypto.randomUUID(), type: 'system', role: 'system', speaker: '系统',
      content: '🔄 重新开始演绎(保留场景解析结果)', timestamp: getTimestamp()
    })

    await startProduction(true)
  }

  // ===== 完全重置(连解析结果一起清除) =====
  async function hardResetProduction() {
    if (!confirm('确认完全重置?这将清除包括场景解析结果在内的所有数据。')) return
    parsedScenes.value = []
    parsedCharacters.value = []
    await confirmResetProduction()
  }

  // ===== 启动演绎 =====
  async function startProduction(forceFresh: boolean | PointerEvent = false) {
    const fresh = typeof forceFresh === 'boolean' ? forceFresh : false
    await loadOutlineFromScriptFactory(true, true)

    if (!hasOutline.value) return

    let stateLoaded = false
    if (!fresh && outlineData.value.title) {
      stateLoaded = await loadProductionState(outlineData.value.title)
      writeDebugLog('RESUME', `loadProductionState(${outlineData.value.title})=${stateLoaded} characters=${characters.value.length} scenes=${scenes.value.length}`)
    }
    console.log('[startProduction] forceFresh:', fresh, 'scenes:', scenes.value.length)

    isRunning.value = true
    enableSaving()

    const isResuming = !fresh && (scenes.value.length > 0 || characters.value.length > 0)

    if (!isResuming) {
      characters.value = []
      dialogueLog.value = []
      currentSceneIndex.value = 0
      currentEventIndex.value = 0
      sceneEventProgress.value.clear()
      eventTurnCount.value = 0

      if (parsedScenes.value.length > 0) {
        scenes.value = JSON.parse(JSON.stringify(parsedScenes.value))
        writeDebugLog('PERSIST', '从地基恢复场景:' + scenes.value.length + '个')
      } else {
        scenes.value = []
      }
    }

    try {
      if (!isResuming) {
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `🎬 开始演绎《${outlineData.value.title || '未命名剧本'}》`,
          timestamp: getTimestamp()
        })

        if (scenes.value.length === 0) {
          scenes.value = await directorParseScenes()

          if (scenes.value.length === 0) {
            throw new Error('场景解析失败')
          }

          dialogueLog.value.push({
            id: crypto.randomUUID(),
            type: 'system',
            role: 'system',
            speaker: '系统',
            content: `✅ 解析完成:共${scenes.value.length}个场景`,
            timestamp: getTimestamp()
          })

          parsedScenes.value = JSON.parse(JSON.stringify(scenes.value))
          writeDebugLog('PERSIST', '解析完成,保存地基:' + scenes.value.length + '个场景')
        }
      } else {
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `📍 继续演绎:从场景 ${currentSceneIndex.value + 1}/${scenes.value.length},事件 ${currentEventIndex.value + 1} 恢复`,
          timestamp: getTimestamp()
        })
      }

      parsedScenes.value = JSON.parse(JSON.stringify(scenes.value))
      writeDebugLog('PERSIST', '场景地基已保存:' + scenes.value.length + '个场景')
      runningPhase.value = 'acting'

      const startSceneIdx = currentSceneIndex.value
      for (let sIdx = startSceneIdx; sIdx < scenes.value.length; sIdx++) {
        currentSceneIndex.value = sIdx
        const scene = scenes.value[sIdx]
        currentEventIndex.value = getSceneEventIndex(sIdx)

        dialogueLog.value.push({
          id: crypto.randomUUID(),
          type: 'system',
          role: 'system',
          speaker: '系统',
          content: `\n═══ 场景 ${sIdx + 1}/${scenes.value.length} 《${scene.title}》═══\n${scene.description}`,
          timestamp: getTimestamp()
        })

        const normalizeName = (n: string) => (n || '').split('·')[0].trim()
        const existingCharNames = characters.value.map(c => normalizeName(c.name))
        const neededChars = scene.requiredChars.filter(name => !existingCharNames.includes(normalizeName(name)))
        writeDebugLog('CHAR', `场景${sIdx + 1} 已有角色=${JSON.stringify(characters.value.map(c => c.name))} 需要=${JSON.stringify(scene.requiredChars)} 归一化后缺=${JSON.stringify(neededChars)}`)

        if (neededChars.length > 0) {
          let newChars = await directorCreateInitialCharacters(scene)

          if (newChars.length === 0) {
            writeDebugLog('CHAR', `角色创建返回空数组,使用强化prompt重试...`)
            dialogueLog.value.push({
              id: crypto.randomUUID(), type: 'system', role: 'system', speaker: '系统',
              content: '⚠️ 角色创建格式异常,正在重试...',
              timestamp: getTimestamp()
            })
            newChars = scene.requiredChars.map((name, i) => ({
              id: crypto.randomUUID(),
              name,
              role: (i === 0 ? '主角' : i === 1 ? '配角' : '龙套') as '主角' | '配角' | '龙套',
              actor: (i === 0 ? 'actor_a' : i === 1 ? 'actor_b' : 'extra') as 'actor_a' | 'actor_b' | 'extra',
              profile: `${name},角色待总导演补充详细设定。`,
              avatar: name.charAt(0),
              status: 'idle' as const
            }))
            writeDebugLog('CHAR', `fallback创建${newChars.length}个基础角色: ${newChars.map(c => c.name + '(' + c.actor + ')').join(', ')}`)
          }

          for (const char of newChars) {
            if (!existingCharNames.includes(char.name)) {
              characters.value.push(char)
              dialogueLog.value.push({
                id: crypto.randomUUID(),
                type: 'character',
                role: 'character',
                speaker: char.name,
                content: `【${char.role}】${char.profile.slice(0, 100)}...`,
                summary: `【${char.role}】${char.name} 登场`,
                profile: char.profile,
                expanded: false,
                timestamp: getTimestamp()
              })
            }
          }
          scrollToBottom()
        }

        await directorNarrate(scene, '', 'scene_open')

        while (currentEventIndex.value < scene.events.length) {
          const event = scene.events[currentEventIndex.value]

          dialogueLog.value.push({
            id: crypto.randomUUID(),
            type: 'system',
            role: 'system',
            speaker: '系统',
            content: `📍 事件 ${currentEventIndex.value + 1}/${scene.events.length}:${event}`,
            timestamp: getTimestamp()
          })
          scrollToBottom()

          parsedCharacters.value = JSON.parse(JSON.stringify(characters.value))

          let eventCompleted = false
          while (!eventCompleted) {
            try {
              const orchestration = await callDirectorOrchestrate(scene, event, eventTurnCount.value)
              writeDebugLog('LOOP', `orchestrate: order=[${orchestration.actorOrder}] narrate=${orchestration.narrate} done=${orchestration.isEventDone} instr=${orchestration.instruction.slice(0, 30)}`)

              const prelimDecision: DirectorDecision = orchestration.isEventDone
                ? { action: 'next_event', actorOrder: orchestration.actorOrder as ('actor_a' | 'actor_b')[] }
                : { action: 'continue', actorOrder: orchestration.actorOrder as ('actor_a' | 'actor_b')[], narrate: orchestration.narrate }
              const recentDialogue = dialogueLog.value.slice(-10).map(d => `${d.speaker}:${d.content}`).join('\n')
              const review = await callAuditorReviewDecision(scene, prelimDecision, recentDialogue)
              writeDebugLog('LOOP', `auditor: verdict=${review.verdict} reason=${review.reason}`)

              auditResults.value.push({
                id: crypto.randomUUID(), timestamp: getTimestamp(),
                sceneTitle: scene.title || `场景${currentSceneIndex.value + 1}`,
                score: review.verdict === 'agree' ? 100 : 0, threshold: 70,
                dimensions: [], passed: review.verdict === 'agree',
                reason: review.reason || '', missing: '', fabricated: ''
              })
              if (auditResults.value.length > 50) auditResults.value = auditResults.value.slice(-50)

              let decision = prelimDecision
              if (review.verdict === 'disagree' && review.override) {
                decision = review.override
                dialogueLog.value.push({
                  id: crypto.randomUUID(), type: 'system', role: 'auditor', speaker: '监制',
                  content: `⚖️ 监制否决导演裁定:${review.reason}`, timestamp: getTimestamp()
                })
              }

              judgments.value.push({
                id: crypto.randomUUID(), timestamp: getTimestamp(),
                sceneTitle: scene.title, eventIndex: getSceneEventIndex(currentSceneIndex.value),
                action: decision.action, actorOrder: decision.actorOrder,
                redoTarget: decision.redoTarget, redoReason: decision.redoReason
              })
              if (judgments.value.length > 20) judgments.value = judgments.value.slice(-20)

              if (decision.action === 'next_scene') {
                writeDebugLog('LOOP', `>>> next_scene, break`)
                eventCompleted = true
                currentEventIndex.value = scene.events.length
                break
              }
              if (decision.action === 'add_char') {
                try {
                  const newChar = await directorAddCharacter(scene, characters.value, '剧情发展需要新角色登场')
                  if (newChar) characters.value.push(newChar)
                } catch (e) { console.error('[startProduction] directorAddCharacter error:', e) }
                continue
              }
              if (decision.action === 'redo_scene') {
                dialogueLog.value = dialogueLog.value.filter(d => d.sceneTitle !== scene.title || d.role === 'system')
                resetSceneEventIndex(currentSceneIndex.value)
                eventTurnCount.value = 0
                dialogueLog.value.push({
                  id: crypto.randomUUID(), type: 'system', role: 'system', speaker: '系统',
                  content: `🔄 总导演要求重演场景《${scene.title}》`, timestamp: getTimestamp()
                })
                continue
              }
              if (decision.action === 'redo_actor') {
                const redoTarget = decision.redoTarget || 'actor_a'
                const redoChar = (redoTarget === 'actor_a'
                  ? characters.value.filter(c => c.actor === 'actor_a')
                  : characters.value.filter(c => c.actor === 'actor_b'))[0]
                if (redoChar) {
                  dialogueLog.value.push({
                    id: crypto.randomUUID(), type: 'system', role: 'director', speaker: '总导演',
                    content: `🔄 ${redoChar.name},再来一次!${decision.redoReason || ''}`, timestamp: getTimestamp()
                  })
                  scrollToBottom()
                  await callActor(redoTarget as 'actor_a' | 'actor_b', redoChar, scene, event, `🔄 导演要求重来\n原因:${decision.redoReason || '未说明'}\n请改善演绎，不要重复之前的内容。`).catch(e => console.error('[startProduction] redoActor error:', e))
                }
                eventTurnCount.value++
                continue
              }

              if (orchestration.narrate || decision.narrate) {
                try {
                  await directorNarrate(scene, event, eventTurnCount.value === 0 ? 'event_start' : 'event_transition')
                } catch (e) { console.error('[startProduction] directorNarrate error:', e) }
              }

              const eventChars = scene.requiredChars
                .map(name => characters.value.find(c => normalizeName(c.name) === normalizeName(name)))
                .filter(Boolean) as Character[]
              const actorACharsForEvent = eventChars.filter(c => c.actor === 'actor_a')
              const actorBCharsForEvent = eventChars.filter(c => c.actor === 'actor_b')
              const modelOrder = decision.actorOrder || orchestration.actorOrder || []
              const order: ('actor_a' | 'actor_b')[] = []
              for (const a of modelOrder) {
                if (a === 'actor_a' && actorACharsForEvent.length > 0 && !order.includes('actor_a')) order.push('actor_a')
                if (a === 'actor_b' && actorBCharsForEvent.length > 0 && !order.includes('actor_b')) order.push('actor_b')
              }
              if (actorACharsForEvent.length > 0 && !order.includes('actor_a')) order.push('actor_a')
              if (actorBCharsForEvent.length > 0 && !order.includes('actor_b')) order.push('actor_b')
              if (order.length === 0) {
                if (characters.value.filter(c => c.actor === 'actor_a').length > 0) order.push('actor_a')
                if (characters.value.filter(c => c.actor === 'actor_b').length > 0) order.push('actor_b')
              }
              writeDebugLog('LOOP', `acting: order=[${order}] A_chars=${actorACharsForEvent.map(c => c.name)} B_chars=${actorBCharsForEvent.map(c => c.name)} turn=${eventTurnCount.value}`)

              const actorPromises: Promise<void>[] = []
              for (const actorType of order) {
                const chars = actorType === 'actor_a' ? actorACharsForEvent : actorBCharsForEvent
                if (chars.length > 0) {
                  const context = dialogueLog.value.slice(-5).map(d => `${d.speaker}:${d.content.slice(0, 100)}`).join('\n')
                  actorPromises.push(
                    callActor(actorType as 'actor_a' | 'actor_b', chars[0], scene, event, context)
                      .catch(e => console.error(`[startProduction] callActor ${actorType} error:`, e))
                  )
                }
              }
              if (actorPromises.length > 0) {
                await Promise.all(actorPromises)
              }

              eventTurnCount.value++

              try {
                const supervisor = await supervisorCheck(scene)
                dialogueLog.value.push({
                  id: crypto.randomUUID(), type: 'system', role: 'auditor', speaker: '监制',
                  content: `📊 质量评估:${supervisor.quality}分 | ${supervisor.decision === 'continue' ? '✅ 质量合格' : '⚠️ 质量不达标'}`,
                  timestamp: getTimestamp()
                })
                scrollToBottom()
                if (supervisor.quality < 50) {
                  dialogueLog.value.push({
                    id: crypto.randomUUID(), type: 'system', role: 'auditor', speaker: '监制',
                    content: `⚠️ 质量严重不达标(${supervisor.quality}分),自动重演`, timestamp: getTimestamp()
                  })
                  dialogueLog.value = dialogueLog.value.filter(d => d.sceneTitle !== scene.title || d.role === 'system')
                  resetSceneEventIndex(currentSceneIndex.value)
                  eventTurnCount.value = 0
                  continue
                } else if (supervisor.quality < 80 && supervisor.target) {
                  const targetChar = (supervisor.target === 'actor_a' ? actorACharsForEvent : actorBCharsForEvent)[0]
                  if (targetChar) {
                    const redoContext = `🔄 监制要求重来\n原因:${supervisor.reason || '质量不达标'}\n之前分数:${supervisor.quality}分\n请改善以下问题后重新演绎，不要重复之前的内容。\n\n${dialogueLog.value.slice(-5).map(d => `${d.speaker}:${d.content.slice(0, 100)}`).join('\n')}`
                    dialogueLog.value.push({
                      id: crypto.randomUUID(), type: 'system', role: 'auditor', speaker: '监制',
                      content: `🔄 监制要求:${targetChar.name}重来(原因:${supervisor.reason})`, timestamp: getTimestamp()
                    })
                    scrollToBottom()
                    await callActor(supervisor.target as 'actor_a' | 'actor_b', targetChar, scene, event, redoContext).catch(() => { })
                  }
                }
              } catch (e) { console.error('[startProduction] supervisorCheck error:', e) }

              if (orchestration.isEventDone || eventTurnCount.value >= 5) {
                if (eventTurnCount.value >= 5 && !orchestration.isEventDone) {
                  writeDebugLog('LOOP', `Fallback: 5轮兜底强制推进 event ${currentEventIndex.value + 1}`)
                }
                writeDebugLog('LOOP', `事件完成, 推进到下一事件`)
                advanceSceneEventIndex(currentSceneIndex.value)
                eventTurnCount.value = 0
                eventCompleted = true
                saveProductionState()
              }

            } catch (e) {
              console.error('[startProduction] event loop error:', e)
              dialogueLog.value.push({
                id: crypto.randomUUID(), type: 'system', role: 'system', speaker: '系统',
                content: `⚠️ 调度失败,自动推进`, timestamp: getTimestamp()
              })
              advanceSceneEventIndex(currentSceneIndex.value)
              eventTurnCount.value = 0
              eventCompleted = true
            }
          }
        }

        saveProductionState()
      }

      dialogueLog.value.push({
        id: crypto.randomUUID(),
        type: 'system',
        role: 'system',
        speaker: '系统',
        content: `🎉 演绎完成!共${scenes.value.length}个场景`,
        timestamp: getTimestamp()
      })

    } catch (e: any) {
      dialogueLog.value.push({
        id: crypto.randomUUID(),
        type: 'system',
        role: 'system',
        speaker: '系统',
        content: `❌ 演绎出错:${e.message}`,
        timestamp: getTimestamp()
      })
      saveProductionState()
    } finally {
      isRunning.value = false
      characters.value = characters.value.map(c => ({ ...c, status: 'idle' }))
      runningPhase.value = 'idle'
      saveProductionState()
    }
  }

  // ===== 自动保存 =====
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  watch([characters, dialogueLog], () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => saveProductionState(), 2000)
  }, { deep: true })

  // ===== 生命周期 =====
  let pollInterval: ReturnType<typeof setInterval> | null = null
  let lastOutlineTitle = ''

  onMounted(async () => {
    await loadOutlineFromScriptFactory(true)
    lastOutlineTitle = outlineData.value.title || ''

    pollInterval = setInterval(async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const content = await invoke<string>('read_shared_file', { filename: 'outline_for_production.json' })
        const data = JSON.parse(content)
        if (data.title && data.title !== lastOutlineTitle) {
          console.log('[DirectorControl] 检测到新剧本:', data.title)
          lastOutlineTitle = data.title
          await loadOutlineFromScriptFactory(true)
        }
      } catch (e) {
        // 静默失败
      }
    }, 5000)
  })

  onActivated(async () => {
    await loadOutlineFromScriptFactory(true)
    lastOutlineTitle = outlineData.value.title || ''
  })

  onUnmounted(() => {
    if (pollInterval) {
      clearInterval(pollInterval)
      pollInterval = null
    }
  })

  async function confirmResetProduction() {
    if (!confirm('确认重置演绎工厂?这将清除所有当前演绎状态。')) return
    characters.value = []
    dialogueLog.value = []
    scenes.value = []
    currentSceneIndex.value = 0
    currentEventIndex.value = 0
    sceneEventProgress.value.clear()
    eventTurnCount.value = 0
    sceneRetryCount.value = 0
    isRunning.value = false
    hasResumableState.value = false
    runningPhase.value = 'idle'
    productionProjectTitle.value = ''
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('delete_production_factory_state')
    } catch (e) {
      console.error('删除演绎状态失败:', e)
    }
    dialogueLog.value.push({
      id: crypto.randomUUID(),
      type: 'system',
      role: 'system',
      speaker: '系统',
      content: '🗑️ 演绎工厂已重置',
      timestamp: getTimestamp()
    })
  }

  async function restartProduction() {
    if (!confirm('确认重新演绎?这将清除当前进度并从头开始。')) return
    characters.value = []
    dialogueLog.value = []
    currentSceneIndex.value = 0
    currentEventIndex.value = 0
    sceneEventProgress.value.clear()
    eventTurnCount.value = 0
    sceneRetryCount.value = 0
    judgments.value = []
    auditResults.value = []
    hasResumableState.value = false
    runningPhase.value = 'idle'
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('save_production_factory_state', {
        state: JSON.stringify({
          title: outlineData.value.title,
          characters: [],
          dialogueLog: [],
          scenes: [],
          parsedScenes: parsedScenes.value,
          currentSceneIndex: 0,
          currentEventIndex: 0,
          sceneEventProgress: {},
          sceneRetryCount: 0,
          eventTurnCount: 0,
          runningPhase: 'idle',
          judgments: [],
          auditResults: [],
          savedAt: new Date().toISOString(),
        })
      })
    } catch (e) { /* ignore */ }
    await startProduction()
  }

  return {
    // refs
    containerRef,
    dialogueAreaRef,
    chaptersRef,
    messagesRef,
    characters,
    expandedCharId,
    dialogueLog,
    showTimelineView,
    isRunning,
    productionState,
    logs,
    showLogs,
    auditResults,
    outlineData,
    outlineRawContent,
    scenes,
    currentSceneIndex,
    currentEventIndex,
    sceneEventProgress,
    runningPhase,
    eventTurnCount,
    sceneRetryCount,
    hasResumableState,
    dialogueExpandedId,
    scriptExpanded,
    parsedScenes,
    parsedCharacters,
    judgments,
    // computeds
    hasOutline,
    activeCharacters,
    chatMessageGroups,
    lastSceneAuditResult,
    totalScenes,
    currentScene,
    streamingStatus,
    // functions
    toggleScriptExpand,
    toggleCharExpand,
    toggleDialogueExpand,
    dialogueIcon,
    isMsgStreaming,
    auditScoreClass,
    auditDimScoreClass,
    startProduction,
    reActProduction,
    confirmResetProduction,
    hardResetProduction,
    restartProduction,
    loadOutlineFromScriptFactory,
    saveProductionState,
    loadProductionState,
    resetProductionState,
    getTimestamp,
    scrollToBottom,
    // expose log helpers if needed by UI
    addLog
  }
}
