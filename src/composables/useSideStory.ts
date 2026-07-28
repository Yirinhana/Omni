// 番外与世界线分支：流程编排（发散候选 → 出章纲 → 逐章写 → 校雠 → 落盘）。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 完全在主管线之外：只读已完本的 story_canon.json / publishing_state.json，
// 不碰 auto_novel_state.json，任何一步失败都只反映在 progress 文案上——
// 番外生成失败不得影响已完本的正文（见设计稿 §7「明确不做」）。

import { ref, type Ref } from 'vue'
import { useAgentStream, filterThinkingContent } from './useAgentStream'
import { currentBookLibraryId, type AutoOutlineAct } from './useAutoNovel'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import { countProseCharacters } from '@/utils/chapterSurfaceQuality'
import { normalizeBeatBudget } from '@/utils/beatBudget'
import { fixParagraphStyle } from '@/utils/paragraphStyle'
import { buildChroniclerSystemMsg } from '@/prompts/agents/chronicler'
import { buildConsistencyAuditUserPrompt } from '@/prompts/agents/consistencyAudit'
import { parseConsistencyAudit, type ConsistencyAuditResult } from '@/utils/consistencyAuditResult'
import { type StoryCanon, createEmptyCanon } from '@/utils/storyCanon'
import {
  coerceSideStoryCandidates, buildSideStoryConstraints, clampSideStoryChapters,
  toSideStoryIndexEntry, upsertSideStoryEntry,
  type SideStoryKind, type SideStoryCandidateSet, type SideStory, type SideStoryChapter,
  type SideStoryIndexEntry
} from '@/utils/sideStory'
import {
  buildSideStoryCandidateSystemPrompt, buildSideStoryCandidateUserPrompt,
  buildSideStoryOutlineSystemPrompt, buildSideStoryOutlineUserPrompt,
  buildSideStoryConsistencySystemPrompt
} from '@/prompts/agents/sideStory'

/** 单章一次校雠记录：证据仍要求原样落在正文里，只是把"正文"的搜索范围放宽到梗概+本章（见下）。 */
export interface SideStoryChapterAudit {
  chapterIndex: number
  audit: ConsistencyAuditResult
}

/** 落盘用的完整结构：在 Task 1-5 定的 SideStory 之上加校雠留档，不改动 utils/sideStory.ts。 */
export interface PersistedSideStory extends SideStory {
  consistencyAudits: SideStoryChapterAudit[]
}

interface PublishingChapter {
  index: number
  title: string
  content: string
  summary: string
}

interface BookContext {
  canon: StoryCanon
  canonJson: string
  bookTitle: string
  /** 喂给候选/章纲/校雠的梗概：补白=全书，if 线=分歧点之前 */
  chapterDigest: string
  /** 目标章均字数：取正文各章均值，撑不起均值时退回 2500（网文常见单章体量） */
  targetWordsPerChapter: number
  /** if 线时解出的实际分歧段 id（未传参时落回 canon 最后一段） */
  effectiveDivergeId?: string
  /** 衔接锚点：本篇第一章要承接的"上一章"（if 线=分歧点章节，补白=全书末章） */
  anchorChapter: PublishingChapter | null
}

interface OutlineChapterDraft {
  title: string
  summary: string
  beats: Array<{ emotion: string; function: string; estWords: number }>
}

const SIDE_STORY_CANDIDATE_TITLE_MAX = 24

/**
 * 番外文件落盘路径的唯一权威构造——写入（writeSideStory）与读取（loadSideStory）
 * 必须共用这两个函数，不许各自抄一份字面量。两处一旦不同步就是"读不到却不报错"的哑坑。
 */
function sideStoryPath(bookId: string, id: string): string {
  return `books/${bookId}/sidestories/${id}.json`
}
function sideStoryIndexPath(bookId: string): string {
  return `books/${bookId}/sidestories/index.json`
}

function chapterBrief(c: PublishingChapter): string {
  const summary = c.summary.trim() || c.content.replace(/\s+/g, '').slice(0, 60)
  return `第${c.index}章 ${c.title}：${summary}`
}

/**
 * if 线分歧点解到章号：canon 的 volumeHint 是"约第N卷"这样的自由文本，
 * 借 publishing_state 里留存的按卷章纲（outlineDataSnapshot.acts[卷].chapters[].number）
 * 换算成"该卷最后一章"。任何一环解不出来就退回"全书倒数第二章之前"——
 * 这只是给候选/章纲/校雠喂参考语境，不是硬闸，宁可保守也别让分歧点显示为空。
 */
