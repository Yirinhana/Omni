// 自动模式（B 方案核心）：一句话 → 后台跑完整管线 → 完整小说。
//
// 与"精控"模式（走 剧本→演绎→出版→精修 四工厂）不同，自动模式跳过演绎
// 工厂，走两级管线：Architect(大纲) → Chronicler(逐章)。演绎工厂保留给
// 需要角色互演/剧情推演的高级场景。
//
// 状态存 `auto_novel_state.json`，任意时刻关闭应用/切页都能续跑。

import { ref, computed, readonly } from 'vue'
import { useAgentStream } from './useAgentStream'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { buildArchitectSystemPrompt, buildArchitectUserPrompt } from '@/prompts/agents/seed'
import { buildChroniclerSystemMsg } from '@/prompts/agents/chronicler'
import { buildWorldbuilderSystemPrompt, buildWorldbuilderUserPrompt } from '@/prompts/agents/worldbuilder'
import { filterThinkingContent } from '@/utils/productionParsers'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import {
  formatStudioBibleForPrompt,
  normalizeStudioBible,
  formatStudioProjectProfile,
  normalizeStudioProjectProfile,
  createDefaultStudioBible,
  countStudioBibleEntries,
  type StudioBible,
  type StudioBibleEntry
} from '@/utils/novelStudioArchitecture'

export const AUTO_STATE_FILE = 'auto_novel_state.json'

export interface AutoNovelSeed {
  seedSentence: string
  title?: string
  genre: string
  tone: string
  themes: string[]
  targetChapters: number
  targetWordsPerChapter: number
}

export type AutoPhase =
  | 'idle'
  | 'building-world'      // ★ 新：无 bible 时先跑世界构建师
  | 'planning-outline'
  | 'writing-chapters'
  | 'completed'
  | 'error'
  | 'paused'

export interface AutoNovelChapter {
  index: number
  title: string
  content: string
  summary: string
  wordCount: number
  writtenAt: string
}

export interface AutoOutlineChapter {
  number: number
  title: string
  summary: string
  hook: string
  cool_point: string
}

export interface AutoOutlineAct {
  title: string
  summary: string
  chapters: AutoOutlineChapter[]
}

export interface AutoOutline {
  title: string
  genre?: string
  tone?: string
  themes?: string[]
  premise: string
  power_system?: string
  target_chapters?: number
  acts: AutoOutlineAct[]
}

export interface AutoNovelState {
  phase: AutoPhase
  progress: number
  currentChapter: number
  totalChapters: number
  startedAt: string
  completedAt?: string
  seed: AutoNovelSeed | null
  outline: AutoOutline | null
  chapters: AutoNovelChapter[]
  errors: string[]
  lastLogLines: string[]
  costEstimate: number
  lastError?: string
  // ★ ETA：记录最近 N 章的耗时用来算平均，避免早期抖动
  chapterDurationsMs: number[]
  // ★ Bible 自动生成开关（默认 true —— 一键模式的核心承诺）
  autoBuildBible: boolean
  // ★ 单章重试计数（chronicler 失败自动重试次数上限）
  retriesPerChapter: number
}

function createInitialState(): AutoNovelState {
  return {
    phase: 'idle',
    progress: 0,
    currentChapter: 0,
    totalChapters: 0,
    startedAt: '',
    seed: null,
    outline: null,
    chapters: [],
    errors: [],
    lastLogLines: [],
    costEstimate: 0,
    chapterDurationsMs: [],
    autoBuildBible: true,
    retriesPerChapter: 3
  }
}

// 单例：整个应用只有一个自动小说管线在跑
const state = ref<AutoNovelState>(createInitialState())
let running = false
let pauseRequested = false
let cancelRequested = false

// 单例 stream 客户端（收 SSE 事件），架构上等同 ChapterRenderer 里的用法
const streamClient = useAgentStream()

async function loadPersistedState() {
  try {
    const raw = await readSharedFile(AUTO_STATE_FILE)
    if (!raw || !raw.trim() || raw.trim() === '{}') return
    const parsed = JSON.parse(raw)
    // 上次跑到一半应用被关：phase 会停在 building-world / planning-outline / writing-chapters；
    // 我们把它降级为 paused，让 UI 可以显示"继续"按钮
    if (parsed.phase === 'building-world' || parsed.phase === 'planning-outline' || parsed.phase === 'writing-chapters') {
      parsed.phase = 'paused'
    }
    state.value = { ...createInitialState(), ...parsed }
  } catch {
    /* 首次使用没有文件是正常状态 */
  }
}

