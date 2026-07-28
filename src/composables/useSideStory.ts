// 番外与世界线分支：流程编排（发散候选 → 出章纲 → 逐章写 → 校雠 → 落盘）。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 完全在主管线之外：只读已完本的 story_canon.json / publishing_state.json，
// 不碰 auto_novel_state.json，任何一步失败都只反映在 progress 文案上——
// 番外生成失败不得影响已完本的正文（见设计稿 §7「明确不做」）。

import { ref, type Ref } from 'vue'
import { useAgentStream, filterThinkingContent } from './useAgentStream'
import { currentBookLibraryId, LIBRARY_INDEX_FILE, type AutoOutlineAct } from './useAutoNovel'
import { withSharedFileLock } from '@/utils/sharedFileLock'
import { inWordRange, pickCloserToTarget, buildWordCountDirective } from '@/utils/wordCountGate'
import { readSharedFile, writeSharedFile, listSharedFiles } from '@/api/ipc'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import { countProseCharacters } from '@/utils/chapterSurfaceQuality'
import { normalizeBeatBudget } from '@/utils/beatBudget'
import { fixParagraphStyle } from '@/utils/paragraphStyle'
import { buildChroniclerSystemMsg } from '@/prompts/agents/chronicler'
import { parseCrossTextConsistencyAudit } from '@/utils/consistencyAuditResult'
import { type StoryCanon, createEmptyCanon } from '@/utils/storyCanon'
import {
  coerceSideStoryCandidates, buildSideStoryConstraints, clampSideStoryChapters,
  toSideStoryIndexEntry, upsertSideStoryEntry, buildChapterDigest, buildAuditSourceText,
  deriveSideStoryTitle,
  type SideStoryKind, type SideStoryCandidateSet, type SideStory, type SideStoryChapter,
  type SideStoryIndexEntry, type SideStorySourceChapter, type SideStoryChapterAudit
} from '@/utils/sideStory'
import {
  buildSideStoryCandidateSystemPrompt, buildSideStoryCandidateUserPrompt,
  buildSideStoryOutlineSystemPrompt, buildSideStoryOutlineUserPrompt,
  buildSideStoryConsistencySystemPrompt
} from '@/prompts/agents/sideStory'

export type { SideStoryChapterAudit }

/** 落盘用的完整结构：SideStory 之上把校雠留档定为必填（新生成的番外一定跑过校雠）。 */
export interface PersistedSideStory extends SideStory {
  consistencyAudits: SideStoryChapterAudit[]
}

type PublishingChapter = SideStorySourceChapter

interface BookContext {
  canon: StoryCanon
  canonJson: string
  bookTitle: string
  /** 喂给候选/章纲的梗概（有总长上限）：补白=全书，if 线=分歧点之前 */
  chapterDigest: string
  /** 校雠对账的正文原料：补白=全书各章，if 线=分歧点之前各章。按相关性逐章裁剪后才进 prompt */
  auditSourceChapters: PublishingChapter[]
  /** 目标章均字数：取正文各章均值，撑不起均值时退回 2500（网文常见单章体量） */
  targetWordsPerChapter: number
  /** if 线时解出的实际分歧段 id（未传参时落回 canon 最后一段） */
  effectiveDivergeId?: string
  /** 衔接锚点：仅 if 线用（它本来就要接分歧点）。补白不接续正文结尾，见 writeSideStory 注释 */
  anchorChapter: PublishingChapter | null
}

interface OutlineChapterDraft {
  title: string
  summary: string
  beats: Array<{ emotion: string; function: string; estWords: number }>
}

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
  // 梗概只用于候选/章纲两次一次性调用，且带总长上限——百万字长篇的 800 章梗概不加限会撑爆上下文
  const chapterDigest = buildChapterDigest(contextChapters)

  const wordCounts = chapters.map(c => countProseCharacters(c.content)).filter(n => n > 0)
  const targetWordsPerChapter = wordCounts.length
    ? Math.round(wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length)
    : 2500

  // 补白不需要锚点：它写的是正文没写的（前传/配角视角/多年后），拿末章结尾当"上一章"
  // 会把史官推着从大结局往下续写，与"补正文没写的"直接相左。
  const anchorChapter = kind === 'ifline'
    ? (chapters.find(c => c.index === cutoff) || chapters[chapters.length - 1] || null)
    : null

  return {
    canon, canonJson: JSON.stringify(canon), bookTitle, chapterDigest,
    auditSourceChapters: contextChapters, targetWordsPerChapter, effectiveDivergeId, anchorChapter
  }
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

