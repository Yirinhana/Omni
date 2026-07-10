// src/composables/useAgentChat.ts
// 主理人对话大脑：对话历史 + JSON action tool-loop。
// 管线（useAutoNovel）是引擎，这里只做翻译和转向；两者同为模块级单例，直接共享状态。
import { ref, readonly, watch } from 'vue'
import { useAgentStream } from './useAgentStream'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { useAutoNovel, classifyErrorKind, type LongVolume } from './useAutoNovel'
import { buildConciergeSystemPrompt } from '@/prompts/agents/concierge'
import { parseAgentTurn, type AgentAction, type AgentQuickOption } from '@/utils/agentActions'
import { seedMissingFields, finalizeSeed, type SeedDraft } from '@/utils/agentSeed'
import { buildStatusDigest, buildVolumeReport, buildCanonDigest } from '@/utils/agentDigest'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import { filterThinkingContent } from '@/utils/productionParsers'

export const AGENT_CHAT_FILE = 'agent_chat_state.json'
const MAX_TURNS_IN_PROMPT = 24

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'note'
  text: string
  options?: AgentQuickOption[]
  seedDraft?: SeedDraft
  at: string
}

const messages = ref<ChatMessage[]>([])
const busy = ref(false)
const pendingSeed = ref<SeedDraft | null>(null)
let loaded = false
let watcherStarted = false
const chatStream = useAgentStream()

function mkId(): string {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function push(msg: Omit<ChatMessage, 'id' | 'at'>): void {
  messages.value = [...messages.value, { ...msg, id: mkId(), at: new Date().toISOString() }]
  void persistChat()
}

async function persistChat() {
  try {
    await writeSharedFile(AGENT_CHAT_FILE, JSON.stringify({ messages: messages.value.slice(-200) }, null, 2))
  } catch (e) {
    console.error('[useAgentChat] persist failed', e)
  }
}

function auto() {
  return useAutoNovel()
}

function currentDigest(): string {
  const s = auto().state.value
  const vol = s.volumes[s.currentVolumeIndex]
  return buildStatusDigest({
    phase: s.phase,
    mode: s.mode,
    currentChapter: s.currentChapter,
    totalChapters: s.totalChapters,
    chaptersWritten: s.chapters.length,
    currentVolumeIndex: s.currentVolumeIndex,
    volumeCount: s.volumes.length,
    volumeTitle: vol?.title,
    costEstimate: s.costEstimate,
    volumeReview: s.volumeReview,
    activeViewpoints: (s.viewpoints || []).filter(v => v.active).map(v => ({ id: v.id, text: v.text, scope: v.scope })),
    lastError: s.lastError,
    seedSentence: s.seed?.seedSentence
  })
}

async function runAgentTurn(depth = 0, observation?: string): Promise<void> {
  const history = messages.value.slice(-MAX_TURNS_IN_PROMPT).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.role === 'note' ? `【系统观察】${m.text}` : m.text
  }))
  if (observation) history.push({ role: 'user', content: `【系统观察】${observation}` })

  chatStream.reset()
  const result = await chatStream.invokeStream('concierge', {
    system: buildConciergeSystemPrompt(currentDigest()),
    messages: history,
    temperature: 0.4,
    maxTokens: 4096
  }, 300_000, 'agent-chat')

  if (!result.success) {
    const kind = classifyErrorKind(result.error || '')
    push({
      role: 'note',
      text: `砚秋掉线了：${result.error || '未知错误'}${kind === 'insufficient-balance' ? '（API 余额不足）' : ''}`,
      options: [{ label: '重试', send: '__retry__' }]
    })
    return
  }

  const turn = parseAgentTurn(result.content)
  if (turn.problems.length) console.warn('[useAgentChat] turn problems:', turn.problems)

  if (!turn.action) {
    push({ role: 'assistant', text: turn.reply, options: turn.options })
    return
  }

  const outcome = await executeAction(turn.action)
  // note 必须先于带 options 的 assistant 消息 push：AgentStudio 只在"最后一条"消息上渲染
  // quick options 按钮，note 垫底会把按钮（比如 cancel 的〔确认停止〕）盖没，点不到。
  if (outcome.observation) push({ role: 'note', text: outcome.observation })
  push({ role: 'assistant', text: turn.reply, options: outcome.options || turn.options, seedDraft: outcome.seedDraft })
  if (outcome.followUp && outcome.observation && depth === 0) {
    await runAgentTurn(1, outcome.observation)
  }
}