async function persistState() {
  try {
    await writeSharedFile(AUTO_STATE_FILE, JSON.stringify(state.value, null, 2))
  } catch (e) {
    console.error('[useAutoNovel] persist failed', e)
  }
}

/**
 * 把自动模式产出的章节镜像进 publishing_state.json，
 * 让阅读器 / 精修工厂 / 出版工厂 都能直接拿到这些章节。
 * 已有 publishing_state 时会覆盖，因为自动模式代表"新一部作品"。
 */
async function mirrorToPublishingState() {
  if (!state.value.outline) return
  const chapters = state.value.chapters.map(c => ({
    index: c.index,
    title: c.title,
    content: c.content,
    summary: c.summary || '',
    status: c.wordCount > 0 ? 'approved' : 'error',
    foreshadowing: [],
    plan: null,
    reviewHistory: []
  }))
  const publishingState = {
    chapters,
    foreshadowings: [],
    characterStates: {},
    plotArcs: [],
    chapterSummaries: chapters.map(c => c.summary).filter(Boolean),
    adversarialLog: [],
    outlineCoverage: 1,
    lastSavedAt: new Date().toISOString(),
    outlineDataSnapshot: {
      title: state.value.outline.title,
      premise: state.value.outline.premise,
      acts: state.value.outline.acts,
      rawContent: ''
    }
  }
  try {
    await writeSharedFile('publishing_state.json', JSON.stringify(publishingState, null, 2))
    // 同时刷 outline_for_production.json 让出版工厂能读取大纲
    await writeSharedFile('outline_for_production.json', JSON.stringify({
      title: state.value.outline.title,
      genre: state.value.outline.genre || '',
      tone: state.value.outline.tone || '',
      themes: state.value.outline.themes || [],
      premise: state.value.outline.premise,
      power_system: state.value.outline.power_system || '',
      target_chapters: state.value.totalChapters,
      acts: state.value.outline.acts,
      architectRawContent: '',
      appliedAt: new Date().toISOString()
    }, null, 2))
  } catch (e) {
    console.error('[useAutoNovel] mirror to publishing failed', e)
  }
}

function pushLog(line: string) {
  const stamped = `[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${line}`
  state.value.lastLogLines = [...state.value.lastLogLines.slice(-30), stamped]
}

async function loadStudioContext(): Promise<{ profileText: string; bibleText: string; hasBible: boolean }> {
  let profileText = ''
  let bibleText = ''
  let hasBible = false
  try {
    const raw = await readSharedFile('studio_project_profile.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      profileText = formatStudioProjectProfile(normalizeStudioProjectProfile(JSON.parse(raw)))
    }
  } catch { /* 无画像不影响 */ }
  try {
    const raw = await readSharedFile('studio_bible.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      const bible = normalizeStudioBible(JSON.parse(raw))
      const count = countStudioBibleEntries(bible)
      if (count > 0) {
        bibleText = formatStudioBibleForPrompt(bible)
        hasBible = true
      }
    }
  } catch { /* 无 bible 不影响 */ }
  return { profileText, bibleText, hasBible }
}

/**
 * 从种子扩展出结构化设定圣经，写入 studio_bible.json。
 * 一句话 → 世界规则 / 人物 / 派系 / 物品 / 连续性 / 时间线。
 * 失败会抛异常让上层进入 error 分支（bible 是后续 chronicler 的关键依赖）。
 */
async function buildBibleFromSeed(seed: AutoNovelSeed): Promise<string> {
  const systemPrompt = buildWorldbuilderSystemPrompt()
  const userPrompt = buildWorldbuilderUserPrompt({
    seedSentence: seed.seedSentence,
    genre: seed.genre,
    tone: seed.tone,
    themes: seed.themes.join('、') || '无',
    targetChapters: seed.targetChapters
  })
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
    temperature: 0.85,
    maxTokens: 16384
  }, 300_000, 'auto-worldbuilder')
  if (!result.success) {
    throw new Error(`世界构建师调用失败：${result.error || '未知错误'}`)
  }
  const cleaned = filterThinkingContent(result.content)
  const parsed = extractJsonFromText(cleaned)
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('世界构建师输出无法解析为 JSON')
  }
  const raw = parsed as any
  const bible: StudioBible = createDefaultStudioBible()
  const sections: Array<keyof StudioBible & string> = [
    'worldRules', 'characters', 'factions', 'objects', 'continuity', 'timeline'
  ]
  for (const section of sections) {
    if (!Array.isArray(raw[section])) continue
    for (const entry of raw[section]) {
      if (!entry || typeof entry !== 'object') continue
      const name = String(entry.name || '').trim()
      const content = String(entry.content || '').trim()
      if (!content) continue
      const bibleEntry: StudioBibleEntry = {
        id: crypto.randomUUID(),
        name: name || '未命名',
        content,
        updatedAt: new Date().toISOString()
      }
      ;(bible[section] as StudioBibleEntry[]).push(bibleEntry)
    }
  }
  bible.updatedAt = new Date().toISOString()
  await writeSharedFile('studio_bible.json', JSON.stringify(bible, null, 2))
  return formatStudioBibleForPrompt(bible)
}