/**
 * 把番外挂到藏本索引里母书条目的 sideStories[] 上。
 *
 * 番外目录自己的 index.json 只是番外面板的门牌，书架读的是 library_index.json——
 * 不写这一步，「书架上母书下挂一层」就永远不成立（useAutoNovel.archiveToLibrary 里那段
 * "重复归档时保留 sideStories" 也会一直是死代码）。
 *
 * 找不到母书条目（书还没归档过）时静默跳过：番外文件已经写好了，不能因为索引没登记就报错，
 * 更不能在这里凭空造一条母书条目——母书快照该由 archiveToLibrary 写，这里只补挂字段。
 */
async function attachToLibraryIndex(bookId: string, entry: SideStoryIndexEntry): Promise<void> {
  try {
    // ★ 审计 P1-4：藏本索引跨书共享，读—改—写要按文件串行——
    // 番外落盘与另一本书归档可能同时发生，谁后写谁把对方吞了。
    await withSharedFileLock(LIBRARY_INDEX_FILE, async () => {
      const raw = await readSharedFile(LIBRARY_INDEX_FILE)
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return
      const at = parsed.findIndex((x: any) => x?.id === bookId)
      if (at < 0) return
      const existing = Array.isArray(parsed[at]?.sideStories) ? parsed[at].sideStories : []
      parsed[at] = { ...parsed[at], sideStories: upsertSideStoryEntry(existing, entry) }
      await writeSharedFile(LIBRARY_INDEX_FILE, JSON.stringify(parsed, null, 2))
    })
  } catch (error) {
    // 索引缺失/损坏/写盘失败都不能影响已经落盘的番外正文
    console.warn('[useSideStory] 藏本索引挂载番外失败', error)
  }
}

/**
 * 生成态是**模块级**的，不是每个组件实例一份。
 *
 * 面板每次挂载都会 useSideStory() 一次，实例级 generating 会让"生成中切走再回来"看起来空闲，
 * 于是能再点一次生成——两次跑批都对 index.json 做读-改-写，后写覆盖先写，先写那篇就成了
 * 永久不可见的孤儿文件（list_shared_dirs 只列目录，扫不出来）。
 * 这几个 ref 提到模块级后，重新挂载能如实反映"正在生成中"，守卫也拦得住并发。
 */
const generating = ref(false)
const progress = ref('')
const candidates: Ref<SideStoryCandidateSet | null> = ref(null)
const story: Ref<PersistedSideStory | null> = ref(null)

const BUSY_MESSAGE = '已有一篇番外正在生成，请等它跑完再来'

/** 流实例同样只要一份（同一时刻只允许一次生成）。惰性创建：模块加载时 pinia 还没就绪。 */
let sharedStream: ReturnType<typeof useAgentStream> | null = null
function getStream(): ReturnType<typeof useAgentStream> {
  if (!sharedStream) sharedStream = useAgentStream()
  return sharedStream
}