interface ActionOutcome {
  observation?: string
  followUp?: boolean
  seedDraft?: SeedDraft
  options?: AgentQuickOption[]
}

async function executeAction(action: AgentAction): Promise<ActionOutcome> {
  const a = action.args as Record<string, any>
  const ctl = auto()
  switch (action.name) {
    case 'set_seed': {
      const draft = (a.seed || {}) as SeedDraft
      const missing = seedMissingFields(draft)
      if (missing.length) return { observation: `种子还缺：${missing.join('、')}。继续向用户确认这些项`, followUp: true }
      pendingSeed.value = draft
      return { seedDraft: draft }
    }
    case 'inject_viewpoint':
      await ctl.addViewpoint(String(a.text), a.scope)
      return { observation: `观点已注入（${a.scope}）：${String(a.text).slice(0, 50)}` }
    case 'remove_viewpoint':
      await ctl.removeViewpoint(String(a.id))
      return { observation: '观点已撤销' }
    case 'pause_pipeline':
      ctl.pause()
      return { observation: '已请求暂停：当前章写完后停下' }
    case 'resume_pipeline':
      await ctl.resume()
      return { observation: '已继续' }
    case 'cancel_pipeline':
      return {
        observation: '等待用户二次确认停止',
        options: [
          { label: '确认停止', send: '__confirm_cancel__' },
          { label: '算了，继续写', send: '算了，继续写吧' }
        ]
      }
    case 'approve_canon':
      await ctl.approveCanon()
      return { observation: '故事圣经已放行，管线继续' }
    case 'approve_volume':
      await ctl.approveVolume()
      return { observation: '已放行，开始写下一卷' }
    case 'set_volume_review':
      await ctl.setVolumeReview(Boolean(a.enabled))
      return { observation: `卷间停靠检阅已${a.enabled ? '开启' : '关闭'}` }
    case 'update_canon':
      return { observation: await rewriteCanon(String(a.instruction)), followUp: true }
    case 'update_volume_outline':
      return { observation: await rewriteVolume(Number(a.volumeNumber), String(a.instruction)), followUp: true }
    default:
      return { observation: `未实现的 action：${action.name}` }
  }
}

/** 圣经停靠态下按指令 LLM 改写 canon，写回后仍需用户放行。 */
async function rewriteCanon(instruction: string): Promise<string> {
  const ctl = auto()
  if (ctl.state.value.phase !== 'awaiting-canon-review') {
    return '当前不在圣经停靠态。对后续剧情的要求应改用 inject_viewpoint'
  }
  const canon = ctl.state.value.canon
  if (!canon) return '当前没有故事圣经可改'
  chatStream.reset()
  const r = await chatStream.invokeStream('concierge', {
    system: '你是设定编辑。给你一份故事圣经 JSON 和一条修改指令，输出修改后的完整 JSON：结构与字段名保持不变，只改指令涉及的内容。不要输出任何解释文字。',
    messages: [{ role: 'user', content: `【故事圣经 JSON】\n${JSON.stringify(canon, null, 2)}\n\n【修改指令】${instruction}` }],
    temperature: 0.2,
    maxTokens: 16384
  }, 300_000, 'agent-canon-edit')
  if (!r.success) return `圣经改写调用失败：${r.error || '未知错误'}`
  const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
  if (!parsed || !Array.isArray(parsed.cards)) return '圣经改写输出无法解析，未应用。可以再试或直接放行'
  await ctl.saveCanonEdits(parsed)
  return `圣经修改已应用（${instruction.slice(0, 60)}）。向用户复述改动，并提醒确认后放行`
}