function coerceOutline(raw: unknown, seed: AutoNovelSeed): AutoOutline {
  const obj = (raw ?? {}) as any
  const acts: AutoOutlineAct[] = Array.isArray(obj.acts)
    ? obj.acts.map((a: any, i: number) => ({
        title: String(a?.title || `第${i + 1}卷`),
        summary: String(a?.summary || ''),
        chapters: Array.isArray(a?.chapters)
          ? a.chapters.map((c: any, j: number) => ({
              number: Number(c?.number) || j + 1,
              title: String(c?.title || `第${j + 1}章`),
              summary: String(c?.summary || ''),
              hook: String(c?.hook || ''),
              cool_point: String(c?.cool_point || '')
            }))
          : []
      }))
    : []
  return {
    title: String(obj.title || seed.title || '未命名'),
    genre: String(obj.genre || seed.genre),
    tone: String(obj.tone || seed.tone),
    themes: Array.isArray(obj.themes) ? obj.themes.map(String) : seed.themes,
    premise: String(obj.premise || seed.seedSentence),
    power_system: obj.power_system ? String(obj.power_system) : undefined,
    target_chapters: Number(obj.target_chapters) || seed.targetChapters,
    acts
  }
}

function flattenChapters(outline: AutoOutline): AutoOutlineChapter[] {
  const flat: AutoOutlineChapter[] = []
  for (const act of outline.acts) {
    for (const ch of act.chapters) flat.push(ch)
  }
  return flat
}

function extractChapterSummary(content: string): { body: string; summary: string } {
  const summaryMatch = content.match(/【摘要】\s*([^\n]*)$/m)
  if (!summaryMatch) return { body: content.trim(), summary: '' }
  const summary = summaryMatch[1].trim()
  const body = content.replace(/【摘要】[^\n]*$/m, '').trim()
  return { body, summary }
}

async function callArchitect(seed: AutoNovelSeed, profileText: string, bibleText: string): Promise<AutoOutline> {
  pushLog('编剧开始生成大纲…')
  const systemPrompt = buildArchitectSystemPrompt()
  const userPrompt = buildArchitectUserPrompt({
    title: seed.title || '',
    genre: seed.genre,
    tone: seed.tone,
    themes: seed.themes.join('、') || '无',
    targetChapters: seed.targetChapters,
    seedPrompt: seed.seedSentence,
    projectProfile: profileText,
    bible: bibleText
  })
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
    temperature: 0.75,
    maxTokens: 32768
  }, 600_000, 'auto-architect')
  if (!result.success) {
    throw new Error(`编剧调用失败：${result.error || '未知错误'}`)
  }
  const cleaned = filterThinkingContent(result.content)
  const parsed = extractJsonFromText(cleaned)
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('编剧输出无法解析为 JSON')
  }
  const outline = coerceOutline(parsed, seed)
  if (outline.acts.length === 0) {
    throw new Error('编剧输出缺少 acts 结构')
  }
  return outline
}

function buildChronicerUserPrompt(
  chapter: AutoOutlineChapter,
  act: AutoOutlineAct,
  actIndex: number,
  outline: AutoOutline,
  previousChapters: AutoNovelChapter[]
): string {
  const previous = previousChapters.slice(-2).map(c => `【第${c.index + 1}章 ${c.title} 摘要】${c.summary || '(无)'}`).join('\n')
  const themes = outline.themes?.join('、') || ''
  return `【本章细纲】
第${chapter.number}章 ${chapter.title}
本章核心：${chapter.summary}
钩子（章末必须落到此处）：${chapter.hook}
爽点：${chapter.cool_point}

【所在卷】
${act.title}（第${actIndex + 1}卷）：${act.summary}

【作品设定】
标题：${outline.title}
题材：${outline.genre || ''} · 基调：${outline.tone || ''} · 主题：${themes}
核心创意：${outline.premise}
${outline.power_system ? `力量体系：${outline.power_system}` : ''}

【近两章摘要（用于衔接）】
${previous || '(本章是开篇，无前置章节)'}

请开始写第${chapter.number}章 《${chapter.title}》，按上面细纲严格执行。`
}