export function useSideStory() {
  const stream = getStream()

  async function proposeCandidates(kind: SideStoryKind, divergeSegmentId?: string): Promise<SideStoryCandidateSet | null> {
    if (generating.value) {
      progress.value = BUSY_MESSAGE
      return null
    }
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

  /**
   * @param title 番外名。选候选时传候选自己的 name——不传就只能从 direction 截，
   *              而 direction 是「名：premise（hook）」的长描述，书架和导出前缀会变成一长串。
   */
  async function writeSideStory(
    kind: SideStoryKind,
    direction: string,
    opts: { title?: string; divergeSegmentId?: string } = {}
  ): Promise<PersistedSideStory | null> {
    if (generating.value) {
      progress.value = BUSY_MESSAGE
      return null
    }
    const divergeSegmentId = opts.divergeSegmentId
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
      // if 线要从分歧点接着走，所以给它锚点；补白不给（ctx.anchorChapter 对补白恒为 null）
      let lastContent = ctx.anchorChapter?.content || ''
      let lastLabel = '正文分歧点章节结尾'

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
          : '【本篇第一章，不接续正文结尾，请按本章梗概自然起笔】'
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
        const writeOnce = async (extraDirective?: string) => {
          stream.reset()
          const result = await stream.invokeStream('Chronicler', {
            system: chroniclerSystemMsg,
            messages: [{ role: 'user', content: extraDirective ? `${userMsg}\n\n${extraDirective}` : userMsg }],
            temperature: 0.85
          }, 600_000)
          if (!result.success) throw new Error(result.error || '史官调用失败')
          const tail = extractChapterTail(filterThinkingContent(result.content))
          const fixedBody = fixParagraphStyle(tail.body).fixed
          if (!fixedBody || countProseCharacters(fixedBody) < 200) {
            throw new Error(`史官输出过短（${countProseCharacters(fixedBody)} 字），疑似失败`)
          }
          return {
            body: fixedBody,
            summary: tail.summary || `结尾定格：${fixedBody.slice(-100).replace(/\s+/g, ' ')}`
          }
        }
        try {
          let draft = await writeOnce()
          // ★ 审计 P2：字数区间原来只写进 prompt、程序端只拦 <200 字。
          // 本项目反复验证过 prompt 层约束字数无效，主管线早有硬闸；
          // 番外只有 2-3 章，单章写飞的代价更大。区间外返工一次，取更接近区间的稿。
          if (!inWordRange(countProseCharacters(draft.body), min, max)) {
            const before = countProseCharacters(draft.body)
            progress.value = `第 ${chapterIndex}/${total} 章字数 ${before}（区间 ${min}-${max}），返工一次`
            try {
              const retry = await writeOnce(buildWordCountDirective(before, { min, max }))
              if (pickCloserToTarget(before, countProseCharacters(retry.body), { min, max }) === 'candidate') {
                draft = retry
              }
            } catch { /* 返工失败就沿用原稿，不因为字数把整篇番外毙掉 */ }
          }
          body = draft.body
          summary = draft.summary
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
          const contextLabel = kind === 'fill' ? '已完本正文原文' : '分歧点之前的正文原文'
          // 喂原文而不是一行梗概：「老莫说纸烧了 / 后文说藏在档案室」这类矛盾根本不在
          // 一行摘要的可引证范围内，只给摘要的校雠闸是有形无力的。全书塞不下，就按相关性
          // 挑出与本章最相关的若干章原文（buildAuditSourceText），逐章各挑各的——
          // 顺带也就不会每章重发同一份巨量文本。
          const auditSource = buildAuditSourceText(
            ctx.auditSourceChapters,
            `${direction}\n${outlineChapter.summary}\n${body}`
          )
          // 正文管线的 buildConsistencyAuditSystemPrompt 明写"只审本章内部"，直接复用会让
          // 跨文本对账变成哑闸（数据喂了，system prompt 却让模型对它视而不见）。
          const auditUserPrompt = [
            `【${contextLabel}（quoteB 必须逐字引自这里，不许转述或编造）】\n${auditSource}`,
            `【待审番外正文（quoteA 必须逐字引自这里）】\n${body}`,
            '请输出一致性审计 JSON。'
          ].join('\n\n')
          const auditResult = await stream.invokeStream('Auditor_Prime', {
            system: buildSideStoryConsistencySystemPrompt(kind),
            messages: [{ role: 'user', content: auditUserPrompt }],
            temperature: 0.1
          }, 120_000)
          if (!auditResult.success) throw new Error(auditResult.error || '一致性审计调用失败')
          const raw = extractJsonFromText(filterThinkingContent(auditResult.content))
          // 两句引证分居两侧分开校验：合成一份文本校验会开出假阳性通道（两句都取自番外
          // 自己也能过），而喂出去的是哪一份、校验就拿哪一份，不能校验一份发送另一份。
          const parsed = parseCrossTextConsistencyAudit(raw, body, auditSource)
          consistencyAudits.push(parsed
            ? { chapterIndex, status: 'verified', issues: parsed.issues }
            // 结构坏或引证对不上 → 这一章"未能核验"，不是"核验通过"。
            // 把审计失败记成 ok:true 是强假阴性：抓不到与没问题被混成同一个读数。
            : { chapterIndex, status: 'unverified', issues: [], note: '审计输出结构坏或引证对不上原文' })
        } catch (error) {
          consistencyAudits.push({
            chapterIndex, status: 'unverified', issues: [],
            note: `校雠官调用失败：${error instanceof Error ? error.message : String(error)}`
          })
        }
      }

      progress.value = '正在落盘'
      const finalStory: PersistedSideStory = {
        id: `side_${Date.now()}`,
        kind,
        // 选候选时用候选自己的 name；作者自写方向时才从方向截前若干字
        title: (opts.title || '').trim() || deriveSideStoryTitle(direction),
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
      const entry = toSideStoryIndexEntry(finalStory)
      // 读—改—写按文件串行：并发生成两篇番外时后写的会把先写的门牌吞掉，
      // 而 list_shared_dirs 列不出文件，被吞掉的那篇就成了永久不可见的孤儿。
      await withSharedFileLock(indexPath, async () => {
        let indexList: SideStoryIndexEntry[] = []
        try {
          const raw = await readSharedFile(indexPath)
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) indexList = parsed
        } catch { /* 索引不存在或损坏：当空列表重建，不阻断已经写好的番外文件 */ }
        await writeSharedFile(indexPath, JSON.stringify(upsertSideStoryEntry(indexList, entry), null, 2))
      })
      await attachToLibraryIndex(bookId, entry)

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

  /**
   * 扫目录补回索引里缺的番外（审计 P2）。
   *
   * 番外靠 sidestories/index.json 当门牌。索引写失败、或被并发覆盖，
   * 正文文件就成了**永久不可见的孤儿**——界面上再也找不回来。
   * 现在启动列表时扫一遍目录：文件在、索引里没有，就读回来补上门牌。
   * 只补不删：索引里有而文件没了的条目保留原样，那是另一类问题，不在这儿悄悄处理。
   */
  async function recoverOrphanSideStories(
    bookId: string,
    indexed: SideStoryIndexEntry[]
  ): Promise<SideStoryIndexEntry[]> {
    let files: string[] = []
    try { files = await listSharedFiles(`books/${bookId}/sidestories`) } catch { return indexed }
    const known = new Set(indexed.map(e => e.id))
    const orphanIds = files
      .filter(name => name.endsWith('.json') && name !== 'index.json')
      .map(name => name.slice(0, -'.json'.length))
      .filter(id => !known.has(id))
    if (!orphanIds.length) return indexed

    let recovered = indexed
    for (const id of orphanIds) {
      try {
        const story = JSON.parse(await readSharedFile(sideStoryPath(bookId, id))) as PersistedSideStory
        if (!story?.id || !Array.isArray(story.chapters)) continue
        recovered = upsertSideStoryEntry(recovered, toSideStoryIndexEntry(story))
      } catch { /* 单个文件坏了跳过，不拖垮整次恢复 */ }
    }
    if (recovered !== indexed) {
      progress.value = `发现 ${orphanIds.length} 篇索引里缺失的番外，已补回门牌`
      await withSharedFileLock(sideStoryIndexPath(bookId), () =>
        writeSharedFile(sideStoryIndexPath(bookId), JSON.stringify(recovered, null, 2)))
    }
    return recovered
  }

  async function loadSideStories(): Promise<SideStoryIndexEntry[]> {
    try {
      const bookId = currentBookLibraryId()
      if (!bookId) {
        progress.value = '未找到当前书'
        return []
      }
      let indexed: SideStoryIndexEntry[] = []
      try {
        const parsed = JSON.parse(await readSharedFile(sideStoryIndexPath(bookId)))
        if (Array.isArray(parsed)) indexed = parsed as SideStoryIndexEntry[]
      } catch { /* 索引不存在或损坏：下面靠扫目录兜底 */ }
      return await recoverOrphanSideStories(bookId, indexed)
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