/** 按指令 LLM 改写某卷卷纲（仅未开写的卷），写回并清章纲待重展开。 */
async function rewriteVolume(volumeNumber: number, instruction: string): Promise<string> {
  const ctl = auto()
  const s = ctl.state.value
  const idx = volumeNumber - 1
  const vol = s.volumes[idx]
  if (!vol) return `没有第 ${volumeNumber} 卷（全书共 ${s.volumes.length} 卷）`
  if (idx <= s.currentVolumeIndex && s.chapters.length > 0) {
    return `第 ${volumeNumber} 卷已在写或已写完，只能改还没开写的卷；当前卷的要求用 inject_viewpoint`
  }
  if (ctl.isRunning.value) return '管线正在写作中，等暂停或卷间停靠时再改卷纲'
  const { chapters: _drop, ...outlineOnly } = vol as LongVolume
  chatStream.reset()
  const r = await chatStream.invokeStream('concierge', {
    system: '你是卷纲编辑。给你一卷的卷纲 JSON 和一条修改指令，输出修改后的完整 JSON：字段名保持不变（number/title/chapters_target/opening/midpoint/climax/hook_to_next/key_characters/key_conflicts），只改指令涉及的内容。不要输出任何解释文字。',
    messages: [{ role: 'user', content: `【卷纲 JSON】\n${JSON.stringify(outlineOnly, null, 2)}\n\n【修改指令】${instruction}` }],
    temperature: 0.3,
    maxTokens: 8192
  }, 300_000, 'agent-volume-edit')
  if (!r.success) return `卷纲改写调用失败：${r.error || '未知错误'}`
  const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
  if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) return '卷纲改写输出无法解析，未应用'
  const ok = await ctl.updateVolume(volumeNumber, {
    title: parsed.title,
    opening: String(parsed.opening ?? vol.opening),
    midpoint: String(parsed.midpoint ?? vol.midpoint),
    climax: String(parsed.climax ?? vol.climax),
    hook_to_next: String(parsed.hook_to_next ?? vol.hook_to_next),
    key_characters: Array.isArray(parsed.key_characters) ? parsed.key_characters.map(String) : [...vol.key_characters],
    key_conflicts: Array.isArray(parsed.key_conflicts) ? parsed.key_conflicts.map(String) : [...vol.key_conflicts]
  }, true)
  return ok ? `第 ${volumeNumber} 卷卷纲已更新（章纲会按新卷纲重新展开）。向用户复述关键改动` : '卷纲更新被拒绝（该卷可能已在写作）'
}

/** 管线相位变化 → 主理人主动开口（确定性模板，零 LLM 成本）。 */
function startPhaseWatcher() {
  if (watcherStarted) return
  watcherStarted = true
  const ctl = auto()
  watch(() => ctl.state.value.phase, (p, prev) => {
    if (p === prev) return
    const s = ctl.state.value
    if (p === 'awaiting-canon-review') {
      const c = s.canon
      push({
        role: 'assistant',
        text: c
          ? `故事圣经定稿了，停靠等你过目：\n${buildCanonDigest({ protagonist: c.protagonist, cards: c.cards.map(x => ({ name: x.name })), endingDirection: c.endingDirection, mysteries: c.mysteries?.map(m => ({ question: m.question })) })}\n要改哪里直接说；没问题就放行。`
          : '故事圣经定稿了，停靠等你过目。没问题就放行。',
        options: [{ label: '通过，继续', send: '__approve_canon__' }]
      })
    } else if (p === 'awaiting-volume-review') {
      const vol = s.volumes[s.currentVolumeIndex]
      const next = s.volumes[s.currentVolumeIndex + 1]
      push({
        role: 'assistant',
        text: buildVolumeReport({
          volumeNumber: s.currentVolumeIndex + 1,
          volumeTitle: vol?.title || '',
          chaptersWritten: s.chapters.length,
          totalChapters: s.totalChapters,
          lastSummaries: s.chapters.slice(-3).map(c => c.summary).filter(Boolean),
          nextVolume: next
            ? { number: s.currentVolumeIndex + 2, title: next.title, opening: next.opening, climax: next.climax, hook_to_next: next.hook_to_next }
            : undefined
        }),
        options: [
          { label: '继续下一卷', send: '__approve_volume__' },
          { label: '调整下卷大纲', send: '下一卷的卷纲我想调整一下' },
          { label: '这卷有问题', send: '这一卷有问题，我们展开说说' }
        ]
      })
    } else if (p === 'completed') {
      push({ role: 'assistant', text: `全书完成，共 ${s.chapters.length} 章，已归档进藏本书库。可以去藏本阅读，或让精修工厂过一遍去 AI 味。` })
    } else if (p === 'insufficient-balance') {
      push({
        role: 'assistant',
        text: 'API 余额不足，管线已安全暂停（进度已保存，一个字都不会丢）。充值后点下面按钮或说"继续"。',
        options: [{ label: '充好了，继续', send: '继续写' }]
      })
    } else if (p === 'error') {
      push({
        role: 'assistant',
        text: `管线出错停止：${s.lastError || '未知错误'}。可以直接重试续跑；反复出错的话告诉我细节。`,
        options: [{ label: '重试续跑', send: '继续写' }]
      })
    }
  })
}