async function callChronicler(
  chapter: AutoOutlineChapter,
  act: AutoOutlineAct,
  actIndex: number,
  outline: AutoOutline,
  previousChapters: AutoNovelChapter[],
  targetWords: number
): Promise<{ body: string; summary: string }> {
  const min = Math.max(800, Math.round(targetWords * 0.8))
  const max = Math.max(min + 200, Math.round(targetWords * 1.2))
  const systemMsg = buildChroniclerSystemMsg(targetWords, min, max)
  const userMsg = buildChronicerUserPrompt(chapter, act, actIndex, outline, previousChapters)
  streamClient.reset()
  const result = await streamClient.invokeStream('Chronicler', {
    system: systemMsg,
    messages: [{ role: 'user', content: userMsg }],
    temperature: 0.85,
    maxTokens: 16384
  }, 600_000, 'auto-chronicler')
  if (!result.success) {
    throw new Error(`史官调用失败：${result.error || '未知错误'}`)
  }
  const cleaned = filterThinkingContent(result.content)
  const { body, summary } = extractChapterSummary(cleaned)
  if (!body || body.length < 300) {
    throw new Error(`史官输出过短（${body.length}字），疑似失败`)
  }
  return { body, summary }
}

async function runPipeline() {
  running = true
  pauseRequested = false
  cancelRequested = false
  const seed = state.value.seed
  if (!seed) { running = false; return }

  try {
    let { profileText, bibleText, hasBible } = await loadStudioContext()

    // Phase 0: 无 bible 且用户没关闭自动构建 → 世界构建师起手
    if (!hasBible && state.value.autoBuildBible && !state.value.outline) {
      state.value.phase = 'building-world'
      state.value.progress = 0
      await persistState()
      pushLog('世界构建师起手：从种子扩展设定圣经…')
      try {
        bibleText = await buildBibleFromSeed(seed)
        pushLog(`设定圣经已生成（${bibleText.length} 字）并写入 studio_bible.json`)
      } catch (e: any) {
        pushLog(`世界构建师失败：${e?.message || e}（降级：不注入 bible 继续跑）`)
        bibleText = ''
      }
      await persistState()
    }

    // Phase 1: 大纲
    if (!state.value.outline) {
      state.value.phase = 'planning-outline'
      state.value.progress = 0
      await persistState()
      state.value.outline = await callArchitect(seed, profileText, bibleText)
      pushLog(`大纲完成：${state.value.outline.acts.length} 卷、${flattenChapters(state.value.outline).length} 章`)
      state.value.totalChapters = flattenChapters(state.value.outline).length
      await persistState()
    }

    // Phase 2: 逐章
    state.value.phase = 'writing-chapters'
    const outline = state.value.outline!
    const flat = flattenChapters(outline)
    state.value.totalChapters = flat.length
    // resume：跳过已写过的章
    const startIndex = state.value.chapters.length
    for (let i = startIndex; i < flat.length; i++) {
      if (cancelRequested) {
        pushLog('已取消')
        state.value.phase = 'idle'
        await persistState()
        running = false
        return
      }
      while (pauseRequested) {
        state.value.phase = 'paused'
        await persistState()
        await new Promise(r => setTimeout(r, 500))
      }
      state.value.phase = 'writing-chapters'
      state.value.currentChapter = i + 1
      const chapter = flat[i]
      // 找到 chapter 所在的 act
      let actIndex = 0
      let cumulative = 0
      for (let a = 0; a < outline.acts.length; a++) {
        if (i < cumulative + outline.acts[a].chapters.length) { actIndex = a; break }
        cumulative += outline.acts[a].chapters.length
      }
      const act = outline.acts[actIndex]

      pushLog(`第${i + 1}/${flat.length}章《${chapter.title}》开写…`)
      const startMs = Date.now()
      const maxRetries = Math.max(1, state.value.retriesPerChapter)
      let written: { body: string; summary: string } | null = null
      let lastErr = ''
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          written = await callChronicler(
            chapter, act, actIndex, outline, state.value.chapters, seed.targetWordsPerChapter
          )
          if (attempt > 1) pushLog(`第${i + 1}章第 ${attempt} 次尝试成功`)
          break
        } catch (e: any) {
          lastErr = e?.message || String(e)
          pushLog(`第${i + 1}章第 ${attempt}/${maxRetries} 次尝试失败：${lastErr}`)
          if (attempt < maxRetries) {
            // 指数退避 2s / 4s
            await new Promise(r => setTimeout(r, 2000 * attempt))
          }
        }
      }

      if (written) {
        const durMs = Date.now() - startMs
        state.value.chapterDurationsMs = [
          ...state.value.chapterDurationsMs.slice(-9), // 保留最近 10 章
          durMs
        ]
        const finished: AutoNovelChapter = {
          index: i,
          title: chapter.title,
          content: written.body,
          summary: written.summary,
          wordCount: written.body.length,
          writtenAt: new Date().toISOString()
        }
        state.value.chapters = [...state.value.chapters, finished]
        state.value.progress = (i + 1) / flat.length
        pushLog(`第${i + 1}章完成（${written.body.length}字，用时 ${Math.round(durMs / 1000)}s）`)
        await persistState()
      } else {
        pushLog(`第${i + 1}章 ${maxRetries} 次尝试全部失败，标记 error 后跳过`)
        state.value.errors = [...state.value.errors, `第${i + 1}章：${lastErr}`]
        state.value.lastError = lastErr
        state.value.chapters = [...state.value.chapters, {
          index: i,
          title: chapter.title,
          content: '',
          summary: '[生成失败]',
          wordCount: 0,
          writtenAt: new Date().toISOString()
        }]
        await persistState()
      }
    }

    state.value.phase = 'completed'
    state.value.completedAt = new Date().toISOString()
    state.value.progress = 1
    pushLog(`全书完成，共 ${state.value.chapters.length} 章`)
    await persistState()
    await mirrorToPublishingState()
    pushLog('已写入出版工厂状态，可去阅读器 / 精修工厂 继续处理')
  } catch (e: any) {
    const msg = e?.message || String(e)
    state.value.phase = 'error'
    state.value.lastError = msg
    state.value.errors = [...state.value.errors, msg]
    pushLog(`管线失败：${msg}`)
    await persistState()
  } finally {
    running = false
  }
}