function resolveDivergeChapterCutoff(
  canon: StoryCanon,
  acts: AutoOutlineAct[],
  segmentId: string | undefined,
  totalChapters: number
): number {
  const fallback = Math.max(1, totalChapters - 1)
  const segments = canon.brightLine || []
  if (!segments.length) return fallback
  const segment = segmentId ? segments.find(s => s.id === segmentId) : segments[segments.length - 1]
  const hintDigits = segment?.volumeHint?.match(/\d+/)
  if (!hintDigits || !acts.length) return fallback
  const volumeIndex = Math.min(acts.length, Math.max(1, Number(hintDigits[0]))) - 1
  const numbers = (acts[volumeIndex]?.chapters || [])
    .map(c => Number(c.number))
    .filter(n => Number.isFinite(n) && n > 0)
  if (!numbers.length) return fallback
  return Math.max(...numbers)
}

/** 读 canon + 正文，按形态裁出候选/章纲/校雠共用的梗概语境。正文缺失视为不可生成，抛错交调用方兜底文案。 */
async function loadBookContext(bookId: string, kind: SideStoryKind, divergeSegmentId?: string): Promise<BookContext> {
  let canon: StoryCanon = createEmptyCanon()
  try {
    const raw = await readSharedFile(`books/${bookId}/story_canon.json`)
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') canon = parsed as StoryCanon
  } catch { /* canon 缺失或损坏：候选/章纲少点细节，但不阻断——正文才是硬依赖 */ }

  let bookTitle = ''
  let chapters: PublishingChapter[] = []
  let acts: AutoOutlineAct[] = []
  try {
    const raw = await readSharedFile(`books/${bookId}/publishing_state.json`)
    const parsed = JSON.parse(raw)
    bookTitle = String(parsed?.outlineDataSnapshot?.title || '')
    acts = Array.isArray(parsed?.outlineDataSnapshot?.acts) ? parsed.outlineDataSnapshot.acts : []
    const rawChapters = Array.isArray(parsed?.chapters) ? parsed.chapters : []
    chapters = rawChapters
      .map((c: any) => ({
        index: Number(c?.index) || 0,
        title: String(c?.title || ''),
        content: String(c?.content || ''),
        summary: String(c?.summary || '')
      }))
      .filter((c: PublishingChapter) => c.content)
      .sort((a: PublishingChapter, b: PublishingChapter) => a.index - b.index)
  } catch { /* 下面按空正文统一抛错 */ }
  if (!chapters.length) throw new Error('未找到已完本正文（publishing_state.json 缺失或为空），无法生成番外')

  const totalChapters = chapters.length
  let effectiveDivergeId = divergeSegmentId
  let cutoff = totalChapters
  if (kind === 'ifline') {
    const segments = canon.brightLine || []
    if (!effectiveDivergeId && segments.length) effectiveDivergeId = segments[segments.length - 1].id
    cutoff = resolveDivergeChapterCutoff(canon, acts, effectiveDivergeId, totalChapters)
  }
  const contextChapters = kind === 'ifline' ? chapters.filter(c => c.index <= cutoff) : chapters
  const chapterDigest = contextChapters.map(chapterBrief).join('\n')

  const wordCounts = chapters.map(c => countProseCharacters(c.content)).filter(n => n > 0)
  const targetWordsPerChapter = wordCounts.length
    ? Math.round(wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length)
    : 2500

  const anchorIndex = kind === 'ifline' ? cutoff : totalChapters
  const anchorChapter = chapters.find(c => c.index === anchorIndex) || chapters[chapters.length - 1] || null

  return { canon, canonJson: JSON.stringify(canon), bookTitle, chapterDigest, targetWordsPerChapter, effectiveDivergeId, anchorChapter }
}