async function loadChatState() {
  startPhaseWatcher()
  if (loaded) return
  loaded = true
  try {
    const raw = await readSharedFile(AGENT_CHAT_FILE)
    if (raw && raw.trim() && raw.trim() !== '{}') {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed.messages)) messages.value = parsed.messages
    }
  } catch { /* 首次没有文件是正常状态 */ }
  if (messages.value.length === 0) {
    push({
      role: 'assistant',
      text: '小女子砚秋，执掌这间书斋。公子若有新书之念，一句话扔来便是；书在写着的时候，进境随时垂询，后文剧情有何高见也尽管吩咐，小女子自会安排。',
      options: [
        { label: '开新书', send: '我想开一本新书' },
        { label: '看看进度', send: '现在写到哪了？' }
      ]
    })
  }
}

async function sendUserMessage(text: string) {
  const t = (text || '').trim()
  if (!t || busy.value) return
  push({ role: 'user', text: t })
  busy.value = true
  try {
    await runAgentTurn()
  } finally {
    busy.value = false
  }
}

async function clickOption(opt: AgentQuickOption) {
  if (busy.value) return
  const ctl = auto()
  if (opt.send === '__retry__') {
    busy.value = true
    try { await runAgentTurn() } finally { busy.value = false }
    return
  }
  if (opt.send === '__confirm_cancel__') {
    await ctl.cancel()
    push({ role: 'note', text: '已停止：管线在当前章收尾后停下（停靠态则立即停止）。章节与进度都在，想续写或开新书随时说' })
    return
  }
  if (opt.send === '__approve_canon__') {
    if (ctl.state.value.phase !== 'awaiting-canon-review') {
      push({ role: 'note', text: '当前不在停靠态，这个按钮可能已过期' })
      return
    }
    await ctl.approveCanon()
    push({ role: 'note', text: '故事圣经已放行，管线继续' })
    return
  }
  if (opt.send === '__approve_volume__') {
    if (ctl.state.value.phase !== 'awaiting-volume-review') {
      push({ role: 'note', text: '当前不在停靠态，这个按钮可能已过期' })
      return
    }
    await ctl.approveVolume()
    push({ role: 'note', text: '已放行，开始写下一卷' })
    return
  }
  await sendUserMessage(opt.send)
}

async function confirmSeed() {
  if (!pendingSeed.value) return
  if (!auto().canStart.value) {
    push({ role: 'note', text: '当前还有书在写作或暂停中，不能直接开新书：先说"停止"结束当前书，或等它完本' })
    return
  }
  let seed
  try {
    seed = finalizeSeed(pendingSeed.value)
  } catch (e: any) {
    push({ role: 'note', text: `种子校验失败：${e?.message || e}` })
    return
  }
  pendingSeed.value = null
  push({ role: 'note', text: `发车：《${seed.title || '未定名'}》 ${seed.genre} · ${seed.targetChapters} 章 · ${seed.targetWordsPerChapter} 字/章 · 风格档 ${seed.marketStyle}` })
  await auto().start(seed, { reviewCanon: true, volumeReview: true })
}

export function useAgentChat() {
  return {
    messages: readonly(messages),
    busy: readonly(busy),
    pendingSeed: readonly(pendingSeed),
    loadChatState,
    sendUserMessage,
    clickOption,
    confirmSeed
  }
}