export function useAutoNovel() {
  const isRunning = computed(() =>
    state.value.phase === 'building-world'
    || state.value.phase === 'planning-outline'
    || state.value.phase === 'writing-chapters'
  )
  const isPaused = computed(() => state.value.phase === 'paused')
  const canStart = computed(() => !running && !isRunning.value)
  const canResume = computed(() => !running && (isPaused.value || (state.value.phase === 'error' && (!!state.value.outline || state.value.chapters.length > 0))))

  /**
   * ETA 秒数：基于 chapterDurationsMs 平均值 × 剩余章数。
   * 前 3 章之内不够统计意义，返回 null 让 UI 显示"预估中"。
   */
  const etaSeconds = computed(() => {
    if (state.value.phase !== 'writing-chapters') return null
    const durations = state.value.chapterDurationsMs
    if (durations.length < 2) return null
    const avg = durations.reduce((s, v) => s + v, 0) / durations.length
    const remaining = Math.max(0, state.value.totalChapters - state.value.currentChapter)
    if (remaining === 0) return 0
    return Math.round((avg * remaining) / 1000)
  })

  async function start(seed: AutoNovelSeed, options?: { autoBuildBible?: boolean; retriesPerChapter?: number }) {
    if (!canStart.value) return
    state.value = {
      ...createInitialState(),
      seed,
      autoBuildBible: options?.autoBuildBible ?? true,
      retriesPerChapter: options?.retriesPerChapter ?? 3,
      // phase 会在 runPipeline 的第一步内根据是否有 bible 决定
      phase: 'building-world',
      startedAt: new Date().toISOString()
    }
    pushLog(`启动自动模式：${seed.seedSentence.slice(0, 40)}`)
    await persistState()
    void runPipeline()
  }

  async function resume() {
    if (!canResume.value || !state.value.seed) return
    // 优先级：有章节 → 继续写章节；有 outline 无章节 → 从章节写起；否则从规划大纲开始
    if (state.value.chapters.length > 0) {
      state.value.phase = 'writing-chapters'
    } else if (state.value.outline) {
      state.value.phase = 'writing-chapters'
    } else {
      state.value.phase = 'planning-outline'
    }
    await persistState()
    void runPipeline()
  }

  function pause() { pauseRequested = true }
  function cancel() {
    cancelRequested = true
    pauseRequested = false
  }

  async function reset() {
    cancelRequested = true
    pauseRequested = false
    // 等当前循环走出
    await new Promise(r => setTimeout(r, 600))
    state.value = createInitialState()
    await persistState()
  }

  return {
    state: readonly(state),
    isRunning,
    isPaused,
    canStart,
    canResume,
    etaSeconds,
    loadPersistedState,
    start,
    resume,
    pause,
    cancel,
    reset
  }
}