function parseOutlineChapters(raw: unknown): OutlineChapterDraft[] | null {
  if (!raw || typeof raw !== 'object') return null
  const list = (raw as Record<string, unknown>).chapters
  if (!Array.isArray(list) || !list.length) return null
  const chapters: OutlineChapterDraft[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') return null
    const r = item as Record<string, unknown>
    const title = String(r.title ?? '').trim()
    const summary = String(r.summary ?? '').trim()
    if (!title || !summary) return null
    const rawBeats = Array.isArray(r.beats) ? r.beats : []
    if (!rawBeats.length) return null
    const beats: Array<{ emotion: string; function: string; estWords: number }> = []
    for (const b of rawBeats) {
      if (!b || typeof b !== 'object') return null
      const br = b as Record<string, unknown>
      const emotion = String(br.emotion ?? '').trim()
      const fn = String(br.function ?? '').trim()
      const estWords = Number(br.estWords)
      if (!emotion || !fn || !Number.isFinite(estWords) || estWords <= 0) return null
      beats.push({ emotion, function: fn, estWords })
    }
    chapters.push({ title, summary, beats })
  }
  return chapters
}

/** 史官正文末尾"【摘要】…"约定，与 useAutoNovel 内部 extractChapterSummary 同款格式，但那是模块私有，这里各写各的。 */
function extractChapterTail(content: string): { body: string; summary: string } {
  const match = content.match(/【摘要】\s*([^\n]*)$/m)
  if (!match) return { body: content.trim(), summary: '' }
  const summary = match[1].trim()
  const body = content.replace(/【摘要】[^\n]*$/m, '').trim()
  return { body, summary }
}

/** direction 目前身兼"候选名/自写方向"两种来源，没有独立 title 参数——超长时截断成可读的番外名。 */
function deriveTitle(direction: string): string {
  const trimmed = direction.trim() || '未命名番外'
  return trimmed.length > SIDE_STORY_CANDIDATE_TITLE_MAX
    ? `${trimmed.slice(0, SIDE_STORY_CANDIDATE_TITLE_MAX)}…`
    : trimmed
}

export function useSideStory() {
  const candidates: Ref<SideStoryCandidateSet | null> = ref(null)
  const generating = ref(false)
  const progress = ref('')
  const story: Ref<PersistedSideStory | null> = ref(null)
  const stream = useAgentStream()

  async function proposeCandidates(kind: SideStoryKind, divergeSegmentId?: string): Promise<SideStoryCandidateSet | null> {
    generating.value = true
    candidates.value = null
    progress.value = '出候选中'
    try {
      const bookId = currentBookLibraryId()
      if (!bookId) {
        progress.value = '未找到当前书，无法生成番外'
        return null
      }
      const ctx = await loadBookContext(bookId, kind, divergeSegmentId)
      const systemPrompt = buildSideStoryCandidateSystemPrompt(kind)
      const userPrompt = buildSideStoryCandidateUserPrompt({
        bookTitle: ctx.bookTitle,
        canonJson: ctx.canonJson,
        chapterDigest: ctx.chapterDigest,
        kind,
        divergeSegmentId: ctx.effectiveDivergeId
      })

      let lastError = ''
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          stream.reset()
          const result = await stream.invokeStream('Architect', {
            system: systemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
            temperature: 0.9
          }, 180_000)
          if (!result.success) throw new Error(result.error || '候选生成调用失败')
          const raw = extractJsonFromText(filterThinkingContent(result.content))
          const parsed = coerceSideStoryCandidates(raw)
          if (!parsed) throw new Error('候选结构无法采信（字段缺失或候选数不足）')
          candidates.value = parsed
          progress.value = '候选已生成'
          return parsed
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error)
          progress.value = `出候选第 ${attempt}/2 次失败：${lastError}`
        }
      }
      progress.value = `出候选两次尝试均失败，已放弃：${lastError}`
      return null
    } catch (error) {
      progress.value = `出候选失败：${error instanceof Error ? error.message : String(error)}`
      return null
    } finally {
      generating.value = false
    }
  }

  async function writeSideStory(kind: SideStoryKind, direction: string, divergeSegmentId?: string): Promise<PersistedSideStory | null> {
    generating.value = true
    story.value = null
    try {
      const bookId = currentBookLibraryId()
      if (!bookId) {
        progress.value = '未找到当前书，无法生成番外'
        return null
      }
      const ctx = await loadBookContext(bookId, kind, divergeSegmentId)

      progress.value = '出章纲中'
      let outlineChapters: OutlineChapterDraft[] | null = null
      let lastOutlineError = ''
      for (let attempt = 1; attempt <= 2 && !outlineChapters; attempt++) {
        try {
          stream.reset()
          const result = await stream.invokeStream('Architect', {
            system: buildSideStoryOutlineSystemPrompt(kind),
            messages: [{
              role: 'user', content: buildSideStoryOutlineUserPrompt({
                direction,
                canonJson: ctx.canonJson,
                chapterDigest: ctx.chapterDigest,
                targetWordsPerChapter: ctx.targetWordsPerChapter,
                kind,
                divergeSegmentId: ctx.effectiveDivergeId
              })
            }],
            temperature: 0.8
          }, 180_000)
          if (!result.success) throw new Error(result.error || '章纲调用失败')
          const raw = extractJsonFromText(filterThinkingContent(result.content))
          const parsedChapters = parseOutlineChapters(raw)
          const clamped = parsedChapters ? clampSideStoryChapters(parsedChapters) : null
          if (!clamped) throw new Error('章纲结构无法采信或章数不足 2 章')
          outlineChapters = clamped
        } catch (error) {
          lastOutlineError = error instanceof Error ? error.message : String(error)
          progress.value = `出章纲第 ${attempt}/2 次失败：${lastOutlineError}`
        }
      }
      if (!outlineChapters) {
        progress.value = `出章纲两次尝试均失败，已放弃：${lastOutlineError}`
        return null
      }

      const min = Math.max(600, Math.round(ctx.targetWordsPerChapter * 0.8))
      const max = Math.max(min + 200, Math.round(ctx.targetWordsPerChapter * 1.2))
      const chroniclerSystemMsg = buildChroniclerSystemMsg(ctx.targetWordsPerChapter, min, max)
      const constraintsBlock = buildSideStoryConstraints(kind, { divergeSegmentId: ctx.effectiveDivergeId })

      const total = outlineChapters.length
      const chapters: SideStoryChapter[] = []
      const consistencyAudits: SideStoryChapterAudit[] = []
      let lastContent = ctx.anchorChapter?.content || ''
      let lastLabel = kind === 'ifline' ? '正文分歧点章节结尾' : '正文末章结尾'

      for (let i = 0; i < total; i++) {
        const chapterIndex = i + 1
        const outlineChapter = outlineChapters[i]
        progress.value = `写第 ${chapterIndex}/${total} 章`

        const beats = normalizeBeatBudget(outlineChapter.beats, ctx.targetWordsPerChapter)
        const beatsText = beats
          .map((b, bi) => `第${bi + 1}拍（约${b.estWords}字·${b.function}·情绪=${b.emotion}）`)
          .join('\n')
        const prevBlock = lastContent
          ? `【上一章结尾原文（来自${lastLabel}）】\n${lastContent.slice(-200)}`
          : '【本篇第一章，无前情原文可衔接，请自然起笔】'
        const userMsg = [
          `【本篇方向】${direction}`,
          constraintsBlock,
          `【本章标题】${outlineChapter.title}`,
          `【本章梗概】${outlineChapter.summary}`,
          `【本章节拍表】\n${beatsText}`,
          prevBlock,
          '正文写完后另起一行输出【摘要】+ 一句话摘要。'
        ].join('\n\n')

        let body: string
        let summary: string
        try {
          stream.reset()
          const result = await stream.invokeStream('Chronicler', {
            system: chroniclerSystemMsg,
            messages: [{ role: 'user', content: userMsg }],
            temperature: 0.85
          }, 600_000)
          if (!result.success) throw new Error(result.error || '史官调用失败')
          const cleaned = filterThinkingContent(result.content)
          const tail = extractChapterTail(cleaned)
          const fixed = fixParagraphStyle(tail.body)
          body = fixed.fixed
          summary = tail.summary || `结尾定格：${body.slice(-100).replace(/\s+/g, ' ')}`
          if (!body || countProseCharacters(body) < 200) throw new Error(`史官输出过短（${countProseCharacters(body)} 字），疑似失败`)
        } catch (error) {
          progress.value = `写第 ${chapterIndex}/${total} 章失败，已放弃：${error instanceof Error ? error.message : String(error)}`
          return null
        }

        const wordCount = countProseCharacters(body)
        chapters.push({ index: chapterIndex, title: outlineChapter.title, content: body, summary, wordCount })
        lastContent = body
        lastLabel = '本篇上一章结尾'

        progress.value = `第 ${chapterIndex}/${total} 章校雠中`
        try {
          stream.reset()
          const contextLabel = kind === 'fill' ? '全书正文梗概' : '分歧点之前的正文梗概'
          // 正文管线的 buildConsistencyAuditSystemPrompt 明写"只审本章内部"，直接复用会让
          // 跨文本对账变成哑闸（数据喂了，system prompt 却让模型对它视而不见）——
          // 番外这里必须用专门写好"这次审的是跨文本"的 buildSideStoryConsistencySystemPrompt，
          // user 侧仍沿用 buildConsistencyAuditUserPrompt 的"【待审正文】"格式来带番外正文。
          const auditUserPrompt = `【${contextLabel}（quoteB 必须逐字引自这段梗概，不许转述或编造）】\n${ctx.chapterDigest}\n\n${buildConsistencyAuditUserPrompt(body)}`
          const auditResult = await stream.invokeStream('Auditor_Prime', {
            system: buildSideStoryConsistencySystemPrompt(kind),
            messages: [{ role: 'user', content: auditUserPrompt }],
            temperature: 0.1
          }, 120_000)
          if (!auditResult.success) throw new Error(auditResult.error || '一致性审计调用失败')
          const raw = extractJsonFromText(filterThinkingContent(auditResult.content))
          // 骨架证据校验（parseConsistencyAudit）原本只认"引证落在被审文本里"，这里被审对象
          // 变成了两份文本（番外正文 + 提供的正文梗概）——放宽的只是"去哪两份文本里找这句话"，
          // 不是放宽"允许编造"：quoteA/quoteB 仍必须逐字命中合并文本里的某一段，找不到照样判废。
          const parsed = parseConsistencyAudit(raw, `${ctx.chapterDigest}\n${body}`)
          consistencyAudits.push({ chapterIndex, audit: parsed || { ok: true, issues: [], degraded: true } })
        } catch {
          // 校雠官自身失败按既有惯例降级跳过（红标，不影响已写好的番外正文）
          consistencyAudits.push({ chapterIndex, audit: { ok: true, issues: [], degraded: true } })
        }
      }

      progress.value = '正在落盘'
      const finalStory: PersistedSideStory = {
        id: `side_${Date.now()}`,
        kind,
        title: deriveTitle(direction),
        direction,
        chapters,
        createdAt: new Date().toISOString(),
        consistencyAudits
      }

      const storyPath = sideStoryPath(bookId, finalStory.id)
      const indexPath = sideStoryIndexPath(bookId)
      await writeSharedFile(storyPath, JSON.stringify(finalStory, null, 2))

      // list_shared_dirs 只列目录不列文件，没法直接扫 sidestories/ 下有哪些番外——
      // 用索引文件当门牌（与 library_index.json 同一套思路），loadSideStories 读它就够。
      let indexList: SideStoryIndexEntry[] = []
      try {
        const raw = await readSharedFile(indexPath)
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) indexList = parsed
      } catch { /* 索引不存在或损坏：当空列表重建，不阻断已经写好的番外文件 */ }
      const updatedIndex = upsertSideStoryEntry(indexList, toSideStoryIndexEntry(finalStory))
      await writeSharedFile(indexPath, JSON.stringify(updatedIndex, null, 2))

      story.value = finalStory
      progress.value = '已落盘'
      return finalStory
    } catch (error) {
      progress.value = `番外生成失败：${error instanceof Error ? error.message : String(error)}`
      return null
    } finally {
      generating.value = false
    }
  }

  async function loadSideStories(): Promise<SideStoryIndexEntry[]> {
    try {
      const bookId = currentBookLibraryId()
      if (!bookId) {
        progress.value = '未找到当前书'
        return []
      }
      const raw = await readSharedFile(sideStoryIndexPath(bookId))
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed as SideStoryIndexEntry[] : []
    } catch (error) {
      progress.value = `番外列表读取失败：${error instanceof Error ? error.message : String(error)}`
      return []
    }
  }

  /** 按 id 读单条番外全文（含校雠留档）。路径与 writeSideStory 落盘时共用 sideStoryPath，不重复抄字面量。 */
  async function loadSideStory(id: string): Promise<PersistedSideStory | null> {
    const bookId = currentBookLibraryId()
    if (!bookId) {
      progress.value = '未找到当前书'
      return null
    }
    try {
      const raw = await readSharedFile(sideStoryPath(bookId, id))
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as PersistedSideStory) : null
    } catch (error) {
      progress.value = `番外正文读取失败：${error instanceof Error ? error.message : String(error)}`
      return null
    }
  }

  return { candidates, generating, progress, story, proposeCandidates, writeSideStory, loadSideStories, loadSideStory }
}
