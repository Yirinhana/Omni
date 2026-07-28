// 自动模式（B 方案核心）：一句话 → 后台跑完整管线 → 完整小说。
//
// 与"精控"模式（走 剧本→演绎→出版→精修 四工厂）不同，自动模式跳过演绎
// 工厂，走两级管线：Architect(大纲) → Chronicler(逐章)。演绎工厂保留给
// 需要角色互演/剧情推演的高级场景。
//
// 状态存 `auto_novel_state.json`，任意时刻关闭应用/切页都能续跑。

import { ref, computed, readonly } from 'vue'
import { installBookFileMapping, setCurrentBookId, getCurrentBookId, migrateFlatStateToBook, resolveBookFileFor } from '@/utils/bookPaths'
import { createConcurrencyGate, MAX_CONCURRENT_WRITERS, type ConcurrencyToken } from '@/utils/pipelineConcurrency'
import { withSharedFileLock } from '@/utils/sharedFileLock'
import { inWordRange, pickCloserToTarget } from '@/utils/wordCountGate'
import { pickResumeBook, type ResumeCandidate } from '@/utils/resumeBook'

// G8 期1：按书分文件（books/<bookId>/ 承载管线私有状态；全局资产不动）
installBookFileMapping()
import { getVersion } from '@tauri-apps/api/app'
import { useAgentStream } from './useAgentStream'
import { escapeControlCharsInJsonStrings } from '@/utils/agentActions'
import { salvageCanonSections } from '@/utils/canonSalvage'
import { repairUnescapedQuotesInJson } from '@/utils/jsonRepair'
import { buildElementExtractSystemPrompt, buildElementExtractUserPrompt, buildTuningSystemPrompt, buildTuningUserPrompt, formatTuningForPrompt } from '@/prompts/agents/tuning'
import { buildArenaSystemPrompt, buildArenaUserPrompt } from '@/prompts/agents/arena'
import { coerceArenaResult, formatArenaForLog, type ArenaCandidate, type ArenaResult } from '@/utils/arena'
import { coerceTuningDoc, checkTuningDoc, type TuningDoc } from '@/utils/tuning'
import { readSharedFile as ipcReadSharedFile, writeSharedFile as ipcWriteSharedFile, listSharedDirs } from '@/api/ipc'
import { buildArchitectSystemPrompt, buildArchitectUserPrompt } from '@/prompts/agents/seed'
import { buildChroniclerSystemMsg, type MarketStyle } from '@/prompts/agents/chronicler'
import { useFactoryConfigStore } from '@/stores/factoryConfig'
import { buildWorldbuilderSystemPrompt, buildWorldbuilderUserPrompt } from '@/prompts/agents/worldbuilder'
import {
  buildVolumeArchitectSystemPrompt,
  buildVolumeArchitectUserPrompt,
  buildVolumeChapterExpansionSystemPrompt,
  buildVolumeChapterExpansionUserPrompt,
  buildArchivistSystemPrompt,
  buildArchivistUserPrompt,
  formatWorldStateForPrompt
} from '@/prompts/agents/longform'
import { filterThinkingContent } from '@/utils/productionParsers'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import { isTruncatedJson, assertCanonGrounded } from '@/utils/canonFromProse'
import { repairUnmatchedBracketsInJson } from '@/utils/jsonBracketRepair'
import { repairStrayCloserInJson } from '@/utils/jsonStrayCloser'
import { buildStructorSystemPrompt, buildStructorUserPrompt, type StructorSegment } from '@/prompts/agents/structor'
import { buildPackagerSystemPrompt, buildPackagerUserPrompt } from '@/prompts/agents/packager'
import { resolveNovelMode, assertOutlineCoverage, clampActsToTarget, shouldGateAfterChapter } from '@/utils/autoNovelGuards'
import { planApprovalModeSwitch, resolveAutoReleaseAction, type ApprovalGates } from '@/utils/approvalMode'
import { planExpansionBatches, mergeExpandedBatches } from '@/utils/volumeExpansionBatch'
import { mergeCanonPatch } from '@/utils/canonPatch'
import { pickCleanerDraft } from '@/utils/repairAcceptance'
import { createBestDraftTracker } from '@/utils/bestDraftTracker'
import { summarizeVerification, qualityRank, type VerificationSummary } from '@/utils/draftQuality'
import { pickPlantChapter, MAX_PLANTS_PER_VOLUME } from '@/utils/plantMissedIntersection'
import { createPersistGuard } from '@/utils/persistGuard'
import { resolveOutputBudget, type BudgetTier } from '@/utils/modelOutputBudget'
import { mergeAuditFindings, buildMergedDirective, type AuditFinding } from '@/utils/mergedRework'
import { normalizeForeshadowPlanOrder, normalizeSegmentRef } from '@/utils/foreshadowPlanOrder'
import { WRITING_METHODS_FILE, parseWritingMethods, formatMethodsForPrompt, DEFAULT_WRITING_METHODS, type WritingMethod } from '@/utils/writingMethods'
import { isSnapshotDue, buildSnapshot, appendSnapshot, pickRecentSnapshots, formatSnapshotsForPrompt, type StateSnapshot } from '@/utils/stateSnapshot'
import { findContrastFrames, stripContrastFrames } from '@/utils/aiTell'
import { analyzeProseRhythm } from '@/utils/proseRhythm'
import { assessChapterSurfaceQuality, countProseCharacters, findOpeningDuplicate } from '@/utils/chapterSurfaceQuality'
import { buildHiddenLineBlock, buildMysteryRevealPlan, findEarlyLeaks, parseRevealVolume } from '@/utils/hiddenLine'
import { buildMotivationBlock } from '@/utils/motivationCard'
import { checkExactVolumeConstraints, checkVolumeGuardrails } from '@/utils/volumeGuards'
import { checkChapterPace } from '@/utils/chapterPaceCheck'
import { checkBeatWordDeviation, checkInfoDensity, checkChapterHook } from '@/utils/chapterGates'
import { normalizeBeatBudget } from '@/utils/beatBudget'
import { checkSentenceRhythm, needsRhythmRework, buildRhythmDirective, analyzeSentenceRhythm, rhythmScore } from '@/utils/sentenceRhythm'
import {
  parseGrillAssessment,
  runGrillLoop,
  type GrillAssessment,
  type AuthorDecision,
  type GrillIssue,
  type GrillLoopResult,
  type GrillScope,
  type GrillStopReason
} from '@/utils/grillLoop'
import {
  fingerprintDecisionArtifact,
  hasPendingAuthorDecisions,
  resolveDecisionGate,
  type DecisionResolution,
  type DecisionResolutionMode
} from '@/utils/grillDecisions'
import {
  SKILL_REPORT_INDEX_FILE,
  attachSkillRegressionAlerts,
  buildSkillReport,
  createSkillTelemetry,
  normalizeSkillTelemetry,
  parseSkillReportIndex,
  recordProgramGate,
  toSkillReportIndexEntry,
  upsertSkillReportIndex,
  type ProgramGateName,
  type SkillReport,
  type SkillReportIndexEntry,
  type SkillTelemetry
} from '@/utils/skillReport'
import {
  createEmptyCanon, emptyMotivation, formatCardsForPrompt, formatStatusForPrompt,
  findCard, upsertRoster, shouldPromote, stripBibleCharacterSection,
  coerceCardEngine, coerceStoryEngine,
  type StoryCanon, type StoryStatus, type CanonCard
} from '@/utils/storyCanon'
import { correctChapterAgainstCanon } from '@/utils/canonGuard'
import { checkRelationConsistency } from '@/utils/canonRelations'
import { checkPlotLines, checkStoryEngine, checkCharacterEngines, segmentsForChapter, buildDarkSlice, findMaskLeaks, safeForeshadowPlansForWriting } from '@/utils/plotLines'
import {
  buildVolumeAuditEvidence,
  mergeIntersectionLedger,
  parseVolumePlotAudit,
  plannedIntersectionsForVolume,
  removeVolumeAuditArtifacts,
  shouldRetryVolumeAudit,
  toIntersectionLedgerEntries,
  type ParsedVolumePlotAudit,
  type PlotIntersectionLedgerEntry,
  type VolumePlotLineAudit
} from '@/utils/plotIntersectionAudit'
import { buildMotivationAuditSystemPrompt, buildMotivationAuditUserPrompt } from '@/prompts/agents/motivationAudit'
import { buildEmotionAuditSystemPrompt, buildEmotionAuditUserPrompt } from '@/prompts/agents/emotionAudit'
import { parseEmotionAudit, explainEmotionAuditFailure, undeliveredBeats, satisfactionTally, type EmotionAuditResult } from '@/utils/emotionAuditResult'
import { buildConsistencyAuditSystemPrompt, buildConsistencyAuditUserPrompt } from '@/prompts/agents/consistencyAudit'
import { parseConsistencyAudit, blockingConsistencyIssues, buildConsistencyAuditRecord, type ConsistencyAuditResult, type ConsistencyAuditRecord } from '@/utils/consistencyAuditResult'
import { checkEmotionFlatlines } from '@/utils/emotionPacing'
import { fixParagraphStyle } from '@/utils/paragraphStyle'
import { scanInstructionPollution, collectCanonTerms } from '@/utils/instructionPollution'
import { buildStyleExemplarBlock } from '@/runtime/spike/styleExemplar'
import { mergeFragmentedParagraphs, fragmentationStats, capEmDashes } from '@/utils/paragraphMerger'
import {
  blockingMotivationIssues,
  motivationIssueScore,
  parseMotivationAudit,
  type MotivationAuditResult
} from '@/utils/motivationAuditResult'
import { formatPlotLinesForPrompt } from '@/utils/storyCanon'
import { normalizeCanonPlotDensity, resolveVolumeCount } from '@/utils/canonPlotDensity'
import { coerceActions, appendActions, recentActionsFor, formatActionsForPrompt, type ChapterAction } from '@/utils/actionLog'
import { createViewpoint, applicableViewpoints, formatViewpointsForPrompt, consumeChapterViewpointsById, type Viewpoint } from '@/utils/viewpoints'
import {
  FORESHADOW_FILE,
  activateForeshadowPlans,
  formatForeshadowsForPrompt,
  syncForeshadowPlan,
  type ForeshadowEntry,
  type ForeshadowStore,
  type ForeshadowPromptPosition
} from '@/utils/foreshadow'
import {
  buildCanonSystemPrompt, buildCanonUserPrompt,
  buildCanonReviewSystemPrompt, buildCanonReviewUserPrompt,
  buildPromoteCardSystemPrompt, buildPromoteCardUserPrompt,
  buildCanonCoreSystemPrompt, buildCanonCoreUserPrompt, buildCanonDarkSystemPrompt, buildCanonDarkUserPrompt,
  buildCanonPatchSystemPrompt, buildCanonPatchUserPrompt,
  buildVolumeCanonSystemPrompt, buildVolumeCanonUserPrompt
} from '@/prompts/agents/canon'
import {
  buildGrillCanonSystemPrompt, buildGrillCanonUserPrompt,
  buildGrillOutlineSystemPrompt, buildGrillOutlineUserPrompt, buildGrillCanonLiteSystemPrompt } from '@/prompts/agents/griller'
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
export const CANON_FILE = 'story_canon.json'
export const STATUS_FILE = 'story_status.json'
export const ACTIONS_FILE = 'story_actions.json'
export const LIBRARY_INDEX_FILE = 'library_index.json'
export const AUTHORED_SETTING_FILE = 'authored_setting.md'
export const BOOK_META_FILE = 'book_meta.json'

export interface BookMeta { blurb: string; titles: string[]; tags: string[]; updatedAt: string }

export interface AutoNovelSeed {
  seedSentence: string
  title?: string
  genre: string
  tone: string
  themes: string[]
  targetChapters: number
  targetWordsPerChapter: number
  /** 用户明确指定时才存在；卷纲不得改变。 */
  targetVolumes?: number
  /** 用户明确指定的逐卷章数；存在时每一项都是硬约束。 */
  volumeChapterTargets?: number[]
  marketStyle?: MarketStyle   // 番茄爆款 / 通用网文 / 自由发挥，默认番茄
}

export type AutoPhase =
  | 'idle'
  | 'building-arena'      // ★ G13：创意竞技场（定调之前先发散竞争主方向）
  | 'awaiting-arena-choice' // ★ G13：竞技场决赛出稿，等公子/砚秋选主方向
  | 'building-tuning'     // ★ G7.5：定调追问层（圣经之前先定调）
  | 'building-world'      // ★ 无 bible 时先跑世界构建师
  | 'building-canon'      // ★ 前置定稿故事 canon（家谱/角色/动机/反派计划）
  | 'awaiting-canon-review' // ★ 评审闸门：等用户过目 canon
  | 'awaiting-volume-review' // ★ 卷间停靠：本卷写完等用户检阅
  | 'awaiting-bible-review'   // ★ 逐步审批：设定圣经出稿等用户过目
  | 'awaiting-outline-review' // ★ 逐步审批：大纲/卷纲出稿等用户过目
  | 'awaiting-chapter-review' // ★ 逐章停靠（chapterReview 开关打开时，每章写完等用户放行）
  | 'awaiting-chapter-outline-review' // ★ 章纲停靠（G14 第三项：章纲展开后停，让"只出章纲不写正文"可行）
  | 'awaiting-agent-step'   // ★ 砚秋驾驶模式：大方向工件（圣经/canon/大纲）出稿，等她 advance_pipeline
  | 'planning-outline'    // 短篇：flat outline；长篇：卷纲
  | 'expanding-volume'    // ★ 长篇专用：展开当前卷的章纲
  | 'writing-chapters'
  | 'completed'
  | 'error'
  | 'insufficient-balance' // ★ 余额/额度耗尽：可断点续跑
  | 'paused'

/**
 * 把 LLM 报错分类。
 * 'insufficient-balance' 是特殊的可恢复错误：不重试、不 mark chapter error、
 * 直接暂停整条管线让用户去充钱，回来点"继续"就能续跑。
 */
export function classifyErrorKind(msg: string): 'insufficient-balance' | 'auth' | 'overloaded' | 'other' {
  const s = (msg || '').toLowerCase()
  // DeepSeek / OpenAI / MiniMax 常见余额相关关键词
  if (s.includes('insufficient_balance') || s.includes('insufficient balance')) return 'insufficient-balance'
  if (s.includes('quota_exceeded') || s.includes('quota exceeded')) return 'insufficient-balance'
  if (s.includes('exceeded your current quota') || s.includes('billing')) return 'insufficient-balance'
  if (s.includes('402')) return 'insufficient-balance'
  if (s.includes('账户余额') || s.includes('余额不足') || s.includes('额度不足')) return 'insufficient-balance'
  if (s.includes('subscription') && (s.includes('expired') || s.includes('过期'))) return 'insufficient-balance'
  // 认证问题（key 不对）—— 不是余额，也不该继续重试
  if (s.includes('401') || s.includes('unauthorized') || s.includes('invalid_api_key') || s.includes('invalid api key')) return 'auth'
  // 临时性过载/限流（v33 实证：529 overloaded 两连挂直接杀书）——值得退避重试
  if (s.includes('overloaded') || s.includes('529') || s.includes('429') || s.includes('rate_limit') || s.includes('负载较高') || s.includes('负载高')) return 'overloaded'
  return 'other'
}

// 长篇路径：卷 → 章
export type VolumePace = 'fast' | 'slow' | 'mixed'
export interface LongVolume {
  number: number
  title: string
  chapters_target: number
  opening: string
  midpoint: string
  climax: string
  hook_to_next: string
  /** 本卷暗线任务（埋哪条伏笔/揭哪层谜/为终局铺垫什么）——结局反推架构的暗线层 */
  hiddenBeat?: string
  /** 本卷弧状态（明线）：本卷结束时主角走到哪一步（获得/失去/真相进度/关系变化）；第N卷开篇=第N-1卷弧状态 */
  arcState?: string
  /** 本卷节奏标注：fast=冲突密推进快 / slow=蓄势氛围 / mixed=张弛交替 */
  pace?: VolumePace
  /** 本卷不可逆变量（地位/关系/能力/真相四选一）——防中段塌陷铁律 */
  irreversible?: string
  /** 本卷覆盖的明线弧段 id（明暗线期 2：卷纲按弧段划界） */
  segments?: string[]
  key_characters: string[]
  key_conflicts: string[]
  chapters?: AutoOutlineChapter[]   // 未展开时为 undefined
}

/** 超过此章数走长篇路径（两级大纲 + 世界状态 + 渐进式上下文） */
/** 情绪核销漏几拍才触发定向返工：漏 1 拍不折腾，漏 2 拍以上说明这章情绪设计没落地 */
const EMOTION_REWORK_THRESHOLD = 2

/** 章级审计的输出预算。v48 落盘诊断：2048 被推演吃光、JSON 未吐即截断，
 *  校雠官降级 3/22（v46 是 7/21）全是这一种死法。留足推演 + 紧凑 JSON 的余量。 */
const AUDIT_MAX_TOKENS = 8192  // 保留作兜底；实际调用改走 budgetFor('audit', role)

export const LONG_FORM_THRESHOLD = (() => {
  // dev 冒烟专用：8 章 mini 长篇也能走卷纲/档案师全链路
  if (import.meta.env.DEV) {
    const override = Number(localStorage.getItem('omni.dev.longformThreshold'))
    if (Number.isFinite(override) && override >= 3) return override
  }
  // 0 = 全部书都走"长篇"管线：三层反推（终局反推 canon→卷弧状态→章双边冲突卡）+ 节奏带是
  // 剧情质量的强制流程，不分长短（公子定调：什么模式都必须这么推，否则剧情质量不过关）。
  // 短篇 acts 路径保留不再被选中。
  return 0
})()

export interface AutoNovelChapter {
  index: number
  title: string
  content: string
  summary: string
  wordCount: number
  writtenAt: string
  previousContent?: string   // 上一版正文（重写/手改前的旧稿），供撤销/恢复
}

export type ChapterPace = 'fast' | 'slow' | 'breath'
export interface AutoOutlineChapter {
  number: number
  title: string
  summary: string
  hook: string
  cool_point: string
  /** 本章双边冲突卡：冲突双方各想要什么（各一句）；没有双边卡的章不许排进章纲 */
  conflictSides?: { a: string; b: string }
  /** 本章节奏标签：fast=快章 / slow=慢章 / breath=换气章（大战后沉淀过渡） */
  pace?: ChapterPace
  /** 本章暗线切片（程序从暗线书切出：表面+露头形式+读者可见侧；truth/readerBlind 永不进） */
  darkSlice?: string
  /** 本章节拍表（G7.6：3-5 拍，情绪+功能+预估字数+爽点类型——章内节奏的载体） */
  beats?: Array<{ emotion: string; function: string; estWords: number; satisfactionType?: string }>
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

export interface GrillGateReport {
  scope: GrillScope
  converged: boolean
  exhausted: boolean
  rounds: number
  repairs: number
  maxRounds: number
  stopReason: GrillStopReason
  unresolvedHigh: number
  unresolvedTotal: number
  latestIssues: GrillIssue[]
  /** 首轮问题原文（截断保存）：闭环率靠它与末轮配对，光有计数算不出闭环 */
  firstRoundIssues?: string[]
  findingsByRound: number[]
  revisionSummaries: string[]
  /** 只含四类作者不可替代的根本取舍；平台调性已在解析层过滤。 */
  authorDecisions?: AuthorDecision[]
  /** 质量门结束时工件指纹；“按我的版本”必须检测到真实变化。 */
  artifactFingerprint?: string
  decisionResolution?: DecisionResolution
  updatedAt: string
}

export interface AutoNovelState {
  phase: AutoPhase
  progress: number
  currentChapter: number
  totalChapters: number
  startedAt: string
  completedAt?: string
  seed: AutoNovelSeed | null
  outline: AutoOutline | null   // 短篇 / flat 视图；长篇也会 flatten 到这里给 UI
  chapters: AutoNovelChapter[]
  errors: string[]
  lastLogLines: string[]
  costEstimate: number
  lastError?: string
  chapterDurationsMs: number[]
  autoBuildBible: boolean
  retriesPerChapter: number
  // ★ 长篇专用字段
  mode: 'short' | 'long'
  volumes: LongVolume[]
  currentVolumeIndex: number
  worldState: unknown | null   // 档案师维护，JSON 对象
  // ★ 故事 canon（权威事实层）
  /** 定调文档（G7.5：全书不可推翻的创作锚，圣经/canon 之前定稿） */
  tuning: TuningDoc | null
  /** G13 创意竞技场：决赛三方向+推荐下标+选定下标（-1=未选），定调层的方向锚 */
  arena: { finalists: ArenaCandidate[]; recommended: number; chosenIndex: number; rationale: string } | null
  /** G7.7 期2：各卷暗线滚动补充（coreCanon 骨架 + 每卷开写前滚动生成） */
  volumeCanons: Record<number, { darkLineAdditions: any[]; foreshadowPlan: any[] }>
  canon: StoryCanon | null
  canonStatus: StoryStatus   // 角色状态（位置/存亡），人物状态唯一来源（洞5）
  canonActions: ChapterAction[]   // 行动逻辑表（批二）：每章重要行动流水，镜像到 story_actions.json
  /** 路径假释台账：卷间对账时的卷纲改道记录（终点不动，路线可改，改道留痕） */
  arcRevisions: Array<{ volumeNumber: number; at: string; instruction: string; prevArcState?: string; newArcState?: string }>
  viewpoints: Viewpoint[]   // 小观点注入：软约束，随作用范围进 prompt，全留痕
  reviewCanon: boolean   // 起手表单开关：写正文前先看故事圣经
  approvalMode: 'step' | 'auto' | 'discuss'   // 权限模式：step=逐步审批(圣经/大纲停靠), auto=完全访问全自动, discuss=只读讨论(她只聊不动手，gate 视同 step)
  volumeReview: boolean   // 卷间停靠检阅开关，agent 模式默认开
  chapterReview: boolean  // 逐章停靠检阅开关：默认关（自主写作=连续写，用户随时插话返工，见交接文档 §5.5）
  chapterOutlineReview: boolean  // 章纲停靠开关：默认关；开了以后每卷章纲展开完就停，正文不动
  /** 滚动状态快照（每 5 章一格）：给史官有界的长程记忆，百万字时第 200 章不再完全失忆 */
  stateSnapshots: StateSnapshot[]
  /** 进完全访问前备份的三个停靠开关；切回逐步审批时按它恢复（G14 bug ②）。 */
  stepGates?: ApprovalGates
  driver: 'pipeline' | 'agent'  // 驾驶模式：pipeline=管线自动跑到底；agent=大方向工件出稿即停，等砚秋 advance_pipeline（她才是引擎）
  endingConditions: Array<{ text: string; met: boolean; metAtChapter?: number }>   // 终局条件账本（漏洞1）：canon 定稿时从 conditionList 初始化，每卷收尾由 Auditor 核销
  /** 卷间明暗线交汇核销台账；只存交汇 key 与正文证据，不持久化 truth/readerBlind。 */
  plotIntersectionLedger: PlotIntersectionLedgerEntry[]
  /** 每卷交汇露头/漏埋/提前揭遮的汇总，供砚秋卷报告直接读取。 */
  volumePlotLineAudits: VolumePlotLineAudit[]
  /** 章级情绪落点核销汇总（G7.6 期2）：爽点声明/落地数与未兑现拍，供卷报直接读取。 */
  emotionAudits: Array<{ chapterIndex: number; volumeNumber: number; declared: number; delivered: number; missedBeats: string[]; flatlines: number }>
  /** 章级一致性审计留档（v46 教训：只进技能报告聚合数字，事后无法把 finding 与正文配对判误报） */
  consistencyAudits: ConsistencyAuditRecord[]
  /** 拷问质量门报告：持久化供主界面、里程碑与后续技能效果报告读取。 */
  grillReports: Partial<Record<GrillScope, GrillGateReport>>
  /** 技能效果运行时计数。只存次数，不存隐藏真相文本。 */
  skillTelemetry: SkillTelemetry
  /** 完本后生成的技能报告摘要数据；完整报告另存 books/<id>/skill_report.json。 */
  skillReport: SkillReport | null
  skillReportFile?: string
  completionArchiveStatus?: 'archived' | 'failed'
  /** 已执行 checkPlotLines/伏笔同步的 canon 规划字段指纹，避免续跑重复计数。 */
  canonPlanningFingerprint?: string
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
    retriesPerChapter: 3,
    mode: 'short',
    volumes: [],
    currentVolumeIndex: 0,
    worldState: null,
    tuning: null,
    arena: null,
    volumeCanons: {},
    canon: null,
    canonStatus: {},
    canonActions: [],
    arcRevisions: [],
    viewpoints: [],
    reviewCanon: false,
    approvalMode: 'step',
    volumeReview: false,
    chapterReview: false,
    driver: 'pipeline',
    endingConditions: [],
    plotIntersectionLedger: [],
    volumePlotLineAudits: [],
    emotionAudits: [],
    consistencyAudits: [],
    chapterOutlineReview: false,
    stateSnapshots: [],
    grillReports: {},
    skillTelemetry: createSkillTelemetry(),
    skillReport: null,
  }
}

/**
 * G8 期3：一本书一个管线实例。
 *
 * 以前这里是模块级单例（state/running/runSeq/streamClient 全局一份），
 * 所以"多书并行"在架构上根本不可能——第二本书起手就把第一本的状态覆盖了。
 * 现在把全部可变态与闭包函数关进这个工厂：每本书拿到自己的一套，互不相干。
 *
 * 函数体一个字都没改——它们本来就靠闭包读 state，搬进工厂后闭包指向的是
 * 本实例的 state。改的只是"这份 state 属于谁"。
 */
function createPipeline(initialBookId: string | null = null) {
  /** 本实例绑定的书 id。落盘路径按它显式解析，**不读全局当前书**——
   *  全局那个是模块级可变量，两条管线同时跑会互相写对方的目录。 */
  let instanceBookId: string | null = initialBookId
  /** 本实例持有的并发令牌（写正文期间占用，离场必还） */
  let writerToken: ConcurrencyToken | null = null
  /** 本实例的文件路径解析（管线私有状态文件 → books/<id>/；其余原样） */
  const bookFile = (name: string) => resolveBookFileFor(instanceBookId, name)
  // 本实例的读写：管线私有状态文件一律落本书目录。
  // 用同名薄壳遮蔽模块导入，实例内 45 处调用点无需改动——**并发时各写各的**，
  // 不再依赖 ipc 那个"谁最后 setCurrentBookId 谁赢"的全局映射。
  const readSharedFile = (name: string) => ipcReadSharedFile(bookFile(name))
  const writeSharedFile = (name: string, content: string) => ipcWriteSharedFile(bookFile(name), content)

const state = ref<AutoNovelState>(createInitialState())
const running = ref(false)  // 必须响应式：canStart/canResume 依赖它，普通变量不触发重算（黑盒实测按钮灰死的真凶）
let pauseRequested = false
let cancelRequested = false
// 用户是否为"即将开写的这本书"刚定过稿（author_setting）。start() 据此决定用 authored 模式，
// 还是清掉上一本残留的 authored 设定——避免新书顶着旧书的世界观/canon 写（跨书污染）。
let authoredPending = false
// 管线世代号：黑盒实测发现"章节流式生成中回滚"会让旧管线卡死在某个 await 上，
// running 永不释放。世代号让 reset 能强制作废旧管线：僵尸醒来后所有写入点
// 都会发现自己过期，静默退出，不会污染新一轮的状态。
let runSeq = 0
/** 供应商过载（529/429）的整线退避预算。v50 实测：定调层一次 529 直接杀书——
 *  卷展开早有 45s 退避续命，其余相位却没有，一次网络抖动就报废整本。 */
const MAX_OVERLOAD_RETRIES = 4
const OVERLOAD_BACKOFF_MS = 60_000
let overloadRetries = 0

// 单例 stream 客户端（收 SSE 事件），架构上等同 ChapterRenderer 里的用法
const streamClient = useAgentStream()

/** 故事 canon 注入块：拼进规划/写作 prompt，作为全书唯一权威事实。无 canon 返回空串。 */
function canonPromptBlock(relevantText?: string, forWriting = false): string {
  const canon = state.value.canon
  if (!canon) return ''
  // 相关性注入（洞4）：给了本章文本就只注入其中提到的角色卡，否则注入全部主次卡
  let relevantNames: string[] | undefined
  if (relevantText) {
    relevantNames = canon.cards
      .filter(c => relevantText.includes(c.name) || (c.aliases || []).some(a => relevantText.includes(a)))
      .map(c => c.name)
    if (relevantNames.length === 0) relevantNames = undefined
  }
  // forWriting=true（写正文）时剥掉反派真实计划：史官保持限知视角，不许看到反派底牌（E1）
  const cardsBlock = formatCardsForPrompt(canon, relevantNames, { includeVillainPlan: !forWriting })
  const statusBlock = formatStatusForPrompt(state.value.canonStatus || {})
  // 批二：相关角色最近行动（行为连续性，动机不得无故反转）
  const actNames = relevantNames || canon.cards.map(c => c.name)
  const actionsBlock = formatActionsForPrompt(recentActionsFor({ entries: state.value.canonActions || [] }, actNames, 6))
  return `\n【故事 CANON·人物唯一权威（优先级高于设定圣经/世界状态），禁止另造姓名/属性；不得写或规划"找/用已死角色"】\n${cardsBlock}\n${statusBlock ? statusBlock + '\n' : ''}${actionsBlock ? actionsBlock + '\n' : ''}`
}

/**
 * 全书收束导航（Phase 3 务实版）：卷章纲展开时注入进度/结局走向/已了结事件，
 * 治"假结局套娃"（结尾把已了结的冲突翻出来重打）与"循环重讲"。
 */
function convergenceBlock(volumes: LongVolume[], volumeIndex: number): string {
  const canon = state.value.canon
  const total = volumes.length
  const isFinal = volumeIndex === total - 1
  const parts: string[] = []
  parts.push(`本卷是第 ${volumeIndex + 1}/${total} 卷${isFinal ? '（最后一卷）' : ''}，全书已写 ${state.value.chapters.length} 章。`)
  if (canon?.endingDirection) parts.push(`结局走向（全书必须收束到此，不得偏离）：${canon.endingDirection}`)
  if (canon?.mysteries?.length) {
    const currentVolume = volumes[volumeIndex]?.number ?? volumeIndex + 1
    const schedule = canon.mysteries.map(m => {
      const revealVolume = parseRevealVolume(m.revealBy)
      return revealVolume !== null && revealVolume <= currentVolume
        ? `- ${m.question}｜本卷已到揭示窗口，可按既定答案推进：${m.answer}`
        : `- ${m.question}｜本卷未到揭示窗口（${m.revealBy || '后文'}），章纲只能放可见线索，禁止答案、结论或同义解释`
    })
    parts.push(`核心谜题揭示日程：\n${schedule.join('\n')}`)
  }
  const ws: any = state.value.worldState
  if (Array.isArray(ws?.resolved_foreshadowing) && ws.resolved_foreshadowing.length) {
    parts.push('已了结的事件/伏笔（禁止重讲、禁止把这些冲突翻出来再打一遍）：\n' + ws.resolved_foreshadowing.slice(-10).map((x: any) => `- ${x}`).join('\n'))
  }
  if (isFinal) {
    parts.push('【收束硬指令】最后一卷必须了结主线与主要伏笔、落到结局走向；禁止开新的重大伏笔；禁止假结局套娃（高潮之后不许再冒出更大的敌人重打一轮）。')
  } else {
    parts.push('【节奏硬指令】本卷必须让全书向结局走向实质推进一步；禁止重讲已了结的冲突。')
  }
  return `\n【全书收束导航】\n${parts.join('\n')}\n`
}

async function loadPersistedState() {
  // 管线活着时内存态是唯一真相：路由切回 /auto 触发的重载不能用盘上旧档
  // 盖掉它（否则 phase 被强降成 paused，UI 看起来像"一切换就暂停"）
  if (running.value) return
  // 开机恢复：本实例还没认书时，先从 books/ 里挑出该续的那本。
  // 期1 按书分目录后根目录那份 auto_novel_state.json 就不再刷新了——直接读它
  // 等于"关掉应用就丢当前书"，而"中途关应用要能续跑"是本项目最硬的承诺之一。
  if (!instanceBookId) {
    const resumeId = await pickResumeBookFromDisk()
    if (resumeId) {
      instanceBookId = resumeId
      setCurrentBookId(resumeId)
      focusBook(resumeId)
    }
  }
  try {
    const raw = await readSharedFile(AUTO_STATE_FILE)
    if (!raw || !raw.trim() || raw.trim() === '{}') return
    const parsed = JSON.parse(raw)
    // 上次跑到一半应用被关：进行中的 phase 降级为 paused，让 UI 显示"继续"。
    // 必须覆盖全部"进行中"阶段——漏一个就会重启后卡死在假进行中界面
    // （审计实锤：building-canon/expanding-volume 曾被漏掉）。
    // awaiting-*-review 系列（canon/volume/bible/outline/chapter）是合法停靠态，不降级。
    const runningPhases = ['building-tuning', 'building-world', 'building-canon', 'planning-outline', 'expanding-volume', 'writing-chapters']
    if (runningPhases.includes(parsed.phase)) {
      parsed.phase = 'paused'
    }
    state.value = {
      ...createInitialState(),
      ...parsed,
      chapters: Array.isArray(parsed.chapters)
        ? parsed.chapters.map((chapter: AutoNovelChapter) => ({
            ...chapter,
            wordCount: countProseCharacters(chapter?.content || '')
          }))
        : [],
      plotIntersectionLedger: Array.isArray(parsed.plotIntersectionLedger) ? parsed.plotIntersectionLedger : [],
      volumePlotLineAudits: Array.isArray(parsed.volumePlotLineAudits) ? parsed.volumePlotLineAudits : [],
      emotionAudits: Array.isArray(parsed.emotionAudits) ? parsed.emotionAudits : [],
      consistencyAudits: Array.isArray(parsed.consistencyAudits) ? parsed.consistencyAudits : [],
      chapterOutlineReview: parsed.chapterOutlineReview === true,
      stateSnapshots: Array.isArray(parsed.stateSnapshots) ? parsed.stateSnapshots : [],
      arena: parsed.arena && typeof parsed.arena === 'object' ? parsed.arena : null,
      grillReports: parsed.grillReports && typeof parsed.grillReports === 'object' ? parsed.grillReports : {},
      skillTelemetry: normalizeSkillTelemetry(parsed.skillTelemetry),
      skillReport: parsed.skillReport && typeof parsed.skillReport === 'object' ? parsed.skillReport : null
    }
  } catch {
    /* 首次使用没有文件是正常状态 */
  }
}

/** 扫 books/ 找出该续的那本（开机恢复用；读不到就当首次使用）。 */
async function pickResumeBookFromDisk(): Promise<string | null> {
  try {
    const dirs = await listSharedDirs('books')
    const candidates: ResumeCandidate[] = []
    for (const id of dirs) {
      try {
        const parsed = JSON.parse(await ipcReadSharedFile(`books/${id}/auto_novel_state.json`))
        candidates.push({
          bookId: id,
          updatedAt: parsed?.updatedAt || parsed?.startedAt || '',
          phase: parsed?.phase || 'unknown',
          chapters: Array.isArray(parsed?.chapters) ? parsed.chapters.length : 0,
          hasSeed: !!parsed?.seed
        })
      } catch { /* 没状态文件的目录跳过 */ }
    }
    return pickResumeBook(candidates)?.bookId ?? null
  } catch {
    return null   // 连 books/ 都没有 = 首次使用
  }
}

/**
 * 按「角色当前配的模型」解析输出预算（modelOutputBudget.ts 查表）。
 * 取代此前散落全仓的手写魔数——v49/v50 连着两轮死在"推演吃光预算"，就是抠门抠出来的。
 */
function budgetFor(tier: BudgetTier, role: string): number {
  try {
    const model = useFactoryConfigStore().config?.roles?.[role as never] as { model?: string } | undefined
    return resolveOutputBudget(tier, model?.model)
  } catch {
    return resolveOutputBudget(tier)
  }
}

const persistGuard = createPersistGuard()

/** 写法资产池（C-5）：进程内缓存，开书与每卷首章刷新一次即可，不必每章读盘。 */
let writingMethodsCache: WritingMethod[] = [...DEFAULT_WRITING_METHODS]

async function refreshWritingMethods(): Promise<void> {
  try {
    writingMethodsCache = parseWritingMethods(await readSharedFile(WRITING_METHODS_FILE))
  } catch {
    writingMethodsCache = [...DEFAULT_WRITING_METHODS]  // 没这文件就是出厂池
  }
}

/**
 * 状态落盘。两处瘦身（A2-1，实测 15 章书：缩进占 23.2%）：
 * ① 不再缩进美化——百万字规模下这是纯浪费，调试时用 python -m json.tool 看即可；
 * ② 内容与上次落盘一致就跳过（72 处调用里有相当一部分是无变化的连写）。
 * **刻意不做写入合并（debounce）**：那会牺牲「kill exe 后最多丢一章」的既有保证，
 * 省磁盘不该拿数据安全去换。
 */
async function persistState() {
  try {
    const serialized = JSON.stringify(state.value)
    if (!persistGuard.shouldWrite(serialized)) return
    await writeSharedFile(AUTO_STATE_FILE, serialized)
  } catch (e) {
    persistGuard.invalidate()  // 落盘失败：作废指纹，下次同样内容仍会重写
    console.error('[useAutoNovel] persist failed', e)
  }
}

/**
 * 把自动模式产出的章节镜像进 publishing_state.json，
 * 让阅读器 / 精修工厂 / 出版工厂 都能直接拿到这些章节。
 * 已有 publishing_state 时会覆盖，因为自动模式代表"新一部作品"。
 */
/** 当前书的书库 id：由 startedAt 派生，一本书从头到尾唯一（重复归档=更新同一条） */
function libraryIdOfCurrent(): string {
  return 'book_' + (state.value.startedAt || 'unknown').replace(/[:.\-TZ]/g, '').slice(0, 14)
}

/**
 * 对外唯一权威的"当前书 id"：未开书（无 startedAt）返回 null。
 * App.vue / AgentStudio / useAgentChat 一律用这个，不许再各自手抄公式
 * （手抄版曾在未开书时算出垃圾值 book_unknown，把会话绑死在幽灵项目上）。
 */
function currentBookLibraryId(): string | null {
  if (!state.value.startedAt) return null
  return libraryIdOfCurrent()
}

function buildPublishingPayload() {
  const outline = state.value.outline!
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
  return {
    libraryId: libraryIdOfCurrent(),
    chapters,
    foreshadowings: [],
    characterStates: {},
    plotArcs: [],
    chapterSummaries: chapters.map(c => c.summary).filter(Boolean),
    adversarialLog: [],
    outlineCoverage: 1,
    lastSavedAt: new Date().toISOString(),
    outlineDataSnapshot: {
      title: outline.title,
      premise: outline.premise,
      acts: outline.acts,
      rawContent: ''
    }
  }
}

async function mirrorToPublishingState() {
  if (!state.value.outline) return
  const publishingState = buildPublishingPayload()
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

/** 归档快照资产：圣经/故事圣经/世界状态原文，读失败各自置 null，不 throw（资产是锦上添花，不能挡住归档）。 */
async function readArchiveAssets(): Promise<{ bible: any; canon: any; worldState: any }> {
  async function readJsonOrNull(file: string): Promise<any> {
    try {
      const raw = await readSharedFile(file)
      if (!raw || !raw.trim() || raw.trim() === '{}') return null
      return JSON.parse(raw)
    } catch { return null }
  }
  const [bible, canon, worldState] = await Promise.all([
    readJsonOrNull('studio_bible.json'),
    readJsonOrNull('story_canon.json'),
    readJsonOrNull('world_state.json')
  ])
  return { bible, canon, worldState }
}

/**
 * 书库归档：把当前书快照存为 library_<id>.json 并登记进 library_index.json。
 * 同 id 重复归档 = 更新同一条（完本后补写章节再归档不会出现两本）。
 * 时机：①完本时 ②开新书/回滚覆盖 publishing_state 之前（兜底，防旧书从藏本消失）。
 */
async function archiveToLibrary(reason: string, completed = state.value.phase === 'completed'): Promise<boolean> {
  if (!state.value.outline || state.value.chapters.length === 0) return false
  const id = libraryIdOfCurrent()
  const assets = await readArchiveAssets()
  const payload = { ...buildPublishingPayload(), assets, skillReport: state.value.skillReport }
  const file = `library_${id}.json`
  try {
    await writeSharedFile(file, JSON.stringify(payload, null, 2))
    const totalWords = state.value.chapters.reduce((s, c) => s + (c.wordCount || 0), 0)
    // 进锁前取好：闭包里 TS 认不出外层已经做过的 null 窄化
    const bookTitle = state.value.outline.title
    const chapterCount = state.value.chapters.length
    // ★ 审计 P1-4：藏本索引是**跨书共享**文件，读—改—写中间隔着 await。
    // 两本书同时归档，后写的会把先写的吞掉。按**文件**串行——按书串行挡不住
    // "两本书同时写同一个文件"，而那正是出事的场景。
    const archived = await withSharedFileLock(LIBRARY_INDEX_FILE, async () => {
    let index: any[] = []
    try {
      const raw = await readSharedFile(LIBRARY_INDEX_FILE)
      if (raw && raw.trim() && raw.trim() !== '{}') {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) index = parsed
      }
    } catch { /* 首次没有索引文件 */ }
    const previous = index.find((x: any) => x?.id === id)
    const entry = {
      id,
      file,
      title: bookTitle,
      chapterCount,
      totalWords,
      completed,
      archivedAt: new Date().toISOString(),
      // 番外挂在母书条目下：重复归档（如完本后又改了一章）不许把已生成的番外冲掉
      ...(Array.isArray(previous?.sideStories) && previous.sideStories.length
        ? { sideStories: previous.sideStories }
        : {}),
      ...(state.value.skillReportFile ? { skillReportFile: state.value.skillReportFile } : {})
    }
    const at = index.findIndex(e => e?.id === id)
    if (at >= 0) index[at] = entry
    else index.push(entry)
    await writeSharedFile(LIBRARY_INDEX_FILE, JSON.stringify(index, null, 2))
      return { title: entry.title, chapterCount: entry.chapterCount }
    })
    pushLog(`已归档进藏本书库（${reason}）：《${archived.title}》${archived.chapterCount} 章`)
    return true
  } catch (e) {
    console.error('[useAutoNovel] archive to library failed', e)
    pushLog(`藏本归档失败（${reason}）：${e instanceof Error ? e.message : String(e)}`)
    return false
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
  // ★ authored 优先：用户逐字定稿的散文即权威圣经，原样注入，不结构化、不翻译
  try {
    const authored = await readSharedFile(AUTHORED_SETTING_FILE)
    if (authored && authored.trim()) {
      return { profileText, bibleText: authored, hasBible: true }
    }
  } catch { /* 无 authored 圣经就走结构化 bible */ }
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

/** 逐字保存用户定稿的散文设定为权威圣经。原样落盘，不做任何改写。 */
async function saveAuthoredSetting(prose: string): Promise<void> {
  await writeSharedFile(AUTHORED_SETTING_FILE, prose)
}

/**
 * 从种子扩展出结构化设定圣经，写入 studio_bible.json。
 * 一句话 → 世界规则 / 人物 / 派系 / 物品 / 连续性 / 时间线。
 * 失败会抛异常让上层进入 error 分支（bible 是后续 chronicler 的关键依赖）。
 */
/** G7.7 期2：当前卷的有效 canon = coreCanon + 本卷滚动补充（暗线层）。 */
function effectiveCanon(volumeIndex: number): StoryCanon | null {
  const canon = state.value.canon
  if (!canon) return null
  const sup = (state.value.volumeCanons || {})[volumeIndex]
  if (!sup) return canon
  return {
    ...canon,
    darkLine: [...(canon.darkLine || []), ...(sup.darkLineAdditions || [])],
    foreshadowPlan: [...(canon.foreshadowPlan || []), ...(sup.foreshadowPlan || [])]
  }
}

/** G7.7 期2：卷开写前滚动生成本卷暗线补充（失败降级：只用 coreCanon，不挡管线）。 */
async function buildVolumeCanon(volumeIndex: number, volume: LongVolume): Promise<void> {
  const canon = state.value.canon
  if (!canon) return
  if ((state.value.volumeCanons || {})[volumeIndex]) return
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Architect', {
      system: buildVolumeCanonSystemPrompt(),
      messages: [{ role: 'user', content: buildVolumeCanonUserPrompt({
        volumeTitle: volume.title, volumeNumber: volumeIndex + 1,
        volumeOutline: JSON.stringify({ opening: volume.opening, midpoint: volume.midpoint, climax: volume.climax, arcState: volume.arcState, hiddenBeat: volume.hiddenBeat, segments: volume.segments }),
        coreCanonJson: JSON.stringify({ protagonist: canon.protagonist, mysteries: canon.mysteries, endingPlan: canon.endingPlan, brightLine: canon.brightLine, darkLine: (canon.darkLine || []).map(d => ({ id: d.id, truth: d.truth, revealBy: d.revealBy })) }, null, 2)
      }) }],
      temperature: 0.6, maxTokens: budgetFor('chapter', 'chronicler')
    }, 300_000, 'auto-volume-canon')
    if (!r.success) throw new Error(r.error || '卷级补充调用失败')
    const cleaned = filterThinkingContent(r.content)
    let parsed = extractJsonFromText(cleaned) as any
    if (!parsed || typeof parsed !== 'object') parsed = extractJsonFromText(repairUnescapedQuotesInJson(cleaned)) as any
    const darkLineAdditions = Array.isArray((parsed as any)?.darkLineAdditions) ? (parsed as any).darkLineAdditions : []
    const foreshadowPlan = Array.isArray((parsed as any)?.foreshadowPlan) ? (parsed as any).foreshadowPlan : []
    state.value.volumeCanons = { ...(state.value.volumeCanons || {}), [volumeIndex]: { darkLineAdditions, foreshadowPlan } }
    pushLog(`第 ${volumeIndex + 1} 卷暗线滚动补充：新增暗线 ${darkLineAdditions.length} 条、伏笔 ${foreshadowPlan.length} 条`)
  } catch (e: any) {
    pushLog(`第 ${volumeIndex + 1} 卷暗线滚动补充失败（降级只用 coreCanon）：${(e?.message || e).slice(0, 80)}`)
  }
}

/** G13 创意竞技场：种子 → 三强决赛方向+推荐（调用失败/结构不符重试一次）。
 *  禁止把推导者第一次想到的答案直接当作全书根基（SK-FORGE v4.0）。 */
async function buildArena(seed: AutoNovelSeed): Promise<ArenaResult> {
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      streamClient.reset()
      const r = await streamClient.invokeStream('Architect', {
        system: buildArenaSystemPrompt(),
        messages: [{ role: 'user', content: buildArenaUserPrompt({
          seedSentence: seed.seedSentence, genre: seed.genre, tone: seed.tone, marketStyle: seed.marketStyle
        }) }],
        temperature: 0.8, maxTokens: budgetFor('audit', 'auditor')
      }, 300_000, 'auto-arena')
      if (!r.success) throw new Error(r.error || '竞技场调用失败')
      const cleaned = filterThinkingContent(r.content)
      let parsed = extractJsonFromText(cleaned)
      if (!parsed || typeof parsed !== 'object') parsed = extractJsonFromText(repairUnescapedQuotesInJson(cleaned))
      // 真机 v45：竞技场连挂两次——canon 有括号配平层这里漏了，同一模型同一种括号病
      if (!parsed || typeof parsed !== 'object') parsed = extractJsonFromText(repairUnmatchedBracketsInJson(cleaned))
      const result = coerceArenaResult(parsed)
      if (!result) {
        void writeSharedFile('arena_last_failed.txt', cleaned).catch(() => { /* 诊断落盘失败不拦 */ })
        throw new Error('竞技场输出结构不符（决赛必须恰好 3 个方向）')
      }
      return result
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested || classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`竞技场第 ${attempt}/2 次失败：${lastErr.slice(0, 100)}`)
    }
  }
  throw new Error(`竞技场两次尝试均失败：${lastErr}`)
}

/** G7.5：元素提取 → 五问定调 → 定调文档（违规带反馈重试一次）。 */
/** 定调重试轮次（轮尽不杀书，见函数尾部说明） */
const TUNING_ATTEMPTS = 3

async function buildTuningDoc(seed: AutoNovelSeed): Promise<TuningDoc> {
  let lastDoc: TuningDoc | null = null
  // 元素提取（小调用，失败降级用种子前 6 词）
  let elements: string[] = []
  try {
    streamClient.reset()
    const er = await streamClient.invokeStream('Architect', {
      system: buildElementExtractSystemPrompt(),
      messages: [{ role: 'user', content: buildElementExtractUserPrompt(seed.seedSentence, seed.genre) }],
      temperature: 0.3, maxTokens: 512
    }, 120_000, 'auto-tuning-elements')
    if (er.success) {
      const arr = extractJsonFromText(filterThinkingContent(er.content))
      if (Array.isArray(arr)) elements = arr.map(String).filter(Boolean).slice(0, 6)
    }
  } catch { /* 元素提取失败降级 */ }
  if (!elements.length) {
    elements = seed.seedSentence.replace(/[，。；、：]/g, ' ').split(/\s+/).filter(w => w.length >= 2).slice(0, 6)
  }
  pushLog(`故事元素：${elements.join('、')}`)

  // G13：竞技场选定的主方向是定调的方向锚（不许漂）
  const chosenDir = state.value.arena && state.value.arena.chosenIndex >= 0
    ? state.value.arena.finalists[state.value.arena.chosenIndex] : null
  const arenaDirection = chosenDir
    ? `${chosenDir.name}：${chosenDir.coreDilemma}｜发动机=${chosenDir.engine}｜读者期待=${chosenDir.readerPromise}`
    : undefined

  // 五问定调（违规带清单重试一次）
  let lastErr = ''
  let feedback = ''
  for (let attempt = 1; attempt <= TUNING_ATTEMPTS; attempt++) {
    try {
      streamClient.reset()
      const r = await streamClient.invokeStream('Architect', {
        system: buildTuningSystemPrompt(),
        messages: [{ role: 'user', content: buildTuningUserPrompt({
          seedSentence: seed.seedSentence, genre: seed.genre, tone: seed.tone,
          themes: seed.themes.join('、') || '无', targetChapters: seed.targetChapters, elements, marketStyle: seed.marketStyle,
          arenaDirection
        }) + (feedback ? String.fromCharCode(10, 10) + feedback : '') }],
        temperature: 0.6, maxTokens: budgetFor('chapter', 'chronicler')
      }, 300_000, 'auto-tuning')
      if (!r.success) throw new Error(r.error || '定调调用失败')
      const cleaned = filterThinkingContent(r.content)
      let parsed = extractJsonFromText(cleaned)
      if (!parsed || typeof parsed !== 'object') parsed = extractJsonFromText(repairUnescapedQuotesInJson(cleaned))
      if (!parsed || typeof parsed !== 'object') parsed = extractJsonFromText(repairUnmatchedBracketsInJson(cleaned))
      const doc = coerceTuningDoc(parsed, elements)
      if (!doc) throw new Error('定调输出结构不符')
      const violations = checkTuningDoc(doc)
      if (!violations.length) return doc
      lastDoc = doc   // 留住最后一稿：轮尽也不该让整本书归零（见下方说明）
      lastErr = violations.join('；')
      feedback = `【上次定调有 ${violations.length} 处不达标，本次必须逐条修正】${String.fromCharCode(10)}${violations.map(v => '- ' + v).join(String.fromCharCode(10))}`
      pushLog(`定调第 ${attempt}/${TUNING_ATTEMPTS} 次不达标（${violations.length} 处），带清单重试`)
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested || classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`定调第 ${attempt}/${TUNING_ATTEMPTS} 次失败：${lastErr.slice(0, 100)}`)
    }
  }
  // ★ 轮尽不杀书（v52 实测教训）：定调曾是全管线**唯一**会因质量不达标而报废整本书的闸——
  // 拷问轮尽是红标放行、校雠仍高危是红标放行、动机硬闸只触发本章重写，就它 throw 掉整本。
  // v52 因「两个元素是装饰标签」在 4.3 分钟零章产出，与 529 过载杀书是同一类可用性事故。
  // 调用处本来就有 checkTuningDoc + 逐条记日志——设计意图就是"记录违规、继续走"，
  // 是这里的 throw 把它短路了。现在带着最后一稿与高危继续，由调用处的既有日志与
  // step 停靠让公子定夺（与 G1「轮尽未闭环：auto 放行但红标」完全一致）。
  if (lastDoc) {
    pushLog(`【高危】定调 ${TUNING_ATTEMPTS} 轮仍不达标，带病继续（公子请在定调闸门过目）：${lastErr.slice(0, 120)}`)
    return lastDoc
  }
  // 一稿都没拿到（结构全坏）才是真的走不下去
  throw new Error(`定调 ${TUNING_ATTEMPTS} 次均未产出可用文档：${lastErr}`)
}

async function buildBibleFromSeed(seed: AutoNovelSeed): Promise<string> {
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await buildBibleOnce(seed)
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested) throw e
      // 余额/认证类错误重试没意义，直接抛给主管线分流
      if (classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`世界构建师第 ${attempt}/2 次失败：${lastErr}`)
    }
  }
  throw new Error(`世界构建师两次尝试均失败：${lastErr}`)
}

async function buildBibleOnce(seed: AutoNovelSeed): Promise<string> {
  const systemPrompt = buildWorldbuilderSystemPrompt()
  const userPrompt = buildWorldbuilderUserPrompt({
    seedSentence: seed.seedSentence,
    genre: seed.genre,
    tone: seed.tone,
    themes: seed.themes.join('、') || '无',
    targetChapters: seed.targetChapters
  }) + formatTuningForPrompt(state.value.tuning)
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
    temperature: 0.85,
    maxTokens: budgetFor('chapter', 'chronicler')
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
  // 零条目 = 模型输出了合法 JSON 但键名/结构不对（实测出现过"已生成 0 字"静默空圣经）
  // 必须 throw 让外层重试，不能带着空圣经往下走
  if (countStudioBibleEntries(bible) === 0) {
    throw new Error('世界构建师输出解析后条目为零（结构不符），视为失败')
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
  // 编剧输出偶发解析失败/截断（黑盒实测撞上"缺少 acts 结构"直接死管线），
  // 与世界构建师同款：重试一次，覆盖率不足也算失败一起重试
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const outline = await callArchitectOnce(seed, profileText, bibleText)
      const flatCount = flattenChapters(outline).length
      assertOutlineCoverage(flatCount, seed.targetChapters)
      if (flatCount > seed.targetChapters) {
        pushLog(`编剧多规划了章节（${flatCount} > 目标 ${seed.targetChapters}），截取前 ${seed.targetChapters} 章`)
        outline.acts = clampActsToTarget(outline.acts, seed.targetChapters)
      }
      return outline
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested || classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`编剧第 ${attempt}/2 次失败：${lastErr}`)
    }
  }
  throw new Error(`编剧两次尝试均失败：${lastErr}`)
}

async function callArchitectOnce(seed: AutoNovelSeed, profileText: string, bibleText: string): Promise<AutoOutline> {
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
    maxTokens: budgetFor('chapter', 'chronicler')
  }, 600_000, 'auto-architect')
  if (!result.success) {
    throw new Error(`编剧调用失败：${result.error || '未知错误'}`)
  }
  const cleaned = filterThinkingContent(result.content)
  const parsed = extractJsonFromText(cleaned)
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`编剧输出无法解析为 JSON（${cleaned.length} 字）：${cleaned.slice(0, 160).replace(/\s+/g, ' ')}…`)
  }
  // 容错解包：模型有时把结构包一层（{"outline": {...}} / {"data": {...}}）
  let candidate: any = parsed
  if (!Array.isArray(candidate.acts)) {
    for (const key of ['outline', 'data', 'result']) {
      if (candidate[key] && Array.isArray(candidate[key].acts)) { candidate = candidate[key]; break }
    }
  }
  const outline = coerceOutline(candidate, seed)
  if (outline.acts.length === 0) {
    // 带原始输出头部：黑盒实测这条错误连续出现却完全无法定位
    const head = cleaned.slice(0, 200).replace(/\s+/g, ' ')
    throw new Error(`编剧输出缺少 acts 结构：${head}…`)
  }
  return outline
}

function buildChronicerUserPrompt(
  chapter: AutoOutlineChapter,
  act: AutoOutlineAct,
  actIndex: number,
  outline: AutoOutline,
  previousChapters: AutoNovelChapter[],
  extras?: { worldStateText?: string; volumeContext?: string; chapterInVolume?: string; snapshotText?: string },
  seed?: AutoNovelSeed
): string {
  const previous = previousChapters.slice(-3).map(c => `【第${c.index + 1}章 ${c.title} 摘要】${c.summary || '(无)'}`).join('\n')
  const themes = outline.themes?.join('、') || ''

  // 上一章结尾原文：衔接铁律的原料。只取紧邻的上一章（中间有失败章就不给，
  // 拿更早章节的结尾来"无缝衔接"反而误导）
  const prevChapter = previousChapters.length > 0 ? previousChapters[previousChapters.length - 1] : null
  const endingBlock = prevChapter?.content
    ? `【上一章结尾原文（无缝衔接用）】\n…${prevChapter.content.slice(-400)}\n（本章开头直接接着上面这段写：连续场景就继续动作/对话，切换场景就一句话锚定新时空。禁止重述这段内容。）\n`
    : ''

  // 创作契约：种子句里的硬性标签（无cp/独狼/大女主等）此前从没传到史官手上
  const contractBlock = seed
    ? `【创作契约（全书硬性约束，与细纲或世界状态冲突时以契约为准）】\n${seed.seedSentence}${seed.themes.length > 0 ? `\n硬性标签：${seed.themes.join('、')}` : ''}\n（契约声明的标签是红线：例如写明"无cp"就绝不能出现感情线或暧昧描写，题材元素不得偏移。）\n`
    : ''

  const volumeBlock = extras?.volumeContext
    ? `【当前卷（严格贴合）】\n${extras.volumeContext}\n`
    : `【所在卷】\n${act.title}（第${actIndex + 1}卷）：${act.summary}\n`

  // 滚动快照：把长程记忆压在有界体积里（最近 2 格 = 10 章），补上"最近 3 章"看不见的那段
  const snapshotBlock = extras?.snapshotText ? `${extras.snapshotText}${String.fromCharCode(10)}` : ''
  const worldBlock = extras?.worldStateText
    ? `【世界状态摘要（严格遵守，不得推翻）】\n${extras.worldStateText}\n【开写前核对】本章细纲涉及的每个角色，先对照世界状态里它的位置/状态/存亡：细纲与世界状态冲突时以世界状态为准，用一两句正文自然圆掉（走路/赶路/时间推进），严禁角色瞬移、复活或凭空知道没获取过的信息。\n`
    : ''

  const positionBlock = extras?.chapterInVolume
    ? `【本章在卷中的位置】${extras.chapterInVolume}\n`
    : ''

  return `【本章细纲】
第${chapter.number}章 ${chapter.title}
本章核心：${chapter.summary}
钩子（章末必须落到此处）：${chapter.hook}
爽点：${chapter.cool_point}
${positionBlock}
${volumeBlock}
${contractBlock}【作品设定】
标题：${outline.title}
题材：${outline.genre || ''} · 基调：${outline.tone || ''} · 主题：${themes}
核心创意：${outline.premise}
${outline.power_system ? `力量体系：${outline.power_system}` : ''}
${snapshotBlock}${worldBlock}
${endingBlock}【近三章摘要（用于衔接）】
${previous || '(本章是开篇，无前置章节)'}

请开始写第${chapter.number}章 《${chapter.title}》，按上面细纲严格执行。`
}

// ─── 长篇：卷纲 ────────────────────────────────────────────

async function callVolumeArchitect(
  seed: AutoNovelSeed,
  profileText: string,
  bibleText: string
): Promise<{ title: string; premise: string; power_system?: string; volumes: LongVolume[] }> {
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const repairNote = lastErr
        ? `【上次卷纲被程序拒绝】${lastErr}\n请完整重做卷纲，用户给出的规模数字不得放宽。`
        : undefined
      const result = await callVolumeArchitectOnce(seed, profileText, bibleText, repairNote)
      const planned = result.volumes.reduce((s, v) => s + v.chapters_target, 0)
      assertOutlineCoverage(planned, seed.targetChapters)
      const exactIssues = checkExactVolumeConstraints(result.volumes, seed)
      if (exactIssues.length) throw new Error(exactIssues.join('；'))
      return result
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested || classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`卷纲编剧第 ${attempt}/2 次失败：${lastErr}`)
    }
  }
  throw new Error(`卷纲编剧两次尝试均失败：${lastErr}`)
}

async function callVolumeArchitectOnce(
  seed: AutoNovelSeed,
  profileText: string,
  bibleText: string,
  repairNote?: string
): Promise<{ title: string; premise: string; power_system?: string; volumes: LongVolume[] }> {
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: buildVolumeArchitectSystemPrompt(),
    messages: [{
      role: 'user',
      content: buildVolumeArchitectUserPrompt({
        seedSentence: seed.seedSentence,
        genre: seed.genre,
        tone: seed.tone,
        themes: seed.themes.join('、') || '无',
        targetChapters: seed.targetChapters,
        targetVolumes: seed.targetVolumes,
        volumeChapterTargets: seed.volumeChapterTargets,
        projectProfile: profileText,
        bible: formatTuningForPrompt(state.value.tuning) + canonPromptBlock() + buildMysteryRevealPlan(state.value.canon) + formatPlotLinesForPrompt(state.value.canon, { includeTruth: true }) + bibleText
      }) + (repairNote ? `\n\n${repairNote}` : '')
    }],
    temperature: 0.75,
    maxTokens: budgetFor('chapter', 'chronicler')
  }, 600_000, 'auto-volume-architect')
  if (!result.success) throw new Error(`卷纲编剧失败：${result.error || '未知错误'}`)
  const parsed = extractJsonFromText(filterThinkingContent(result.content)) as any
  if (!parsed || !Array.isArray(parsed.volumes) || parsed.volumes.length === 0) {
    throw new Error('卷纲输出缺少 volumes 结构')
  }
  const volumes: LongVolume[] = parsed.volumes.map((v: any, i: number) => ({
    number: Number(v.number) || i + 1,
    title: String(v.title || `第${i + 1}卷`),
    chapters_target: Math.max(1, Number(v.chapters_target) || 0),
    opening: String(v.opening || ''),
    midpoint: String(v.midpoint || ''),
    climax: String(v.climax || ''),
    hook_to_next: String(v.hook_to_next || ''),
    hiddenBeat: typeof v.hiddenBeat === 'string' && v.hiddenBeat.trim() ? v.hiddenBeat.trim() : undefined,
    // 三层反推架构·卷层：弧状态/节奏/不可逆变量——解析宽容，缺省不报错
    arcState: typeof v.arcState === 'string' && v.arcState.trim() ? v.arcState.trim() : undefined,
    pace: v.pace === 'fast' || v.pace === 'slow' || v.pace === 'mixed' ? v.pace as VolumePace : undefined,
    irreversible: typeof v.irreversible === 'string' && v.irreversible.trim() ? v.irreversible.trim() : undefined,
    segments: Array.isArray(v.segments) ? v.segments.map(String) : [],
    key_characters: Array.isArray(v.key_characters) ? v.key_characters.map(String) : [],
    key_conflicts: Array.isArray(v.key_conflicts) ? v.key_conflicts.map(String) : []
  }))
  // 弧状态兜底：卷纲没写 arcState 时，用本卷最后一个明线弧段的 result 推导（设计：arcState 由弧段 result 推导，不许自由发挥）
  const bright = state.value.canon?.brightLine || []
  if (bright.length) {
    for (const vol of volumes) {
      if (vol.arcState || !vol.segments?.length) continue
      const lastSeg = bright.find(s => s.id === vol.segments![vol.segments!.length - 1])
      if (lastSeg?.result) vol.arcState = lastSeg.result
    }
  }
  return {
    title: String(parsed.title || seed.title || '未命名'),
    premise: String(parsed.premise || seed.seedSentence),
    power_system: parsed.power_system ? String(parsed.power_system) : undefined,
    volumes
  }
}

// ─── 长篇：展开一卷的章纲 ──────────────────────────────────

async function callVolumeExpansion(
  volumes: LongVolume[],
  volumeIndex: number,
  bookTitle: string,
  bibleText: string,
  previousVolumeEnding: string,
  usedTitles?: string[],
  /** 分批展开：本次只出卷内 [start, start+count-1] 章（1 起始）。不给则整卷一次出。 */
  batch?: { start: number; count: number; priorSummaries?: string }
): Promise<AutoOutlineChapter[]> {
  const target = volumes[volumeIndex]
  const outputCount = batch?.count ?? target.chapters_target
  const chapterOffset = batch ? batch.start - 1 : 0
  const allSummary = volumes.map((v, i) => `${i === volumeIndex ? '→ ' : '  '}第${i + 1}卷《${v.title}》(${v.chapters_target}章)：${v.opening} → ${v.climax} → ${v.hook_to_next}`).join('\n')
  streamClient.reset()
  const result = await streamClient.invokeStream('Chronicler', {
    system: buildVolumeChapterExpansionSystemPrompt(),
    messages: [{
      role: 'user',
      content: buildVolumeChapterExpansionUserPrompt({
        bookTitle,
        volumeAllOutlines: allSummary,
        volumeIndex,
        volumeChaptersTarget: target.chapters_target,
        volumeOpening: target.opening,
        volumeMidpoint: target.midpoint,
        volumeClimax: target.climax,
        volumeHookToNext: target.hook_to_next,
        volumeHiddenBeat: target.hiddenBeat,
        keyCharacters: target.key_characters.join('、') || '(自由发挥)',
        keyConflicts: target.key_conflicts.join('、') || '(承本卷主题)',
        previousVolumeEnding,
        usedTitles: (usedTitles || []).join('、'),
        batch: batch ? { from: batch.start, to: batch.start + batch.count - 1, priorSummaries: batch.priorSummaries } : undefined,
        bible: canonPromptBlock() + convergenceBlock(volumes, volumeIndex)
          + formatViewpointsForPrompt(applicableViewpoints(state.value.viewpoints || [], volumeIndex, true))
          + bibleText
      })
    }],
    temperature: 0.7,
    maxTokens: budgetFor('longform', 'chronicler')
  }, 600_000, 'auto-volume-expansion')
  if (!result.success) throw new Error(`卷 ${volumeIndex + 1} 展开失败：${result.error || '未知错误'}`)
  const raw = filterThinkingContent(result.content)
  // 章纲是 JSON 数组，用相同的宽容抽取
  const arrMatch = raw.match(/\[[\s\S]*\]/)
  if (!arrMatch) throw new Error('卷章纲输出未找到 JSON 数组')
  let parsed: any
  try { parsed = JSON.parse(arrMatch[0]) } catch (e: any) {
    throw new Error(`卷章纲 JSON 解析失败：${e?.message || e}`)
  }
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('卷章纲数组为空')
  // 标题查重：prompt 已禁但模型偶尔仍撞，撞了就带卷号后缀（实测 110 章出 3 组撞名）
  const seen = new Set((usedTitles || []))
  return parsed.slice(0, outputCount).map((c: any, j: number) => {
    let title = String(c.title || `第${j + 1}章`)
    if (seen.has(title)) title = `${title}·${volumeIndex + 1}卷`
    seen.add(title)
    return {
      number: Number(c.number) || j + 1,
      title,
      summary: String(c.summary || ''),
      hook: String(c.hook || ''),
      cool_point: String(c.cool_point || ''),
      // 三层反推架构·章层：双边冲突卡 + 节奏标签——解析宽容，缺省不报错
      conflictSides: c.conflictSides && typeof c.conflictSides === 'object' && (c.conflictSides.a || c.conflictSides.b)
        ? { a: String(c.conflictSides.a || ''), b: String(c.conflictSides.b || '') }
        : undefined,
      pace: c.pace === 'fast' || c.pace === 'slow' || c.pace === 'breath' ? c.pace as ChapterPace : undefined,
      // v53 教训：各拍 estWords 之和按卷是个常数、跟目标字数无关（卷二 5000 对 2200 = 2.27x），
      // 史官 prompt 逐拍印着"约 1250 字"，等于每章被推着写长——章字数 8/15 越界的根因。
      // 章纲 prompt 里那句"之和≈本章目标字数"模型不听；prompt 没牙齿就程序化（同 canonGuard）。
      beats: Array.isArray(c.beats) ? normalizeBeatBudget(
        c.beats.slice(0, 5).map((b: any) => ({
          emotion: String(b?.emotion || ''), function: String(b?.function || ''),
          estWords: Math.max(0, Number(b?.estWords) || 0),
          satisfactionType: b?.satisfactionType ? String(b.satisfactionType) : undefined
        })).filter((b: any) => b.emotion && b.function),
        state.value.seed?.targetWordsPerChapter || 0
      ) : undefined,
      // 明暗线期 2：本章暗线切片由程序从暗线书切出（不走模型，truth/readerBlind 不进）
      darkSlice: buildDarkSlice(effectiveCanon(volumeIndex), volumes, volumeIndex, chapterOffset + j, target.chapters_target) || undefined
    }
  })
}

// ─── 长篇：档案师更新世界状态 ──────────────────────────────

async function callArchivist(
  chapterNumber: number,
  chapterTitle: string,
  chapterContent: string,
  previousWorldState: string,
  forceCompact = false,
  motivationsDigest = ''
): Promise<unknown> {
  streamClient.reset()
  // 周期性硬压缩：1500 字上限靠 prompt 摁不住（实测 100 章涨到 ~5000 字符），
  // 放任到 300 章会重新逼近输出预算截断线
  const compactDirective = forceCompact
    ? '\n\n【本次必须执行硬压缩】当前世界状态已超长。重写时压缩到 1200 中文字以内：次要角色合并成一条、已了结事件只保留一句结论、重复信息删除。主线角色现状与未收伏笔必须完整保留。'
    : ''
  const result = await streamClient.invokeStream('Auditor_Prime', {
    system: buildArchivistSystemPrompt(),
    messages: [{
      role: 'user',
      content: buildArchivistUserPrompt({
        chapterNumber, chapterTitle, chapterContent, previousWorldState, motivationsDigest
      }) + compactDirective
    }],
    temperature: 0.3,
    // 世界状态会随章数膨胀，思考型模型的思考 token 也算在这里——4096 会被截断
    maxTokens: budgetFor('audit', 'auditor')
    // 700+ 章时世界状态大、思考型模型慢，120s 会零星超时（实测 728/730/734 章）。
    // 放宽到 240s；档案师本就有重试 + 非连续失败不熔断，放宽后基本不会漏更新
  }, 240_000, 'auto-archivist')
  // throw 而不是 return null：余额/auth 类错误必须能被上层 classifyErrorKind 分流
  if (!result.success) {
    throw new Error(`档案师调用失败：${result.error || '未知错误'}`)
  }
  const raw = filterThinkingContent(result.content)
  const parsed = extractJsonFromText(raw)
  if (!parsed || typeof parsed !== 'object') {
    // 把原始输出头部带进错误消息，不然日志里只有"无法解析"没法定位
    const head = raw.slice(0, 160).replace(/\s+/g, ' ')
    throw new Error(`档案师输出无法解析为 JSON（${raw.length} 字）：${head || '(空输出)'}…`)
  }
  return parsed
}

// ─── 故事 Canon：前置定稿 + 监制审表 ───────────────────────

/** canon 重试轮次：它是长篇的硬依赖（失败即杀书），v52 两次都不够 */
const CANON_ATTEMPTS = 3

async function buildStoryCanon(seed: AutoNovelSeed, bibleText: string): Promise<StoryCanon> {
  // 全卡司 canon 是大 JSON、思考型模型慢——实测 300s 会把已产出 1.7 万字符的
  // 正常生成掐断。放宽到 600s（与史官一致），并加重试
  let lastErr = ''
  let parseFeedback = ''
  for (let attempt = 1; attempt <= CANON_ATTEMPTS; attempt++) {
    try {
      // 第二次带错误反馈：真机实测模型会产"重复键+多余括号"类语法错，空重试只是再赌一次
      return await buildStoryCanonOnce(seed, bibleText, parseFeedback || undefined)
    } catch (e: any) {
      lastErr = e?.message || String(e)
      if (cancelRequested || classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`总设定师第 ${attempt}/2 次失败：${lastErr.slice(0, 120)}`)
      parseFeedback = `【上次输出有语法错误，本次必须输出严格合法 JSON】错误信息：${lastErr.slice(0, 200)}。常见错因：同一对象里重复键（如两个 mask）、数组/对象括号错配、字符串内未转义的引号。全部字段重写一遍，不要沿用上次的错误结构。`
    }
  }
  throw new Error(`故事 canon ${CANON_ATTEMPTS} 次尝试均失败：${lastErr}`)
}

async function buildStoryCanonOnce(seed: AutoNovelSeed, bibleText: string, repairNote?: string): Promise<StoryCanon> {
  // G7.7 canon 拆层（期 1）：核心层与暗线层两次较小调用——一次 32768 定全书是截断/语法错根因
  // （真机 v14-v20 实证）。两相各自走四层解析防线，暗线层以核心层 JSON 为锚。
  const parseWithFallbacks = (cleaned: string, requiredKey: string, tag: string): any => {
    let parsed = extractJsonFromText(cleaned) as any
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      parsed = extractJsonFromText(escapeControlCharsInJsonStrings(cleaned)) as any
    }
    // v52 实测：模型多吐一个 `}` 把对象提前关掉、后续字段落进数组——删掉它，
    // 那份 16891 字的 canon 直接变合法（10 张卡 / 18 段明线本来一个都不该丢）
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      parsed = extractJsonFromText(repairStrayCloserInJson(cleaned)) as any
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      parsed = extractJsonFromText(repairUnescapedQuotesInJson(cleaned)) as any
    }
    // 真机 v40：深层嵌套多发闭合括号（对象收 `}` 后多写 `]`），四层防线全灭——加括号配平层
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      parsed = extractJsonFromText(repairUnmatchedBracketsInJson(cleaned)) as any
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      const salvage = salvageCanonSections(cleaned)
      if (Array.isArray((salvage.sections as any)[requiredKey])) {
        pushLog(`canon ${tag}整篇解析失败，分段打捞成功：保留 ${Object.keys(salvage.sections).join('、')}${salvage.dropped.length ? `；降级缺省 ${salvage.dropped.join('、')}` : ''}`)
        parsed = { ...(typeof parsed === 'object' && parsed ? parsed : {}), ...salvage.sections }
      }
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as any)[requiredKey])) {
      void writeSharedFile(`canon_last_failed_${tag}.txt`, cleaned).catch(() => { /* 诊断落盘失败不拦 */ })
      throw new Error(`canon ${tag}结构不符（非缺失即格式错）：头=${cleaned.slice(0, 120)}… 尾=${cleaned.slice(-120)}`)
    }
    return parsed
  }

  // ── 相 1：核心层（角色/反派/谜题/终局/明线骨架）──
  streamClient.reset()
  const coreResult = await streamClient.invokeStream('Architect', {
    system: buildCanonCoreSystemPrompt(),
    messages: [{ role: 'user', content: buildCanonCoreUserPrompt({
      seedSentence: seed.seedSentence, genre: seed.genre, tone: seed.tone,
      themes: seed.themes.join('、') || '无', targetChapters: seed.targetChapters,
      targetVolumes: resolveVolumeCount(seed), bible: bibleText
    }) + formatTuningForPrompt(state.value.tuning) + (repairNote ? `

${repairNote}` : '') }],
    temperature: 0.7, maxTokens: budgetFor('longform', 'analyst')  // 核心层曾多次截断杀书，现按模型上限给足
  }, 600_000, 'auto-canon-core')
  if (!coreResult.success) throw new Error(`canon 核心层生成失败：${coreResult.error || '未知错误'}`)
  const coreCleaned = filterThinkingContent(coreResult.content)
  if (isTruncatedJson(coreCleaned)) throw new Error(`canon 核心层输出被截断（${coreCleaned.length} 字，未闭合）`)
  const coreParsed = parseWithFallbacks(coreCleaned, 'cards', '核心层')
  pushLog(`canon 核心层定稿：${(coreParsed.cards || []).length} 张角色卡，明线段 ${(coreParsed.brightLine || []).length} 条`)

  // ── 相 2：暗线层（darkLine/foreshadowPlan，以核心层为锚）──
  streamClient.reset()
  const darkResult = await streamClient.invokeStream('Architect', {
    system: buildCanonDarkSystemPrompt(),
    messages: [{ role: 'user', content: buildCanonDarkUserPrompt({
      seedSentence: seed.seedSentence, targetChapters: seed.targetChapters,
      targetVolumes: resolveVolumeCount(seed), segmentCount: (coreParsed.brightLine || []).length,
      coreCanonJson: JSON.stringify({ cards: coreParsed.cards, mysteries: coreParsed.mysteries, villainPlan: coreParsed.villainPlan, endingPlan: coreParsed.endingPlan, brightLine: coreParsed.brightLine }, null, 2)
    }) }],
    temperature: 0.7, maxTokens: budgetFor('chapter', 'chronicler')
  }, 600_000, 'auto-canon-dark')
  if (!darkResult.success) throw new Error(`canon 暗线层生成失败：${darkResult.error || '未知错误'}`)
  const darkCleaned = filterThinkingContent(darkResult.content)
  if (isTruncatedJson(darkCleaned)) throw new Error(`canon 暗线层输出被截断（${darkCleaned.length} 字，未闭合）`)
  const darkParsed = parseWithFallbacks(darkCleaned, 'darkLine', '暗线层')
  pushLog(`canon 暗线层定稿：暗线事件 ${(darkParsed.darkLine || []).length} 条，伏笔计划 ${(darkParsed.foreshadowPlan || []).length} 条`)

  return coerceCanon({ ...coreParsed, ...darkParsed }, seed)
}

/** 译官分段翻译一段，返回解析后的 raw 对象；截断则对该段补写一次。 */
async function structorSegment(prose: string, segment: StructorSegment): Promise<any> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    streamClient.reset()
    const result = await streamClient.invokeStream('Architect', {
      system: buildStructorSystemPrompt(),
      messages: [{ role: 'user', content: buildStructorUserPrompt({ prose, segment }) }],
      temperature: 0.4, maxTokens: budgetFor('chapter', 'chronicler')
    }, 600_000, 'auto-structor')
    if (!result.success) {
      if (cancelRequested || classifyErrorKind(result.error || '') !== 'other') {
        throw new Error(`译官调用失败（${segment}）：${result.error || '未知错误'}`)
      }
      pushLog(`译官第 ${attempt}/2 次失败（${segment}）：${result.error}`)
      continue
    }
    const cleaned = filterThinkingContent(result.content)
    if (isTruncatedJson(cleaned)) {
      pushLog(`译官输出被截断（${segment}），第 ${attempt}/2 次重试`)
      continue
    }
    const parsed = extractJsonFromText(cleaned)
    if (parsed && typeof parsed === 'object') return parsed
    pushLog(`译官输出无法解析（${segment}），第 ${attempt}/2 次重试`)
  }
  throw new Error(`译官在「${segment}」段两次均未产出可用结构（截断或不可解析）`)
}

/** 从逐字散文接地派生结构化 canon：分段翻译→合并→接地校验，不许发明。 */
async function deriveCanonFromProse(prose: string, seed: AutoNovelSeed): Promise<StoryCanon> {
  const p = await structorSegment(prose, 'protagonist')
  const s = await structorSegment(prose, 'secondary')
  const m = await structorSegment(prose, 'meta')
  const merged = {
    protagonist: p.protagonist,
    cards: [...(Array.isArray(p.cards) ? p.cards : []), ...(Array.isArray(s.cards) ? s.cards : [])],
    villainPlan: m.villainPlan,
    mysteries: m.mysteries,
    endingDirection: m.endingDirection,
    endingPlan: m.endingPlan,
  }
  const canon = coerceCanon(merged, seed)
  const grounded = assertCanonGrounded(canon, prose)
  if (!grounded.ok) {
    throw new Error(`译官派生的 canon 未接地于散文（疑似发明）：${grounded.issues.slice(0, 3).join('；')}`)
  }
  return canon
}

/** 砚秋定稿设定：逐字存散文圣经 + 译官派生 canon + 落盘。返回 canon 供上层做自然语言摘要。 */
async function authorSetting(prose: string): Promise<StoryCanon> {
  const text = (prose || '').trim()
  if (!text) throw new Error('设定散文为空，无法定稿')
  await saveAuthoredSetting(text)
  const seed = state.value.seed || ({ seedSentence: text.slice(0, 40), genre: '', tone: '', themes: [], targetChapters: 0, targetWordsPerChapter: 2500 } as AutoNovelSeed)
  const canon = await deriveCanonFromProse(text, seed)
  state.value.canon = canon
  await writeSharedFile(CANON_FILE, JSON.stringify(canon, null, 2))
  await persistState()
  authoredPending = true   // 这份定稿是给接下来开的这本书用的
  pushLog(`设定已定稿：散文圣经 ${text.length} 字，canon ${canon.cards.length} 张卡，主角=${canon.protagonist}`)
  return canon
}

/** 成品打包：据设定/canon 生成简介 + 书名候选 + 标签，落 book_meta.json。 */
async function packageBook(): Promise<BookMeta> {
  const st = state.value
  if (!st.seed) throw new Error('还没有书可打包')
  const { bibleText } = await loadStudioContext()
  const canon = st.canon
  const canonDigest = canon ? [
    `主角：${canon.protagonist}`,
    canon.cards.length ? `角色：${canon.cards.map(c => `${c.name}（${c.role === 'major' ? '主要' : '次要'}${c.motivation?.core ? '，' + c.motivation.core : ''}）`).join('；')}` : '',
    canon.endingDirection ? `结局走向：${canon.endingDirection}` : '',
    canon.mysteries?.length ? `悬念：${canon.mysteries.map(m => m.question).join('；')}` : ''
  ].filter(Boolean).join('\n') : ''
  streamClient.reset()
  const result = await streamClient.invokeStream('analyst', {
    system: buildPackagerSystemPrompt(),
    messages: [{ role: 'user', content: buildPackagerUserPrompt({ seedSentence: st.seed.seedSentence, genre: st.seed.genre, canonDigest, bibleExcerpt: bibleText }) }],
    temperature: 0.7, maxTokens: budgetFor('audit', 'auditor')
  }, 120_000, 'auto-packager')
  if (!result.success) throw new Error(`成品包装生成失败：${result.error || '未知错误'}`)
  const parsed = extractJsonFromText(filterThinkingContent(result.content)) as any
  if (!parsed || typeof parsed !== 'object' || !String(parsed.blurb || '').trim()) throw new Error('成品包装输出无法解析（缺 blurb）')
  const meta: BookMeta = {
    blurb: String(parsed.blurb || '').trim(),
    titles: Array.isArray(parsed.titles) ? parsed.titles.map(String).filter(Boolean).slice(0, 8) : [],
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).filter(Boolean).slice(0, 12) : [],
    updatedAt: new Date().toISOString()
  }
  await writeSharedFile(BOOK_META_FILE, JSON.stringify(meta, null, 2))
  pushLog(`成品包装已生成：简介 ${meta.blurb.length} 字、${meta.titles.length} 个书名、${meta.tags.length} 个标签`)
  return meta
}

function coerceCard(c: any): CanonCard {
  return {
    name: String(c.name || '').trim(),
    aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : [],
    role: c.role === 'major' ? 'major' : 'secondary',
    gender: c.gender ? String(c.gender) : undefined,
    race: c.race ? String(c.race) : undefined,
    appearance: c.appearance ? String(c.appearance) : undefined,
    background: c.background ? String(c.background) : undefined,
    attributes: (c.attributes && typeof c.attributes === 'object')
      ? Object.fromEntries(Object.entries(c.attributes).map(([k, v]) => [String(k), String(v)]))
      : {},
    personality: c.personality ? String(c.personality) : undefined,
    speechStyle: c.speechStyle ? String(c.speechStyle) : undefined,
    relationships: Array.isArray(c.relationships)
      ? c.relationships.map((r: any) => ({ who: String(r.who || ''), as: String(r.as || '') })).filter((r: any) => r.who)
      : [],
    motivation: c.motivation && typeof c.motivation === 'object'
      ? { core: String(c.motivation.core || ''), root: String(c.motivation.root || ''), throughLine: String(c.motivation.throughLine || ''), redLine: String(c.motivation.redLine || ''), evolution: String(c.motivation.evolution || '') }
      : { ...emptyMotivation(), core: String(c.motivation || '') },
    secret: c.secret ? String(c.secret) : undefined,
    // 三层反推架构·书层：从性格+结局反推的动机四件套——解析宽容，缺省不报错
    arc: c.arc ? String(c.arc) : undefined,
    want: c.want ? String(c.want) : undefined,
    need: c.need ? String(c.need) : undefined,
    fear: c.fear ? String(c.fear) : undefined,
    // G13 人物发动机八问（SK-FORGE v4.0：含无主角测试 withoutProtagonist）——宽容规整，缺省不报错
    engine: coerceCardEngine(c.engine)
  }
}

function coerceCanon(parsed: any, seed: AutoNovelSeed): StoryCanon {
  const canon = createEmptyCanon()
  canon.protagonist = String(parsed.protagonist || seed.title || '主角')
  canon.cards = (Array.isArray(parsed.cards) ? parsed.cards : []).map(coerceCard).filter((c: CanonCard) => c.name)
  // G13 故事发动机+10轮压力测试（SK-FORGE v4.0）——宽容规整，缺省不报错
  canon.storyEngine = coerceStoryEngine(parsed.storyEngine)
  // 主次角色进 roster（hasCard）
  canon.roster = canon.cards.map(c => ({ name: c.name, brief: c.motivation.core || c.background || '', hasCard: true, firstChapter: 0, appearances: 0 }))
  if (parsed.villainPlan?.truePlan) {
    canon.villainPlan = { who: String(parsed.villainPlan.who || ''), truePlan: String(parsed.villainPlan.truePlan), publicCover: parsed.villainPlan.publicCover ? String(parsed.villainPlan.publicCover) : undefined, whyNow: parsed.villainPlan.whyNow ? String(parsed.villainPlan.whyNow) : undefined }
  }
  canon.mysteries = Array.isArray(parsed.mysteries)
    ? parsed.mysteries.map((m: any) => ({ question: String(m.question || ''), answer: String(m.answer || ''), revealBy: m.revealBy ? String(m.revealBy) : undefined })).filter((m: any) => m.question)
    : []
  canon.endingDirection = String(parsed.endingDirection || '')
  // 终局计划（书层宪法）：终局画面+代价+条件清单+全书节奏带——缺省不报错
  if (parsed.endingPlan && typeof parsed.endingPlan === 'object') {
    const ep = parsed.endingPlan
    canon.endingPlan = {
      finalState: String(ep.finalState || ''),
      cost: String(ep.cost || ''),
      conditionList: Array.isArray(ep.conditionList) ? ep.conditionList.map(String).filter(Boolean) : [],
      pacingCurve: ep.pacingCurve ? String(ep.pacingCurve) : undefined
    }
  }
  // 明暗线剧情架构·期 1：明线书/暗线书——解析宽容，缺省不报错（向后兼容旧 canon）
  if (Array.isArray(parsed.brightLine)) {
    canon.brightLine = parsed.brightLine.map((b: any, i: number) => ({
      id: b.id ? String(b.id) : `B${i + 1}`,
      volumeHint: b.volumeHint ? String(b.volumeHint) : undefined,
      goal: String(b.goal || ''),
      actions: String(b.actions || ''),
      result: String(b.result || ''),
      stateDelta: (b.stateDelta && typeof b.stateDelta === 'object') ? b.stateDelta : {},
      readerEvents: Array.isArray(b.readerEvents) ? b.readerEvents.map(String).filter(Boolean) : []
    }))
  }
  if (Array.isArray(parsed.darkLine)) {
    canon.darkLine = parsed.darkLine.map((d: any, i: number) => ({
      id: d.id ? String(d.id) : `D${i + 1}`,
      surface: String(d.surface || ''),
      truth: String(d.truth || ''),
      intersections: Array.isArray(d.intersections)
        ? d.intersections.map((x: any) => ({ withSegment: String(x.withSegment || ''), form: String(x.form || ''), note: String(x.note || '') }))
        : [],
      mask: {
        readerSees: String(d.mask?.readerSees || ''),
        readerBlind: String(d.mask?.readerBlind || '')
      },
      revealBy: d.revealBy ? String(d.revealBy) : undefined,
      servesCondition: d.servesCondition ? String(d.servesCondition) : undefined
    }))
  }
  if (Array.isArray(parsed.foreshadowPlan)) {
    const rawPlan = parsed.foreshadowPlan.map((item: any) => ({
      content: String(item?.content || '').trim(),
      plantAt: String(item?.plantAt || '').trim(),
      payoffAt: String(item?.payoffAt || '').trim(),
      servesMystery: item?.servesMystery ? String(item.servesMystery).trim() : undefined
    }))
    // ① 记法收口（v51 实测：模型把 plantAt 写成 "V1（第1卷第1章）" 而非弧段 id，24 项校验全灭）。
    //    卷号→弧段是查表不是猜：卷纲 segments 写着本卷覆盖哪几段，埋设取首段、兑现取末段。
    const volSegs = (parsed.volumes || state.value.volumes || []).map((v: any) => (v?.segments || []) as string[])
    const refFixed = volSegs.length
      ? rawPlan.map((item: any) => ({
          ...item,
          plantAt: normalizeSegmentRef(item.plantAt, volSegs, 'plant'),
          payoffAt: normalizeSegmentRef(item.payoffAt, volSegs, 'payoff')
        }))
      : rawPlan
    // ② 时序确定性收口（v50 实测 F8 plantAt=payoffAt=B5）：埋设与兑现同段=退化伏笔。
    //    这条规则 prompt 里写过两遍模型照样犯——跨字段记账该由程序判死，不该丢给模型。
    const ordered = normalizeForeshadowPlanOrder(refFixed, (canon.brightLine || []).map(b => b.id))
    if (ordered.fixed > 0) pushLog(`伏笔计划时序收口：${ordered.fixed} 条埋设/兑现同段或倒置，已顺延兑现弧段`)
    canon.foreshadowPlan = ordered.plan
  }
  // 交汇点密度与揭示卷号确定性收口（G7.7 拆层回归兜底，覆盖全部 canon 生成路径）
  const density = normalizeCanonPlotDensity(canon, { maxVolume: resolveVolumeCount(seed), maxPerSegment: 2 })
  canon.mysteries = density.canon.mysteries
  if (density.canon.darkLine) canon.darkLine = density.canon.darkLine
  if (density.droppedIntersections || density.clampedRevealBy) {
    pushLog(`canon 交汇点收口：丢弃后置堆积交汇点 ${density.droppedIntersections} 个、揭示卷号夹回全书卷内 ${density.clampedRevealBy} 处（防末章写不下、防引用不存在的卷）`)
  }
  canon.updatedAt = new Date().toISOString()
  return canon
}

async function reviewStoryCanon(canon: StoryCanon): Promise<{ ok: boolean; issues: any[] }> {
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Auditor_Prime', {
      system: buildCanonReviewSystemPrompt(),
      messages: [{ role: 'user', content: buildCanonReviewUserPrompt(JSON.stringify({ protagonist: canon.protagonist, cards: canon.cards, villainPlan: canon.villainPlan, mysteries: canon.mysteries }, null, 2)) }],
      temperature: 0.2, maxTokens: budgetFor('audit', 'auditor')
    }, 120_000, 'auto-canon-review')
    if (!r.success) return { ok: true, issues: [] }
    const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
    if (!parsed || typeof parsed !== 'object') return { ok: true, issues: [] }
    return { ok: parsed.ok !== false, issues: Array.isArray(parsed.issues) ? parsed.issues : [] }
  } catch { return { ok: true, issues: [] } }
}

/** 单轮 canon 质疑。调用/解析失败必须返回 invalid，绝不再伪装成“零问题”。 */
async function grillStoryCanon(canon: StoryCanon, targetChapters: number): Promise<GrillAssessment> {
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Auditor_Prime', {
      system: state.value.approvalMode === 'auto' ? buildGrillCanonLiteSystemPrompt() : buildGrillCanonSystemPrompt(),
      messages: [{ role: 'user', content: buildGrillCanonUserPrompt(JSON.stringify(canon, null, 2), targetChapters) }],
      temperature: 0.3, maxTokens: budgetFor('audit', 'auditor')
    }, 180_000, 'auto-canon-grill')
    if (!r.success) return { ok: false, valid: false, issues: [], error: r.error || '拷问官调用失败' }
    return parseGrillAssessment(extractJsonFromText(filterThinkingContent(r.content)))
  } catch (error) {
    return { ok: false, valid: false, issues: [], error: error instanceof Error ? error.message : String(error) }
  }
}

/** 长篇模式下定位全书章序所在的卷与卷内位置。 */
function locateChapterInVolumes(
  volumes: readonly LongVolume[],
  chapterIndex: number
): { volumeIndex: number; positionInVolume: number } {
  let acc = 0
  for (let volumeIndex = 0; volumeIndex < volumes.length; volumeIndex++) {
    const target = volumes[volumeIndex].chapters_target
    if (chapterIndex < acc + target) return { volumeIndex, positionInVolume: chapterIndex - acc }
    acc += target
  }
  return { volumeIndex: volumes.length - 1, positionInVolume: 0 }
}

function trackProgramGate(gate: ProgramGateName, findings: number, failed = false): void {
  state.value.skillTelemetry = recordProgramGate(state.value.skillTelemetry, gate, findings, failed)
}

function planningFingerprint(canon: StoryCanon): string {
  const text = JSON.stringify({
    mysteries: canon.mysteries,
    endingPlan: canon.endingPlan,
    brightLine: canon.brightLine,
    darkLine: canon.darkLine,
    foreshadowPlan: canon.foreshadowPlan
  })
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

async function syncCanonForeshadowLedger(canon: StoryCanon): Promise<void> {
  if (!Array.isArray(canon.foreshadowPlan)) return
  const bookId = currentBookLibraryId()
  if (!bookId) throw new Error('伏笔计划无法入账：当前书缺少 bookId')
  // ★ 审计 P1-4：伏笔台账按 bookId 分键，但**文件是跨书共享的**——
  // 两本书同时同步伏笔，后写的会把先写的那本的键一起写没。
  const scheduled = await withSharedFileLock(FORESHADOW_FILE, async () => {
  let store: ForeshadowStore = {}
  try {
    const raw = await readSharedFile(FORESHADOW_FILE)
    if (raw?.trim()) {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('根节点不是对象')
      store = parsed as ForeshadowStore
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/os error 2\b/i.test(message)) {
      throw new Error(`伏笔台账读取失败，已保护原文件不覆盖：${message}`)
    }
  }
  const current = store[bookId]
  if (current !== undefined && !Array.isArray(current)) {
    throw new Error(`伏笔台账中当前书 ${bookId} 的记录不是数组，已保护原文件不覆盖`)
  }
  const previous = current || []
  const safePlans = safeForeshadowPlansForWriting(canon)
  const next = syncForeshadowPlan(previous, safePlans)
  if (next === previous) return null
  await writeSharedFile(FORESHADOW_FILE, JSON.stringify({ ...store, [bookId]: next }, null, 2))
    return next.filter(entry => entry.source === 'canon-plan' && entry.status === 'open').length
  })
  if (scheduled !== null) pushLog(`canon 伏笔计划已同步入账：${scheduled} 条待埋/待收`)
}

async function finalizeCanonPlanningArtifacts(canon: StoryCanon): Promise<void> {
  const fingerprint = planningFingerprint(canon)
  if (state.value.canonPlanningFingerprint !== fingerprint) {
    const plotLineViolations = [
      ...checkPlotLines(canon),
      // G13：故事发动机（10轮压力测试/燃料≥2）+ 人物发动机八问（无主角测试）
      ...checkStoryEngine(canon),
      ...checkCharacterEngines(canon)
    ]
    trackProgramGate('plotLine', plotLineViolations.length)
    for (const violation of plotLineViolations) pushLog(`明暗线校验⚠ ${violation}`)
    const skipped = (canon.foreshadowPlan?.length || 0) - safeForeshadowPlansForWriting(canon).length
    if (skipped > 0) pushLog(`【高危】${skipped} 条 canon 伏笔计划直接携带隐藏知识，已禁止进入史官台账`)
    state.value.canonPlanningFingerprint = fingerprint
  }
  await syncCanonForeshadowLedger(canon)
}

async function readSkillReportIndex(): Promise<{ entries: SkillReportIndexEntry[]; canWrite: boolean; warning?: string }> {
  try {
    const raw = await readSharedFile(SKILL_REPORT_INDEX_FILE)
    return parseSkillReportIndex(raw || '')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/os error 2\b/i.test(message)) return { entries: [], canWrite: true }
    return {
      entries: [],
      canWrite: false,
      warning: `技能报告趋势索引读取失败，已跳过本次索引写入以保护原文件：${message}`
    }
  }
}

async function generateSkillReport(): Promise<SkillReport> {
  const bookId = libraryIdOfCurrent()
  const title = state.value.outline?.title || state.value.seed?.title || '未命名'
  const reportFile = `books/${bookId}/skill_report.json`
  const indexState = await readSkillReportIndex()
  const history = indexState.entries
  if (indexState.warning) pushLog(indexState.warning)
  let appVersion = 'unknown'
  try { appVersion = await getVersion() } catch { /* 非 Tauri 测试壳无版本 API */ }
  const grillReports = Object.values(state.value.grillReports || {})
    .filter((report): report is GrillGateReport => Boolean(report))
    // 闭环率要配对问题原文：末轮问题从对象取 problem 串出来
    .map(report => ({ ...report, latestIssues: (report.latestIssues || []).map(i => String(i.problem || '')) }))
  let report = buildSkillReport({
    bookId,
    title,
    appVersion,
    generatedAt: state.value.completedAt || new Date().toISOString(),
    chapters: state.value.chapters,
    telemetry: state.value.skillTelemetry,
    grillReports
  })
  report = attachSkillRegressionAlerts(report, history)
  await writeSharedFile(reportFile, JSON.stringify(report, null, 2))

  if (indexState.canWrite) {
    const nextEntry = toSkillReportIndexEntry(report, reportFile)
    const nextIndex = upsertSkillReportIndex(history, nextEntry)
    try {
      // ★ 审计 P1-4：趋势索引同样跨书共享
      await withSharedFileLock(SKILL_REPORT_INDEX_FILE, () =>
        writeSharedFile(SKILL_REPORT_INDEX_FILE, JSON.stringify(nextIndex, null, 2)))
    } catch (error) {
      pushLog(`技能报告已生成，但趋势索引写入失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  state.value.skillReport = report
  state.value.skillReportFile = reportFile
  return report
}

/** 单轮卷纲质疑。程序护栏在循环包装器中与模型发现项合并。 */
async function grillVolumes(volumes: LongVolume[], canon: StoryCanon | null): Promise<GrillAssessment> {
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Auditor_Prime', {
      system: buildGrillOutlineSystemPrompt(),
      messages: [{ role: 'user', content: buildGrillOutlineUserPrompt(JSON.stringify(volumes, null, 2), JSON.stringify(canon ? { endingPlan: canon.endingPlan, mysteries: canon.mysteries, villainPlan: canon.villainPlan } : {}, null, 2)) }],
      temperature: 0.3, maxTokens: budgetFor('audit', 'auditor')
    }, 180_000, 'auto-outline-grill')
    if (!r.success) return { ok: false, valid: false, issues: [], error: r.error || '拷问官调用失败' }
    return parseGrillAssessment(extractJsonFromText(filterThinkingContent(r.content)))
  } catch (error) {
    return { ok: false, valid: false, issues: [], error: error instanceof Error ? error.message : String(error) }
  }
}

function grillIssueDigest(issues: readonly GrillIssue[]): string {
  const visible = issues.slice(0, 5).map(issue => `[${issue.severity || '?'}]${issue.problem.slice(0, 48)}`).join('；')
  return `${visible}${issues.length > 5 ? `；另 ${issues.length - 5} 处` : ''}`
}

function logGrillRound(label: string, round: { round: number; assessment: GrillAssessment; highRiskCount: number }, maxRounds: number): void {
  if (!round.assessment.valid) {
    pushLog(`拷问官 ${label} 第 ${round.round}/${maxRounds} 轮未产出可验证结果：${round.assessment.error || '未知错误'}；原稿不动并重试`)
    return
  }
  if (round.assessment.issues.length === 0 && round.assessment.ok) {
    pushLog(`拷问官 ${label} 第 ${round.round}/${maxRounds} 轮：全部分支通过，质量门闭环`)
    return
  }
  pushLog(`拷问官 ${label} 第 ${round.round}/${maxRounds} 轮发现 ${round.assessment.issues.length} 处（高危 ${round.highRiskCount}）：${grillIssueDigest(round.assessment.issues)}`)
}

function logRepairSummary(label: string, round: number, issues: readonly GrillIssue[]): void {
  pushLog(`拷问官 ${label} 第 ${round} 轮修订说明：${grillIssueDigest(issues)}；构建者开始重出完整工件`)
}

function saveGrillReport<T>(scope: GrillScope, maxRounds: number, result: GrillLoopResult<T>): GrillGateReport {
  const now = new Date().toISOString()
  const artifactWithVolumes = result.artifact as unknown as { volumes?: unknown }
  const artifactForFingerprint = scope === 'outline'
    && result.artifact && typeof result.artifact === 'object'
    && Array.isArray(artifactWithVolumes.volumes)
    ? artifactWithVolumes.volumes
    : result.artifact
  const decisions = result.authorDecisions.map(decision => ({
    ...decision,
    options: decision.options.map(option => ({ ...option }))
  }))
  const report: GrillGateReport = {
    scope,
    converged: result.converged,
    exhausted: result.exhausted,
    rounds: result.rounds.length,
    repairs: result.repairs,
    maxRounds,
    stopReason: result.stopReason,
    unresolvedHigh: result.unresolvedHighCount,
    unresolvedTotal: result.unresolvedIssues.length,
    latestIssues: result.unresolvedIssues.map(issue => ({ ...issue })),
    // 闭环率要按"问题身份"配对，光有每轮计数算不出来（拿末轮的新问题当首轮没改掉，
    // 是 v54 报出 9.1% 的原因）。首轮问题原文留档，供 computeClosure 配对。
    firstRoundIssues: (result.rounds[0]?.assessment.issues || []).map(i => String(i.problem || '').slice(0, 300)),
    findingsByRound: result.rounds.map(round => round.assessment.issues.length),
    revisionSummaries: result.rounds.map(round => round.repairSummary).filter((summary): summary is string => Boolean(summary)),
    authorDecisions: decisions,
    artifactFingerprint: fingerprintDecisionArtifact(artifactForFingerprint),
    decisionResolution: decisions.length && state.value.approvalMode === 'auto'
      ? { mode: 'auto-recommended', at: now }
      : undefined,
    updatedAt: now
  }
  state.value.grillReports = { ...(state.value.grillReports || {}), [scope]: report }
  return report
}

function announceGrillOutcome(label: string, report: GrillGateReport): void {
  if (report.authorDecisions?.length) {
    pushLog(report.decisionResolution?.mode === 'auto-recommended'
      ? `完全访问：${label}有 ${report.authorDecisions.length} 项根本取舍，由构建者与拷问顾问按暂定推荐落定并留痕`
      : `${label}有 ${report.authorDecisions.length} 项根本取舍需要作者定夺，已收拢到质量门一次呈现`)
  }
  if (report.converged) {
    pushLog(`拷问官 ${label} 对抗闭环：${report.rounds} 轮质疑、${report.repairs} 轮修订后通过`)
    return
  }
  if (report.unresolvedHigh > 0) {
    pushLog(`【高危】拷问官 ${label} 轮尽：未闭环高危 ${report.unresolvedHigh} 处（共 ${report.unresolvedTotal} 处发现）`)
    pushLog(state.value.approvalMode === 'auto'
      ? `【高危】完全访问按约继续，但保留“未闭环高危 ${report.unresolvedHigh} 处”红色标记，供后续卷报追踪`
      : `【高危】逐步审批必须停靠：未闭环高危 ${report.unresolvedHigh} 处，等待用户定夺后再继续`)
    return
  }
  pushLog(`拷问官 ${label} 达到轮数上限：仍有 ${report.unresolvedTotal} 处非高危发现，保留报告继续`)
}

/**
 * canon 定点增量修订（A1-1 深化）：只重写被拷问点名的条目，其余原样保留。
 * 整份重新生成继承了初次生成的全部失败模式——v46 实测被"核心层输出被截断（17574 字）"
 * 一次判死。补丁输出小一个量级，截断风险随之下降；补丁不可用时回退整份重生成，能力不减。
 */
async function repairCanonByPatch(artifact: StoryCanon, issuesSummary: string, seed: AutoNovelSeed): Promise<StoryCanon | null> {
  // 只把被点名的相关切片喂回去（主键以此为准），不重述整份 canon
  // ★ 切片必须包含**校验器会检查的每一个字段**——v48 实测教训：
  // 明线段十段全是 stateDelta:{} / actions:''，而切片只喂了 id/goal/result，
  // 模型根本看不到这两个字段存在，被要求"补上四维变化"时无从下手，修订自然空转。
  const slice = JSON.stringify({
    cards: (artifact.cards || []).map(c => ({ name: c.name, role: c.role, motivation: c.motivation, engine: c.engine })),
    mysteries: artifact.mysteries || [],
    brightLine: (artifact.brightLine || []).map(b => ({
      id: b.id, goal: b.goal, actions: b.actions, result: b.result,
      stateDelta: b.stateDelta, readerEvents: b.readerEvents
    })),
    darkLine: (artifact.darkLine || []).map(d => ({
      id: d.id, surface: d.surface, intersections: d.intersections, revealBy: d.revealBy
    })),
    foreshadowPlan: artifact.foreshadowPlan || []
  }, null, 1)
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: buildCanonPatchSystemPrompt(),
    messages: [{ role: 'user', content: buildCanonPatchUserPrompt({ issuesSummary, canonSlice: slice }) }],
    temperature: 0.4,
    maxTokens: budgetFor('chapter', 'chronicler')
  }, 300_000, 'auto-canon-patch')
  if (!result.success) {
    pushLog(`canon 定点修订调用失败，回退整份重生成：${result.error || '未知错误'}`)
    return null
  }
  const cleaned = filterThinkingContent(result.content)
  const parsed = extractJsonFromText(cleaned)
  if (!parsed || typeof parsed !== 'object') {
    void writeSharedFile('canon_patch_last_failed.txt', cleaned.slice(0, 4000)).catch(() => { /* 诊断落盘失败不拦 */ })
    pushLog('canon 定点修订输出不可解析，回退整份重生成')
    return null
  }
  const merged = mergeCanonPatch(artifact, parsed)
  if (!merged.applied.length) {
    void writeSharedFile('canon_patch_last_failed.txt', cleaned.slice(0, 4000)).catch(() => { /* 诊断落盘失败不拦 */ })
    pushLog(`canon 定点修订没有落到任何条目上${merged.skipped.length ? `（跳过：${merged.skipped.join('、')}）` : ''}，回退整份重生成`)
    return null
  }
  pushLog(`canon 定点修订改动 ${merged.applied.length} 处：${merged.applied.slice(0, 6).join('、')}${merged.applied.length > 6 ? ' 等' : ''}`)
  if (merged.skipped.length) pushLog(`canon 定点修订跳过 ${merged.skipped.length} 项：${merged.skipped.join('、')}`)
  return coerceCanon(merged.canon, seed)
}

async function runStoryCanonGrillLoop(initial: StoryCanon, seed: AutoNovelSeed, bibleText: string): Promise<GrillLoopResult<StoryCanon>> {
  return runGrillLoop({
    initial,
    maxRounds: 3,
    // 程序护栏并入同一修订轮（卷纲早就这么做了，canon 一直没接）。
    //
    // v55 实测：checkPlotLines 抓到 6 项**真**缺陷（两条终局条件没有暗线服务、
    // 三条伏笔把兑现点写成暗线 id 且造成时序倒置、一条谜题没有伏笔服务），
    // 但它们只在 canon 定稿**之后**记了一行日志——没有任何回路去修。
    // 程序能确定性判死的问题，不该只当报表，要送进修订轮。
    critic: async artifact => {
      const modelAssessment = await grillStoryCanon(artifact, seed.targetChapters)
      const guardProblems = [
        ...checkPlotLines(artifact),
        ...checkStoryEngine(artifact),
        ...checkCharacterEngines(artifact)
      ]
      if (!guardProblems.length) return modelAssessment
      const guardIssues: GrillIssue[] = guardProblems.map(problem => ({
        severity: '高', branch: '程序护栏', where: 'canon 结构', problem, fix: '按护栏原文修正 canon 对应条目'
      }))
      const criticFailure: GrillIssue[] = modelAssessment.valid ? [] : [{
        severity: '高',
        branch: '拷问执行',
        where: 'canon 质量门',
        problem: modelAssessment.error || '模型拷问未产出可验证结果',
        fix: '保留程序护栏修订，并在下一轮重新执行模型拷问'
      }]
      return {
        ok: false,
        valid: true,
        issues: [...modelAssessment.issues, ...guardIssues, ...criticFailure],
        authorDecisions: modelAssessment.valid ? modelAssessment.authorDecisions : []
      }
    },
    repair: async (artifact, context) => {
      const patched = await repairCanonByPatch(artifact, context.summary, seed)
      return patched ?? await buildStoryCanonOnce(seed, bibleText, context.summary)
    },
    onAssessment: (round, maxRounds) => logGrillRound('canon', round, maxRounds),
    onRepairStart: context => logRepairSummary('canon', context.round, context.issues)
  })
}

type VolumeOutlineResult = { title: string; premise: string; power_system?: string; volumes: LongVolume[] }

async function runVolumeGrillLoop(
  initial: VolumeOutlineResult,
  seed: AutoNovelSeed,
  profileText: string,
  bibleText: string
): Promise<GrillLoopResult<VolumeOutlineResult>> {
  return runGrillLoop({
    initial,
    maxRounds: 2,
    critic: async artifact => {
      const modelAssessment = await grillVolumes(artifact.volumes, state.value.canon)
      const guardProblems = [
        ...checkVolumeGuardrails(artifact.volumes, seed.targetChapters),
        ...checkExactVolumeConstraints(artifact.volumes, seed)
      ]
      const guardIssues: GrillIssue[] = guardProblems.map(problem => ({
        severity: '高', branch: '程序护栏', where: '卷纲结构', problem, fix: '按护栏原文修正卷纲结构'
      }))
      if (guardIssues.length === 0) return modelAssessment
      const criticFailure: GrillIssue[] = modelAssessment.valid ? [] : [{
        severity: '高',
        branch: '拷问执行',
        where: '卷纲质量门',
        problem: modelAssessment.error || '模型拷问未产出可验证结果',
        fix: '保留程序护栏修订，并在下一轮重新执行模型拷问'
      }]
      return {
        ok: false,
        valid: true,
        issues: [...modelAssessment.issues, ...guardIssues, ...criticFailure],
        authorDecisions: modelAssessment.valid ? modelAssessment.authorDecisions : []
      }
    },
    repair: async (_artifact, context) => {
      const repaired = await callVolumeArchitectOnce(seed, profileText, bibleText, context.summary)
      assertOutlineCoverage(repaired.volumes.reduce((sum, volume) => sum + volume.chapters_target, 0), seed.targetChapters)
      const exactIssues = checkExactVolumeConstraints(repaired.volumes, seed)
      if (exactIssues.length) throw new Error(exactIssues.join('；'))
      return repaired
    },
    onAssessment: (round, maxRounds) => logGrillRound('卷纲', round, maxRounds),
    onRepairStart: context => logRepairSummary('卷纲', context.round, context.issues)
  })
}

/**
 * 终局条件账本核销（漏洞1）：每卷写完调一次 Auditor_Prime，据本卷各章摘要
 * 判定哪些终局条件在本卷新集齐（严格 JSON，只许从给定清单逐字选）。失败静默跳过。
 */
async function auditEndingConditions(finishedVolumeIndex: number): Promise<void> {
  const list = state.value.endingConditions || []
  const pending = list.filter(c => !c.met)
  if (!pending.length) return
  // 本卷覆盖的章节范围：按各卷实际章数累计定位
  let start = 0
  for (let v = 0; v < finishedVolumeIndex; v++) {
    start += state.value.volumes[v]?.chapters?.length || state.value.volumes[v]?.chapters_target || 0
  }
  const vol = state.value.volumes[finishedVolumeIndex]
  const volLen = vol?.chapters?.length || vol?.chapters_target || 0
  const summaries = state.value.chapters.slice(start, start + volLen)
    .map(c => `第${c.index + 1}章《${c.title}》：${c.summary || ''}`)
    .join('\n')
  if (!summaries) return
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Auditor_Prime', {
      system: '你是终局条件核销员。据本卷各章摘要，判断给定的终局条件清单里哪些在本卷新集齐（剧情上已兑现，不是「快要兑现」）。只许从给定清单逐字选，不许发明或改写。输出严格 JSON：{ "newlyMet": ["条件原文..."] }，没有就给空数组。★ 先出 JSON，不要写推演过程——推演会吃光输出预算导致 JSON 吐不出来。',
      messages: [{ role: 'user', content: `【终局条件清单（尚未集齐）】\n${pending.map(c => `- ${c.text}`).join('\n')}\n\n【本卷（第 ${finishedVolumeIndex + 1} 卷）各章摘要】\n${summaries}` }],
      temperature: 0.1, maxTokens: budgetFor('audit', 'auditor')
    }, 120_000, 'auto-ending-audit')
    if (!r.success) return
    const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
    const newlyMet: string[] = Array.isArray(parsed?.newlyMet) ? parsed.newlyMet.map(String) : []
    const pendingTexts = new Set(pending.map(c => c.text))
    const hits = newlyMet.filter(t => pendingTexts.has(t))
    if (!hits.length) return
    const atChapter = state.value.chapters.length
    state.value.endingConditions = list.map(c => (!c.met && hits.includes(c.text)) ? { ...c, met: true, metAtChapter: atChapter } : c)
    pushLog(`终局条件核销：第 ${finishedVolumeIndex + 1} 卷新集齐 ${hits.length} 条（${hits.map(t => t.slice(0, 30)).join('；')}）`)
    await persistState()
  } catch { /* 核销失败静默跳过：pending 仍在，下卷收尾再试 */ }
}

function finishedVolumeChapterRange(finishedVolumeIndex: number): { start: number; length: number } {
  let start = 0
  for (let index = 0; index < finishedVolumeIndex; index++) {
    start += state.value.volumes[index]?.chapters?.length || state.value.volumes[index]?.chapters_target || 0
  }
  const volume = state.value.volumes[finishedVolumeIndex]
  return { start, length: volume?.chapters?.length || volume?.chapters_target || 0 }
}

function invalidateVolumePlotLineAuditForChapter(chapterIndex: number): void {
  if (!state.value.volumes.length) return
  const { volumeIndex } = locateChapterInVolumes(state.value.volumes, chapterIndex)
  const volumeNumber = state.value.volumes[volumeIndex]?.number || volumeIndex + 1
  const next = removeVolumeAuditArtifacts(state.value.plotIntersectionLedger || [], state.value.volumePlotLineAudits || [], volumeNumber)
  if (!next.changed) return
  state.value.volumePlotLineAudits = next.audits
  state.value.plotIntersectionLedger = next.ledger
  pushLog(`第 ${volumeNumber} 卷正文已变化：旧明暗线核销作废，需在下次完卷/续跑时重审`)
}

async function saveVolumePlotLineAudit(report: VolumePlotLineAudit): Promise<void> {
  state.value.volumePlotLineAudits = [
    ...(state.value.volumePlotLineAudits || []).filter(item => item.volumeNumber !== report.volumeNumber),
    report
  ].sort((a, b) => a.volumeNumber - b.volumeNumber)
  const quality = report.status === 'passed'
    ? `计划交汇点 ${report.exposedCount}/${report.targetCount} 已露头，未发现提前揭遮`
    : `漏埋 ${report.missedCount}，提前揭遮 ${report.prematureRevealCount}，程序泄露命中 ${report.deterministicLeakCount}`
  pushLog(`第 ${report.volumeNumber} 卷明暗线核销：${quality}`)
  await persistState()
}

/**
 * 卷末明暗线核销：Auditor 可见完整隐藏侧，以正文证据逐项确认计划交汇点是否露头，
 * 并查找提前揭遮。核销结果只存 key/正文证据，truth 与 readerBlind 不进入史官或台账。
 */
/** 明暗线期 4：核销漏埋 → 外科手术式补写（只织暗示细节进现有场景，不加新真相）。
 *  每卷最多补 3 处、补完即记——不返工整章重写（成本与漂移都控住）。 */
async function repairMissedIntersections(
  finishedVolumeIndex: number,
  missed: Array<{ key: string; evidence: string }>,
  targets: ReturnType<typeof plannedIntersectionsForVolume>,
  chapters: Array<{ index: number; title: string; content: string }>
): Promise<string[]> {
  const repaired: string[] = []
  const canon = state.value.canon
  if (!canon || !missed.length) return repaired
  for (const miss of missed.slice(0, MAX_PLANTS_PER_VOLUME)) {
    const target = targets.find(t => t.key === miss.key)
    if (!target) continue
    // 按弧段找本章：segments 在卷内按章序比例切分（与切片同款映射）。
    // ★ 波及面保护（新）：原实现直接按段序比例取章，可能选到卷首——
    // 改一章会牵动其后所有已成稿章（它们是照着旧文写的）。
    // pickPlantChapter 取该弧段覆盖章里最靠后的一章，且下游超上限就不补，留人工。
    const volSegs = state.value.volumes[finishedVolumeIndex]?.segments || []
    const segIdx = volSegs.indexOf(target.segmentId)
    const segmentChapters = segIdx >= 0
      ? chapters
        .filter((_, pos) => Math.min(volSegs.length - 1, Math.floor(pos * volSegs.length / Math.max(1, chapters.length))) === segIdx)
        .map(c => c.index + 1)
      : chapters.slice(-1).map(c => c.index + 1)
    const pick = pickPlantChapter({
      segmentChapters,
      volumeChapters: chapters.map(c => c.index + 1)
    })
    if ('skip' in pick) {
      pushLog(`暗线补写跳过 ${miss.key}：${pick.skip}`)
      continue
    }
    const chapter = chapters.find(c => c.index + 1 === pick.chapter)
    if (!chapter) continue
    try {
      streamClient.reset()
      const r = await streamClient.invokeStream('Chronicler', {
        system: '你是听雪庐史官，执行暗线补写手术。只准把指定的暗线露头织进现有场景（加一两处暗示性细节/物件/对白一句），剧情事件、人物动机、其余对白、章尾钩子一字不许改，绝不写真相。输出完整正文。',
        messages: [{ role: 'user', content: `【需补的暗线露头】表面：${target.surface}（露头形式：${target.form}——${target.note}；此处读者只见：${target.readerSees}）
把这一处暗示织进下面的正文，其余内容原样保留：

${chapter.content}` }],
        temperature: 0.5, maxTokens: budgetFor('chapter', 'chronicler')
      }, 300_000, 'auto-intersection-repair')
      if (!r.success) continue
      const rawBody = filterThinkingContent(r.content)
      const firstNl = rawBody.indexOf(String.fromCharCode(10))
      const body = (rawBody.startsWith('#') && firstNl > 0 ? rawBody.slice(firstNl + 1) : rawBody).trim()
      // 上下限都要卡：只有下限时，把整章翻倍重写照样能通过（补写是外科手术不是重写）
      if (body.length < chapter.content.length * 0.8) continue  // 补写变缩写，不收
      if (body.length > chapter.content.length * 1.25) {
        pushLog(`暗线补写弃用 ${miss.key}：改动过大（${chapter.content.length} → ${body.length} 字），已按外科手术标准打回`)
        continue
      }
      const at = state.value.chapters.findIndex(c => c.index === chapter.index)
      if (at >= 0) {
        state.value.chapters = state.value.chapters.map((c, i) => i === at ? { ...c, content: body, wordCount: body.length, previousContent: c.content } : c)
        await persistState()
        try { await mirrorToPublishingState() } catch { /* 镜像失败不拦 */ }
        repaired.push(miss.key)
        pushLog(`暗线补写：${miss.key} 已织入第 ${chapter.index + 1} 章（外科手术，未动剧情）`)
      }
    } catch { /* 单处失败不拦其余 */ }
  }
  return repaired
}

async function auditVolumePlotLines(finishedVolumeIndex: number): Promise<void> {
  const canon = state.value.canon
  const volume = state.value.volumes[finishedVolumeIndex]
  if (!canon || !volume) return

  const volumeNumber = volume.number || finishedVolumeIndex + 1
  const { start, length } = finishedVolumeChapterRange(finishedVolumeIndex)
  const chapters = state.value.chapters.slice(start, start + length)
  const targets = plannedIntersectionsForVolume(canon, volume.segments || [])
  const evidence = buildVolumeAuditEvidence(chapters)
  const deterministicKeys = new Set<string>()
  const deterministicIssues: string[] = []
  const recordDeterministicIssue = (key: string, issue: string) => {
    if (deterministicKeys.has(key)) return
    deterministicKeys.add(key)
    deterministicIssues.push(issue)
  }
  for (let position = 0; position < chapters.length; position++) {
    const chapter = chapters[position]
    for (const marker of findEarlyLeaks(chapter.content, canon, finishedVolumeIndex, volumeNumber, { includeVillainPlan: false })) {
      recordDeterministicIssue(
        `early:${chapter.index}:${marker}`,
        `第 ${chapter.index + 1} 章提前点破未解锁谜底片段（隐藏侧证据已遮蔽）`
      )
    }
    for (const marker of findMaskLeaks(chapter.content, canon, state.value.volumes, finishedVolumeIndex, position, length)) {
      recordDeterministicIssue(
        `mask:${chapter.index}:${marker}`,
        `第 ${chapter.index + 1} 章越过暗线遮罩片段（隐藏侧证据已遮蔽）`
      )
    }
  }

  const now = new Date().toISOString()
  const previousExecutionAttempts = (state.value.volumePlotLineAudits || [])
    .find(item => item.volumeNumber === volumeNumber)?.executionAttempts || 0
  const baseReport = {
    volumeNumber,
    targetCount: targets.length,
    deterministicLeakCount: deterministicKeys.size,
    auditedAtChapter: state.value.chapters.length,
    updatedAt: now,
    executionFailed: false,
    executionAttempts: 0
  }
  if (!evidence) {
    await saveVolumePlotLineAudit({
      ...baseReport,
      executionFailed: true,
      executionAttempts: previousExecutionAttempts + 1,
      status: 'failed',
      exposedCount: 0,
      missedCount: 0,
      prematureRevealCount: 0,
      issues: ['卷末没有可审计的正文证据', ...deterministicIssues]
    })
    return
  }

  const darkEvents = canon.darkLine || []
  if (!darkEvents.length) {
    const issues = [...deterministicIssues]
    await saveVolumePlotLineAudit({
      ...baseReport,
      status: issues.length ? 'failed' : 'passed',
      exposedCount: 0,
      missedCount: 0,
      prematureRevealCount: 0,
      issues
    })
    return
  }

  try {
    const system = [
      '你是网文长篇的明暗线卷间核销员。你只做审计，不续写剧情。',
      '逐项核对 plannedIntersections：exposed 只要求正文落实公开的 surface/form/note/readerSees，不得要求出现 truth 或 readerBlind；暗示就是合理异常露头，不是揭开真相。计划或摘要声称会出现不算证据。',
      '检查 darkEvents：若正文在 revealBy 之前直接泄露 truth 或 readerBlind，记入 prematureReveals；正常的 surface、readerSees 与合理暗示不算泄露。',
      'checks 必须按给定 key 每项恰好返回一次，不得增删、改写 key。prematureReveals 只能引用给定 eventId。',
      'status 只允许 exposed 或 missed。exposed/prematureReveals 的 evidence 只能逐字复制正文中一小句，不加章节号、引号或解释；missed 的 evidence 固定写“未找到”。',
      '输出严格 JSON：{"checks":[{"key":"原 key","status":"exposed|missed","evidence":"正文原句或未找到"}],"prematureReveals":[{"eventId":"原 id","evidence":"正文原句"}]}。'
    ].join('\n')
    const baseContent = [
      `【核销卷】第 ${volumeNumber} 卷《${volume.title}》`,
      `【公开露头要求】\n${JSON.stringify(targets.map(target => ({ key: target.key, eventId: target.eventId, segmentId: target.segmentId, surface: target.surface, form: target.form, note: target.note, readerSees: target.readerSees })), null, 2)}`,
      `【完整暗线事件（仅供审计，禁止改写）】\n${JSON.stringify(darkEvents.map(event => ({ id: event.id, surface: event.surface, truth: event.truth, revealBy: event.revealBy, mask: event.mask })), null, 2)}`,
      `【本卷正文证据】\n${evidence}`
    ].join('\n\n')
    let parsed: ParsedVolumePlotAudit | null = null
    let parseError = ''
    for (let attempt = 1; attempt <= 2; attempt++) {
      streamClient.reset()
      const result = await streamClient.invokeStream('Auditor_Prime', {
        system,
        messages: [{
          role: 'user',
          content: `${baseContent}${parseError ? `\n\n【上次输出校验失败】${parseError}。这是最后一次纠正：严格按枚举和 key 重答完整 JSON。` : ''}`
        }],
        temperature: 0.1,
        maxTokens: Math.max(4096, targets.length * 320 + 2048)
      }, 180_000, `auto-plot-intersection-audit-${attempt}`)
      if (!result.success) {
        parseError = result.error || 'Auditor 调用失败'
        continue
      }
      parsed = parseVolumePlotAudit(
        extractJsonFromText(filterThinkingContent(result.content)),
        targets,
        darkEvents.map(event => event.id),
        [
          ...darkEvents.flatMap(event => [event.truth, event.mask?.readerBlind || '']),
          ...(canon.mysteries || []).map(mystery => mystery.answer),
          canon.villainPlan?.truePlan || ''
        ],
        chapters.map(chapter => chapter.content || '').join('\n\n')
      )
      if (parsed.valid) break
      parseError = parsed.error || 'Auditor 输出无法核验'
      parsed = null
    }
    if (!parsed) throw new Error(parseError || 'Auditor 两次均未完成核销')

    state.value.plotIntersectionLedger = mergeIntersectionLedger(
      state.value.plotIntersectionLedger || [],
      toIntersectionLedgerEntries(targets, parsed.checks, volumeNumber, state.value.chapters.length, now)
    )
    const missed = parsed.checks.filter(check => check.status === 'missed')
    const semanticIssues = [
      ...missed.map(check => `计划交汇点漏埋 ${check.key}：${check.evidence}`),
      ...parsed.prematureReveals.map(reveal => `暗线 ${reveal.eventId} 提前揭遮：${reveal.evidence}`)
    ]
    // 期 4：漏埋先补写再记档（补掉的不再算漏）
    const repairedKeys = await repairMissedIntersections(finishedVolumeIndex, missed, targets, chapters)
    const issues = [...semanticIssues.filter(i => !repairedKeys.some(k => i.includes(k))), ...deterministicIssues]
    if (repairedKeys.length) issues.push(`暗线补写完成 ${repairedKeys.length} 处：${repairedKeys.join('、')}（已织入正文）`)
    await saveVolumePlotLineAudit({
      ...baseReport,
      status: issues.length ? 'failed' : 'passed',
      exposedCount: parsed.checks.length - missed.length,
      missedCount: missed.length,
      prematureRevealCount: parsed.prematureReveals.length,
      issues
    })
  } catch (error) {
    await saveVolumePlotLineAudit({
      ...baseReport,
      executionFailed: true,
      executionAttempts: previousExecutionAttempts + 1,
      status: 'failed',
      exposedCount: 0,
      missedCount: 0,
      prematureRevealCount: 0,
      issues: [`明暗线 Auditor 未完成核销：${error instanceof Error ? error.message : String(error)}`, ...deterministicIssues]
    })
  }
}

function volumeAuditNeedsExecution(volumeNumber: number): boolean {
  const report = (state.value.volumePlotLineAudits || []).find(item => item.volumeNumber === volumeNumber)
  return shouldRetryVolumeAudit(report)
}

/** 断点续跑先修复缺失/执行失败的卷审计；语义上确实漏埋的失败报告保留，不反复烧模型。 */
async function auditCompletedVolumesNeedingRetry(): Promise<void> {
  let chapterEnd = 0
  for (let index = 0; index < state.value.volumes.length; index++) {
    const volume = state.value.volumes[index]
    const length = volume.chapters?.length || volume.chapters_target || 0
    chapterEnd += length
    if (length <= 0 || chapterEnd > state.value.chapters.length) break
    const volumeNumber = volume.number || index + 1
    if (!volumeAuditNeedsExecution(volumeNumber)) continue
    pushLog(`第 ${volumeNumber} 卷明暗线核销缺失或上次执行失败，续跑前自动补审`)
    await auditVolumePlotLines(index)
  }
}

/**
 * 洞1：中途登场角色达提级阈值 → 据其登场上下文补建完整角色卡并钉死。
 * 失败不致命（appearances 会继续涨，下一章自然重试）。
 */
async function promoteRosterCharacter(name: string, brief: string): Promise<void> {
  const canon = state.value.canon
  if (!canon || findCard(canon, name)) return
  // 登场上下文：含该角色名的近章摘要（最多 5 条）
  const contexts = state.value.chapters
    .filter(c => (c.summary || '').includes(name) || (c.content || '').includes(name))
    .slice(-5)
    .map(c => `第${c.index + 1}章《${c.title}》：${c.summary}`)
    .join('\n')
  const digest = canon.cards.slice(0, 12).map(c => {
    const attrs = Object.entries(c.attributes || {}).map(([k, v]) => `${k}:${v}`).join('，')
    return `- ${c.name}${attrs ? `【${attrs}】` : ''}`
  }).join('\n')
  streamClient.reset()
  const r = await streamClient.invokeStream('Architect', {
    system: buildPromoteCardSystemPrompt(),
    messages: [{ role: 'user', content: buildPromoteCardUserPrompt({ name, brief, contexts, existingCardsDigest: digest }) }],
    temperature: 0.5, maxTokens: budgetFor('audit', 'auditor')
  }, 120_000, 'auto-promote-card')
  if (!r.success) throw new Error(`提级建卡失败：${r.error || '未知错误'}`)
  const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
  if (!parsed || typeof parsed !== 'object' || !parsed.name) throw new Error('提级建卡输出无法解析')
  const card = coerceCard(parsed)
  if (!card.name) throw new Error('提级建卡缺 name')
  card.name = name // 强制沿用正文已用名，不许改名
  const next = { ...canon, cards: [...canon.cards, card], roster: canon.roster.map(e => e.name === name ? { ...e, hasCard: true } : e), updatedAt: new Date().toISOString() }
  state.value.canon = next
  await writeSharedFile(CANON_FILE, JSON.stringify(next, null, 2))
  pushLog(`角色提级建卡：${name}（登场达阈值，身份已钉死）`)
}

// ─── 短篇：原有 chronicler ─────────────────────────────────

/**
 * 伏笔台账（叙事债务层）：读共享工作区 foreshadow.json 里当前书的 open 条目，
 * 渲染成【未兑现伏笔】块给史官——长篇防"埋了就忘"。文件没有/没开书/读坏都当空。
 */
async function foreshadowPromptBlock(
  currentChapter: number,
  position: ForeshadowPromptPosition
): Promise<string> {
  const bookId = currentBookLibraryId()
  if (!bookId) return ''
  try {
    const raw = await readSharedFile(FORESHADOW_FILE)
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('伏笔台账根节点不是对象')
    const store = parsed as ForeshadowStore
    const list: ForeshadowEntry[] = Array.isArray(store?.[bookId]) ? store[bookId] : []
    const activated = activateForeshadowPlans(
      list,
      position.currentSegments || [],
      position.segmentOrder || [],
      currentChapter
    )
    if (activated !== list) {
      store[bookId] = activated
      await writeSharedFile(FORESHADOW_FILE, JSON.stringify(store, null, 2))
    }
    return formatForeshadowsForPrompt(activated, currentChapter, position)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/os error 2\b/i.test(message)) pushLog(`伏笔台账本章注入失败：${message}`)
    return ''
  }
}

async function callChronicler(
  chapter: AutoOutlineChapter,
  act: AutoOutlineAct,
  actIndex: number,
  outline: AutoOutline,
  previousChapters: AutoNovelChapter[],
  targetWords: number,
  extras?: { worldStateText?: string; volumeContext?: string; chapterInVolume?: string; snapshotText?: string },
  seed?: AutoNovelSeed,
  directive?: string,   // 批二：动机冲突返工等额外指令，追加在 user prompt 末尾
  opts?: { client?: ReturnType<typeof useAgentStream>; temperature?: number }  // 抽卡模式注入独立 stream 客户端 + 微抖温度，不传则用管线单例
): Promise<{ body: string; summary: string }> {
  const min = Math.max(800, Math.round(targetWords * 0.8))
  const max = Math.max(min + 200, Math.round(targetWords * 1.2))
  // 接通设色页的文风配置：之前自动模式从不读它，用户设了也不生效
  const factoryConfig = useFactoryConfigStore()
  if (!factoryConfig.loaded) {
    try { await factoryConfig.loadConfig() } catch { /* 加载失败用默认文风 */ }
  }
  const systemMsg = buildChroniclerSystemMsg(
    targetWords, min, max,
    factoryConfig.getStyleSystemMsg() || undefined,
    seed?.marketStyle || 'tomato'
  )
  const relevantText = `${chapter.title} ${chapter.summary} ${chapter.hook} ${chapter.cool_point} ${extras?.volumeContext || ''}`
  // 小观点：全局 + 当前卷 + 章级（软约束，硬设定优先）
  const vpBlock = formatViewpointsForPrompt(applicableViewpoints(state.value.viewpoints || [], state.value.currentVolumeIndex, false))
  // 伏笔台账：canon 计划到达 plantAt 才激活，payoffAt/末卷到期置顶；未来弧段不进史官。
  const fsLocation = locateChapterInVolumes(state.value.volumes, Math.max(0, chapter.number - 1))
  const fsVolume = state.value.volumes[fsLocation.volumeIndex]
  const fsSegments = segmentsForChapter(
    state.value.canon,
    state.value.volumes,
    fsLocation.volumeIndex,
    fsLocation.positionInVolume,
    fsVolume?.chapters?.length || fsVolume?.chapters_target || 0
  )
  const fsBlock = await foreshadowPromptBlock(chapter.number, {
    currentSegments: fsSegments,
    segmentOrder: state.value.canon?.brightLine?.map(segment => segment.id) || [],
    isFinalVolume: fsLocation.volumeIndex === state.value.volumes.length - 1
  })
  // 暗线状态：本卷暗线任务 + 可写谜底 + 未到期禁写清单（结局反推架构的暗线层）
  const hlBlock = (() => {
    const block = buildHiddenLineBlock(state.value.canon, state.value.volumes, state.value.currentVolumeIndex)
    return block ? `\n\n${block}` : ''
  })()
  // 三层反推架构·章层注入：本卷弧状态（明线）+ 本章双边冲突卡 + 本章节奏规则 + 登场人物动机卡
  const currentVol = state.value.volumes[state.value.currentVolumeIndex]
  const PACE_RULES: Record<ChapterPace, string> = {
    fast: '本章是【快章】：短段落、对话密、场景切换勤、章尾必须留强钩子（悬念/危机/反转直接顶到脸上）',
    slow: '本章是【慢章】：段落可稍长，重氛围、关系与伏笔，情绪要沉淀下来，章尾用软钩或余韵（不用强冲突收尾）',
    breath: '本章是【换气章】：大战/高潮后的过渡沉淀——收拾残局、人物消化情绪、埋下一段的引子，节奏介于快慢之间'
  }
  const threeLayerParts: string[] = []
  if (currentVol?.arcState) threeLayerParts.push(`【本卷弧状态（明线，本章要把它往前推）】${currentVol.arcState}`)
  if (chapter.conflictSides) threeLayerParts.push(`【本章双边冲突卡（冲突必须由双方的"想要"对撞生长，不许一方工具人化）】\n- 甲方想要：${chapter.conflictSides.a}\n- 乙方想要：${chapter.conflictSides.b}`)
  if (chapter.pace) threeLayerParts.push(`【本章节奏】${PACE_RULES[chapter.pace]}`)
  if (chapter.darkSlice) threeLayerParts.push(`【本章暗线切片（按露头形式暗示即可，切片之外的暗线信息你不掌握、不许编）】
${chapter.darkSlice}`)
  if (chapter.beats?.length) threeLayerParts.push(`【本章节拍表（按拍写，每拍做到位再进下一拍；爽点拍必须写出对应爽感）】
${chapter.beats.map((b, i) => `第${i + 1}拍（约${b.estWords}字·${b.function}·情绪=${b.emotion}${b.satisfactionType ? `·爽点=${b.satisfactionType}` : ''}）`).join(String.fromCharCode(10))}`)
  const motivationBlock = buildMotivationBlock(state.value.canon, currentVol?.key_characters || [])
  if (motivationBlock) threeLayerParts.push(motivationBlock)
  const tlBlock = threeLayerParts.length ? `\n\n${threeLayerParts.join('\n\n')}` : ''
  const userMsg = canonPromptBlock(relevantText, true) + vpBlock + fsBlock + hlBlock + tlBlock + buildStyleExemplarBlock(formatMethodsForPrompt(writingMethodsCache, getCurrentBookId())) + String.fromCharCode(10, 10) + buildChronicerUserPrompt(chapter, act, actIndex, outline, previousChapters, extras, seed)
    + (directive ? `\n\n${directive}` : '')

  const client = opts?.client ?? streamClient
  let optionalReworks = 0
  let terminalReworks = 0
  const invokeOnce = async (
    rework?: string,
    priority: 'optional' | 'terminal' = 'optional'
  ): Promise<{ body: string; summary: string }> => {
    if (rework) {
      if (priority === 'optional') {
        if (optionalReworks >= 1) throw new Error('专项返工预算已用完，交给终末联合闸')
        optionalReworks++
      } else {
        if (terminalReworks >= 2) throw new Error('终末联合返工预算已用完')
        terminalReworks++
      }
    }
    client.reset()
    const result = await client.invokeStream('Chronicler', {
      system: systemMsg,
      messages: [{ role: 'user', content: rework ? `${userMsg}\n\n${rework}` : userMsg }],
      temperature: opts?.temperature ?? 0.85,
      maxTokens: budgetFor('chapter', 'chronicler')
    }, 600_000, 'auto-chronicler')
    if (!result.success) {
      throw new Error(`史官调用失败：${result.error || '未知错误'}`)
    }
    const cleaned = filterThinkingContent(result.content)
    let { body, summary } = extractChapterSummary(cleaned)
    // 模型偶尔在正文开头输出 markdown 标题行（"# 章名"），藏本会显示原始井号
    body = body.replace(/^#{1,4}\s+[^\n]*\n+/, '').trim()
    // 卷末章模型爱写"第X卷《…》完。"——绕过了完结标记禁令，剥掉
    body = body.replace(/\n+第[〇零一二三四五六七八九十百0-9]{1,4}卷[^\n]{0,30}完[。.！]?\s*$/, '').trim()
    // 碎段确定性合并（v30/v31b 实测：prompt 与返工都管不住 v4-flash 的碎段习惯——程序兜底）：
    // 碎叙述占比超三成才动手，干净稿不动一个字
    const fragBefore = fragmentationStats(body, 20)
    if (fragBefore.fragRatio > 0.3 && fragBefore.narrativeParas >= 20) {
      const merged = mergeFragmentedParagraphs(body, 20, 60)
      const fragAfter = fragmentationStats(merged, 20)
      pushLog(`碎段合并器：≤20字碎叙述 ${fragBefore.fragParas} 段 → ${fragAfter.fragParas} 段（对白/长段未动）`)
      body = merged
    }
    // 破折号截断（每章留前 2 处，多余降级——模型对"全章≤2"的规则实测无视，197 处/15章）
    const dashResult = capEmDashes(body, 2)
    if (dashResult.capped > 0) {
      pushLog(`破折号截断：降级 ${dashResult.capped} 处（每章保留前 2 处）`)
      body = dashResult.text
    }
    const bodyWords = countProseCharacters(body)
    if (!body || bodyWords < 300) {
      throw new Error(`史官输出过短（${bodyWords}字），疑似失败`)
    }
    if (!summary) {
      // 摘要行缺失会让后续章节的衔接输入变薄（实测 ~6% 章缺摘要），降级自动生成
      summary = `结尾定格：${body.slice(-100).replace(/\s+/g, ' ')}`
    }
    return { body, summary }
  }

  // 字数硬闸门：prompt 层约束已被黑盒实测证明无效（目标 1000 字写出 2720 字）。
  // min/max 本身已经是目标字数的 ±20% 容差，不能再二次放宽。
  // 判定与择稿走 wordCountGate（与番外共用同一把尺，免得两套判定各自漂移）
  const inRange = (n: number) => inWordRange(n, min, max)
  let out = await invokeOnce()
  // 模型天生写长、一轮压不到位（尤其目标字数偏小时）——最多带反馈重写 2 次，每次取更接近区间的稿
  for (let wc = 1; !inRange(countProseCharacters(out.body)) && wc <= 2; wc++) {
    const currentWords = countProseCharacters(out.body)
    pushLog(`字数越界（${currentWords} 字，硬性区间 ${min}-${max}），第 ${wc}/2 次带反馈重写`)
    try {
      const retry = await invokeOnce(
        `【字数返工】你上一稿写了 ${currentWords} 字，硬性区间是 ${min}-${max} 字，这是不合格的。` +
        (currentWords > max
          ? `重写全章并大幅压缩到区间内：砍掉副线场景、合并对话、删除装饰性描写，只保留细纲要求的核心事件与钩子。宁可短，绝不能超 ${max} 字。`
          : `重写全章并扩写到区间内：增加事件密度与对话，不要注水描写。`) +
        `只输出正文和最后一行【摘要】。`
      )
      if (pickCloserToTarget(currentWords, countProseCharacters(retry.body), { min, max }) === 'candidate') out = retry
    } catch { break /* 返工失败就用当前稿 */ }
  }
  if (!inRange(countProseCharacters(out.body))) {
    pushLog(`字数返修后仍越界（${countProseCharacters(out.body)} 字），交给终末联合质量闸继续收敛`)
  }

  // 开头复述检测：本章开头原样复读上一章结尾（衔接铁律的机械兜底——prompt 明禁仍屡犯，
  // 真机实例：第二章开头逐字复制第一章末句"脚步声消失在走廊尽头"）。
  // 归一化去空白后，上一章结尾 80 字内任何 ≥12 字片段出现在本章开头 100 字即判复读。
  const previousContent = previousChapters[previousChapters.length - 1]?.content || ''
  const openingDuplicate = (body: string) => findOpeningDuplicate(previousContent, body)
  const prevTail = previousContent.replace(/\s+/g, '').slice(-80)
  if (prevTail.length >= 12) {
    const dupFrag = openingDuplicate(out.body)
    if (dupFrag) {
      pushLog('检出章首复述上一章结尾，返工重写开头')
      try {
        const redone = await invokeOnce(
          `【衔接返工】你这一稿的开头复述了上一章的结尾原文（"…${dupFrag}…"）——读者刚读过上一章，禁止重播。重写全章开头：直接从上一章结尾之后的下一个动作/画面接着写（承接事件与情绪，不承接文字），不许出现上一章末段的任何原句。正文其余部分保持。只输出正文和最后一行【摘要】。`
        )
        const redoneHead = redone.body.slice(0, 100).replace(/\s+/g, '')
        if (!redoneHead.includes(dupFrag.slice(0, 12))) out = redone
      } catch { /* 返工失败用当前稿 */ }
    }
  }

  // 短段落不是碎句瀑布。实跑后半卷出现连续上百段 2-8 字叙述，阅读感比长段更差。
  // 两次返工都只在确定性指标改善时采纳，避免为修分段改坏剧情后还倒退。
  let rhythm = analyzeProseRhythm(out.body)
  for (let attempt = 1; rhythm.fragmented && attempt <= 2; attempt++) {
    pushLog(`段落节奏硬闸：短叙述占 ${Math.round(rhythm.shortNarrativeRatio * 100)}%，最长连排 ${rhythm.maxConsecutiveShortNarrative} 段，返工第 ${attempt}/2 次`)
    try {
      const redone = await invokeOnce(
        `【段落节奏返工·必须修正】上一稿把短段落机械化成了碎句瀑布：短叙述占 ${Math.round(rhythm.shortNarrativeRatio * 100)}%，最长连续 ${rhythm.maxConsecutiveShortNarrative} 段。` +
        `${rhythm.sample.length ? `典型片段：${rhythm.sample.join(' / ')}。` : ''}` +
        `重写全章并保持剧情、信息、人物行为和章尾钩子不变。每个叙述段用一两句自然完整的话承载一个动作或意思，通常 20-80 字；把“她知道。然后。她转身。”这类相邻碎句合并，紧张处可以偶发短句，但不许连续八段。对话仍可独占一段。只输出正文和最后一行【摘要】。`
      )
      const nextRhythm = analyzeProseRhythm(redone.body)
      if (nextRhythm.penalty < rhythm.penalty) {
        out = redone
        rhythm = nextRhythm
      }
    } catch { break }
  }
  if (rhythm.fragmented) {
    pushLog(`段落节奏返修后仍偏碎（短叙述 ${Math.round(rhythm.shortNarrativeRatio * 100)}%，最长 ${rhythm.maxConsecutiveShortNarrative} 段），已保留指标较优稿并记入复核`)
  }

  // 去AI腔硬闸门：★★★★ prompt 禁令实测摁不住（实跑 20 章 77 处「不是A。是B。」），
  // 与字数同款——机械检测 + 引用原句返工重写（最多 2 次），取命中最少的稿
  const tellsOf = findContrastFrames
  let tells = tellsOf(out.body)
  for (let ta = 1; tells.length > 0 && ta <= 2; ta++) {
    pushLog(`AI 腔硬闸门：检出 ${tells.length} 处「否定—肯定」对比句，返工第 ${ta}/2 次`)
    try {
      const second = await invokeOnce(
        `【去AI腔返工·绝对指令】你上一稿出现了 ${tells.length} 处被绝对禁止的「否定—肯定」对比句式，原句如下：\n` +
        tells.slice(0, 10).map(x => `- ${x.replace(/\s+/g, '')}`).join('\n') +
        `\n重写全章：把上面每一处改为不含该模板的表达——删掉"不是X"半句、把 Y 当事实直接写（Y 开头不许用"是/而是/那是"），或换成动作/感官描写。其余剧情、对话、分段保持不变。只输出正文和最后一行【摘要】。`
      )
      const secondTells = tellsOf(second.body)
      if (secondTells.length < tells.length) {
        out = second
        tells = secondTells
      }
    } catch { break /* 返工失败用当前稿 */ }
  }
  if (tells.length > 0) {
    // 模型两轮返修仍摁不住的，机械切除兜底（收敛律：该句式不许带病提交）。
    // 拆段形删「不是X。」段与段首系词；同段形删"不是X，而是"，保留后半句事实。
    const stripped = stripContrastFrames(out.body)
    if (stripped.count > 0) {
      pushLog(`AI 腔返修后仍剩 ${tells.length} 处，机械切除 ${stripped.count} 处兜底`)
      out = { ...out, body: stripped.text }
    } else {
      pushLog(`AI 腔返修后仍剩 ${tells.length} 处，按最少的一稿收下（可用"重写本章"再洗）`)
    }
  }

  // 暗线泄露闸：未到期谜底不许点破（结局反推架构的确定性底线，防"剧情无脑"）
  const leaks = findEarlyLeaks(out.body, state.value.canon, state.value.currentVolumeIndex)
  if (leaks.length) {
    pushLog(`暗线泄露闸：检出 ${leaks.length} 处未到期暗线（${leaks.slice(0, 2).join('、')}），返工一次`)
    try {
      const redone = await invokeOnce(
        `【暗线返工】稿子里点破了未到期的暗线真相：${leaks.join('、')}——这些是后文才揭的谜底，本章只许埋不许点破。把涉及处改成暗示、侧写或欲言又止（读者只觉得"哪里不对"，不给答案），其余剧情与分段不动。只输出正文和最后一行【摘要】。`
      )
      const redoneLeaks = findEarlyLeaks(redone.body, state.value.canon, state.value.currentVolumeIndex)
      if (redoneLeaks.length < leaks.length) {
        out = redone
        if (redoneLeaks.length) pushLog(`暗线返工后仍剩 ${redoneLeaks.length} 处，按稿收下观察`)
      } else {
        pushLog('暗线返工未改善，按原稿收下观察')
      }
    } catch { /* 返工失败用当前稿 */ }
  }

  // 后一道 LLM 返工可能重新引入前一道缺陷。最终稿统一复检全部硬条件；两轮仍
  // 不合格就抛给外层整章重试，不能把“已经返工过”误当成“最终已经通过”。
  for (let attempt = 1; attempt <= 2; attempt++) {
    const surface = assessChapterSurfaceQuality(out.body, min, max)
    const finalLeaks = findEarlyLeaks(out.body, state.value.canon, state.value.currentVolumeIndex)
    const duplicate = openingDuplicate(out.body)
    if (surface.failureCount === 0 && finalLeaks.length === 0 && !duplicate) return out

    const issues = [
      !surface.wordsInRange ? `字数 ${surface.wordCount}，必须落在 ${min}-${max}` : '',
      surface.rhythm.fragmented
        ? `短叙述占 ${Math.round(surface.rhythm.shortNarrativeRatio * 100)}%，最长连续 ${surface.rhythm.maxConsecutiveShortNarrative} 段`
        : '',
      surface.contrastFrames.length ? `否定—肯定模板 ${surface.contrastFrames.length} 处` : '',
      finalLeaks.length ? `未到期暗线泄露 ${finalLeaks.length} 处` : '',
      duplicate ? `章首复述上章原文「${duplicate}」` : ''
    ].filter(Boolean)
    pushLog(`终末联合质量闸未过（${issues.join('；')}），返工第 ${attempt}/2 次`)
    try {
      // 返工指令带实证：碎片给出原句示例、越界给出精确删补量——空喊"别碎/别超"救不回来（真机 9 次尝试全挂）
      const evidence: string[] = []
      if (surface.rhythm.fragmented && surface.rhythm.sample.length) {
        evidence.push(`最碎的连续段落示例（必须合并或展开成自然完整句）：${surface.rhythm.sample.join(' / ')}`)
      }
      if (surface.wordCount > max) {
        evidence.push(`当前 ${surface.wordCount} 字，超出上限至少 ${surface.wordCount - max} 字——优先删重复解释、氛围描写与心理复述，剧情事件一步不许删`)
      } else if (surface.wordCount < min) {
        evidence.push(`当前 ${surface.wordCount} 字，距下限还差至少 ${min - surface.wordCount} 字——给现有场景补动作、对话与感官细节，不许加新事件`)
      }
      // 碎句专道（v30 实证：让模型"重写"它会用同样的碎法再写一遍）——
      // 有碎片化时指令改为"合并手术"：只准合并润色，不准重造段落，比自由重写成功率高
      const reworkDirective = surface.rhythm.fragmented
        ? `【节奏合并手术】当前稿最大问题是叙述段碎成十几个字一段（占比 ${Math.round(surface.rhythm.shortNarrativeRatio * 100)}%）。任务：把相邻的碎叙述段合并成自然完整的句段（每段 20-80 字、一段一个完整意思），只准合并与顺句，剧情事件、对白原句、人物动机、章尾钩子一字不许改，不许删除内容只许合并。${evidence.length ? '【最碎的段落示例，重点合并】' + evidence.join('；') : ''}其余要求：正文 ${min}-${max} 字；禁"不是X而是Y"及变体；未到期谜底只暗示；章首不复制上章原句。只输出正文和最后一行【摘要】。`
        : `【终末联合返工·每项都必须通过】当前稿仍有：${issues.join('；')}。重写完整章节，剧情事件、人物动机、信息边界与章尾钩子保持不变；` +
          `正文必须为 ${min}-${max} 字；叙述段通常用一两句自然完整的话，不得连续八段短碎句；删净“不是X而是Y”“不是X，是Y”及连排否定变体；` +
          `未到揭示卷的谜底只能暗示，不能点破；章首不得复制上章结尾原句。${evidence.length ? '【实证】' + evidence.join('；') : ''}只输出正文和最后一行【摘要】。`
      const redone = await invokeOnce(reworkDirective, 'terminal')
      const stripped = stripContrastFrames(redone.body)
      if (stripped.count) redone.body = stripped.text
      const nextSurface = assessChapterSurfaceQuality(redone.body, min, max)
      const nextLeaks = findEarlyLeaks(redone.body, state.value.canon, state.value.currentVolumeIndex)
      const currentScore = surface.score + finalLeaks.length * 10_000_000 + (duplicate ? 10_000_000 : 0)
      const nextScore = nextSurface.score + nextLeaks.length * 10_000_000 + (openingDuplicate(redone.body) ? 10_000_000 : 0)
      if (nextScore < currentScore) out = redone
    } catch { /* 终末返工失败由最终复检统一报错 */ }
  }

  const finalSurface = assessChapterSurfaceQuality(out.body, min, max)
  const finalLeaks = findEarlyLeaks(out.body, state.value.canon, state.value.currentVolumeIndex)
  const finalDuplicate = openingDuplicate(out.body)
  if (finalSurface.failureCount || finalLeaks.length || finalDuplicate) {
    const problems = [
      !finalSurface.wordsInRange ? `字数 ${finalSurface.wordCount}/${min}-${max}` : '',
      finalSurface.rhythm.fragmented ? `段落碎片化 penalty=${finalSurface.rhythm.penalty}` : '',
      finalSurface.contrastFrames.length ? `否定—肯定模板 ${finalSurface.contrastFrames.length} 处` : '',
      finalLeaks.length ? `未到期暗线泄露 ${finalLeaks.length} 处` : '',
      finalDuplicate ? '章首复述上章原文' : ''
    ].filter(Boolean)
    // 分级处置：剧情底线（泄露/对比模板/章首复述）不过就是废品，判死；
    // 文风问题（字数/碎片化）判死不划算——红标收下，留给精修工厂（真机 v11：一章挂掉整本书）
    const fatal = finalSurface.contrastFrames.length > 0 || finalLeaks.length > 0 || finalDuplicate
    const styleOnly = !finalSurface.wordsInRange || finalSurface.rhythm.fragmented
    if (!fatal && styleOnly) {
      pushLog(`终末联合质量闸红标收下（文风遗留，待精修）：${problems.join('；')}`)
      return out
    }
    throw new Error(`终末联合质量闸未通过：${problems.join('；')}`)
  }
  return out
}

async function auditChapterMotivation(
  chapterText: string,
  chapter: AutoOutlineChapter,
  volumeIndex: number,
  client = streamClient
): Promise<MotivationAuditResult> {
  const canon = state.value.canon
  if (!canon) return { ok: true, issues: [] }

  const volumeNames = state.value.volumes[volumeIndex]?.key_characters || []
  const mentionedNames = canon.cards
    .filter(card => chapterText.includes(card.name) || (card.aliases || []).some(alias => chapterText.includes(alias)))
    .map(card => card.name)
  const motivationBlock = buildMotivationBlock(canon, [...new Set([...volumeNames, ...mentionedNames])], { includeSecrets: true })
  if (!motivationBlock) return { ok: true, issues: [] }

  let lastError = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      client.reset()
      const response = await client.invokeStream('Auditor_Prime', {
        system: buildMotivationAuditSystemPrompt(),
        messages: [{ role: 'user', content: buildMotivationAuditUserPrompt({
          chapterText,
          motivationBlock,
          conflictSides: chapter.conflictSides
        }) }],
        temperature: 0.1,
        maxTokens: budgetFor('audit', 'auditor')
      }, 120_000, 'auto-motivation-audit')
      if (!response.success) throw new Error(response.error || '动机审计调用失败')
      const parsed = parseMotivationAudit(
        extractJsonFromText(filterThinkingContent(response.content)),
        chapterText
      )
      if (!parsed) throw new Error('动机审计结果结构无效或证据不在正文中')
      trackProgramGate('motivationAudit', parsed.issues.length)
      return parsed
    } catch (error: any) {
      lastError = error?.message || String(error)
      if (cancelRequested || classifyErrorKind(lastError) !== 'other') throw error
      pushLog(`动机审计第 ${attempt}/2 次无法采信：${lastError}`)
    }
  }
  // 审计员自己掉链子（JSON 结构坏/引证不原文）不该杀书——降级为"本章审计跳过"，
  // 红标进日志与质量闸统计，正文按现有稿继续（真机 v13：审计两次无法采信整本判死）
  trackProgramGate('motivationAudit', 0, true)
  pushLog(`动机审计两次无法采信，本章降级跳过审计（红标）：${lastError.slice(0, 80)}`)
  return { ok: true, issues: [], degraded: true }
}

/**
 * 章级情绪落点核销（G7.6 期2）：只核销不返工。
 * 逐拍核对 beatSheet 声明的情绪目标是否在正文兑现（证据必须是正文原句），
 * 爽点拍单独记；审计员自身失败降级跳过（红标，不杀书——与动机审计同款容忍）。
 */
async function auditChapterEmotion(chapterText: string, chapter: AutoOutlineChapter, client = streamClient): Promise<EmotionAuditResult> {
  const beats = chapter.beats || []
  if (!beats.length) return { beats: [] }
  let lastError = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      client.reset()
      const response = await client.invokeStream('Auditor_Prime', {
        system: buildEmotionAuditSystemPrompt(),
        messages: [{ role: 'user', content: buildEmotionAuditUserPrompt({ chapterText, beats }) }],
        temperature: 0.1,
        // v48 落盘诊断：2048 全被 <think> 推演吃光，JSON 还没吐就截断——审计降级的真正原因
        maxTokens: budgetFor('audit', 'auditor')
      }, 120_000, 'auto-emotion-audit')
      if (!response.success) throw new Error(response.error || '情绪核销调用失败')
      const rawJson = extractJsonFromText(filterThinkingContent(response.content))
      const parsed = parseEmotionAudit(rawJson, chapterText, beats.length)
      if (!parsed) throw new Error(`情绪核销不可采信：${explainEmotionAuditFailure(rawJson, chapterText, beats.length)}`)
      // 爽点类型从章纲节拍表按拍号回填（真机 v42：审计员输出 schema 里没有 satisfactionType，
      // tally 全 0——爽点配额空转， declared 永远是 0）
      for (const b of parsed.beats) {
        const ref = beats[b.index - 1]
        if (ref?.satisfactionType && !b.satisfactionType) b.satisfactionType = ref.satisfactionType
      }
      trackProgramGate('emotionAudit', undeliveredBeats(parsed).length)
      return parsed
    } catch (error: any) {
      lastError = error?.message || String(error)
      if (cancelRequested || classifyErrorKind(lastError) !== 'other') throw error
      pushLog(`情绪核销第 ${attempt}/2 次无法采信：${lastError}`)
    }
  }
  trackProgramGate('emotionAudit', 0, true)
  pushLog(`情绪核销两次无法采信，本章降级跳过核销（红标）：${lastError.slice(0, 80)}`)
  return { beats: [], degraded: true }
}

/**
 * 章级一致性审计（真机 v44 公子实测）：动机审计管"行为合不合理"，校雠官管"事实冲不冲突"——
 * 同一章内物件状态/性质/时间线/已知信息前后矛盾（兽核先入体又在口袋还冒出第二颗、
 * 前文发热后文冰凉、开篇三十七天后文活不过三天）。证据匹配走骨架三级，不杀书。
 */
async function auditChapterConsistency(chapterText: string, client = streamClient): Promise<ConsistencyAuditResult> {
  let lastError = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      client.reset()
      const response = await client.invokeStream('Auditor_Prime', {
        system: buildConsistencyAuditSystemPrompt(),
        messages: [{ role: 'user', content: buildConsistencyAuditUserPrompt(chapterText) }],
        temperature: 0.1,
        maxTokens: budgetFor('audit', 'auditor')
      }, 120_000, 'auto-consistency-audit')
      if (!response.success) throw new Error(response.error || '一致性审计调用失败')
      const rawJson = extractJsonFromText(filterThinkingContent(response.content))
      const parsed = parseConsistencyAudit(rawJson, chapterText)
      if (!parsed) {
        // 真机 v46 首章连挂：落盘模型原文，供诊断是结构病还是引证病（对齐 canon 惯例）
        void writeSharedFile('consistency_last_failed.txt', JSON.stringify(rawJson ?? filterThinkingContent(response.content)).slice(0, 4000)).catch(() => { /* 诊断落盘失败不拦 */ })
        throw new Error('一致性审计结果结构无效或证据不在正文中')
      }
      trackProgramGate('consistencyAudit', parsed.issues.length)
      return parsed
    } catch (error: any) {
      lastError = error?.message || String(error)
      if (cancelRequested || classifyErrorKind(lastError) !== 'other') throw error
      pushLog(`一致性审计第 ${attempt}/2 次无法采信：${lastError}`)
    }
  }
  trackProgramGate('consistencyAudit', 0, true)
  pushLog(`一致性审计两次无法采信，本章降级跳过（红标）：${lastError.slice(0, 80)}`)
  return { ok: true, issues: [], degraded: true }
}

/** 高危矛盾给一次带证返工；仍高危红标放行（不杀书，留给精修工厂）。 */
/** 质量闸最多几轮（末轮只复核不返工） */
const MAX_QUALITY_ROUNDS = 2

/**
 * 章级质量闸统一编排（公子 07-27 拍板）：**三审并发 → 发现合并 → 史官只改一次 → 复核**。
 *
 * 取代原来 校雠审→改 / 动机审→改 / 情绪审→改 的三条串行链。旧链两个毛病：
 * ① 史官被叫起来最多三次（chronicler 是最贵的调用）；
 * ② 每改一次前面的审计结论就作废（正文变了）——改 A 破 B 是必然的。
 * 合并之后史官同时看见全部问题，改出来是通盘协调的，不是三次局部手术叠加。
 *
 * 并发要点：共享的 streamClient 是模块级单例，一次只能跑一个调用（currentStreamId 会被覆盖），
 * 所以每一路自带 useAgentStream 实例——与 dispatchSubagent 同款做法。
 *
 * 保留的既有语义：**动机是硬闸**，返工后仍有中高风险要 throw（触发整章重写），
 * 校雠与情绪只红标放行。这条差别是三轮真机验收攒出来的，不能在合并时弄丢。
 */
async function enforceChapterQuality(
  chapterIndex: number,
  initial: { body: string; summary: string },
  chapter: AutoOutlineChapter,
  act: AutoOutlineAct,
  actIndex: number,
  outline: AutoOutline,
  previousChapters: AutoNovelChapter[],
  targetWords: number,
  extras: { worldStateText?: string; volumeContext?: string; chapterInVolume?: string; snapshotText?: string } | undefined,
  seed: AutoNovelSeed,
  volumeIndex: number
): Promise<{
  body: string; summary: string
  emotion: EmotionAuditResult | null; consistency: ConsistencyAuditResult | null
  reworkRounds: number; blockingFirstRound: number
  verification: VerificationSummary
}> {
  // v53 实测真 bug：原来 best 一个变量身兼两职（最优稿 + 下一轮输入），返工稿直接赋给它，
  // 下一轮评分更差时 `score < bestScore` 不成立、best 就停在那份更差的稿上，
  // 而随稿返回的审计仍是旧稿的——留档描述的不是保存下来的那一稿。
  // 与 v48 拷问循环那次是同一类错，现在由 bestDraftTracker 把两者分开记账。
  const tracker = createBestDraftTracker<{ body: string; summary: string }, {
    motivation: MotivationAuditResult; emotion: EmotionAuditResult | null;
    consistency: ConsistencyAuditResult | null; findings: AuditFinding[];
    verification: VerificationSummary
  }>(initial)
  let blockingFirstRound = 0

  for (let round = 1; round <= MAX_QUALITY_ROUNDS; round++) {
    const target = tracker.nextInput()
    const clients = [useAgentStream(), useAgentStream(), useAgentStream()]
    const started = Date.now()
    const [motivation, emotion, consistency] = await Promise.all([
      auditChapterMotivation(target.body, chapter, volumeIndex, clients[0]),
      chapter.beats?.length
        ? auditChapterEmotion(target.body, chapter, clients[1])
        : Promise.resolve(null as EmotionAuditResult | null),
      auditChapterConsistency(target.body, clients[2])
    ])
    pushLog(`第${chapterIndex + 1}章三审并发完成（${Math.round((Date.now() - started) / 1000)}s）`)

    const findings: AuditFinding[] = []
    for (const issue of blockingMotivationIssues(motivation)) {
      findings.push({
        dimension: 'motivation',
        severity: issue.severity === 'low' ? 'low' : issue.severity,
        problem: `${issue.who}：${issue.problem}`,
        evidence: issue.quote
      })
    }
    if (consistency && !consistency.degraded) {
      for (const issue of consistency.issues) {
        findings.push({ dimension: 'consistency', severity: issue.severity, problem: issue.problem, evidence: issue.quoteA })
      }
    }
    if (emotion && !emotion.degraded) {
      for (const beat of undeliveredBeats(emotion)) {
        findings.push({
          dimension: 'emotion',
          severity: 'medium',
          problem: `第${beat.index}拍应让读者感到「${beat.emotion}」${beat.satisfactionType ? `（爽点类型：${beat.satisfactionType}）` : ''}未兑现${beat.note ? `；审计意见：${beat.note}` : ''}`,
          evidence: ''
        })
      }
    }

    // ★ 审计 P1-5：审计员掉链子（degraded）原来按"零发现"处理，于是这一稿得 0 分——
    // **满分**。三个审计全挂的稿会赢过"全核验通过、只有一处低风险"的稿。
    // 改成字典序：先比核验全不全，再比问题多不多。未核验的稿不该当最佳稿。
    const verification = summarizeVerification({
      motivation: motivation.degraded ? 'degraded' : 'ok',
      emotion: !emotion ? 'skipped' : emotion.degraded ? 'degraded' : 'ok',
      consistency: !consistency ? 'skipped' : consistency.degraded ? 'degraded' : 'ok'
    })
    if (verification.unverifiedDimensions > 0) {
      pushLog(`第${chapterIndex + 1}章质量核验不完整（${verification.note}）——此稿按"未核验"参与择优，不冒充零问题`)
    }
    const findingScore = findings.reduce((sum, f) => sum + (f.severity === 'high' ? 5 : f.severity === 'medium' ? 2 : 1), 0)
    const rank = qualityRank({ unverifiedDimensions: verification.unverifiedDimensions, findingScore })
    if (round === 1) blockingFirstRound = findings.filter(f => f.severity === 'high').length
    tracker.observe(target, rank, { motivation, emotion, consistency, findings, verification })

    if (!findings.length) break
    if (round === MAX_QUALITY_ROUNDS) break   // 末轮只复核不再返工

    const merged = mergeAuditFindings(findings)
    pushLog(`第${chapterIndex + 1}章质量闸发现 ${findings.length} 项（动机/事实/情绪合并），一次返工`)
    try {
      const candidate = await callChronicler(
        chapter, act, actIndex, outline, previousChapters, targetWords, extras, seed, buildMergedDirective(merged)
      )
      if (state.value.canon) candidate.body = correctChapterAgainstCanon(candidate.body, state.value.canon).corrected
      candidate.body = fixParagraphStyle(candidate.body).fixed
      tracker.rework(candidate)   // 只换下一轮输入；这稿还没复核，没资格顶掉最优稿
    } catch (error: any) {
      pushLog(`第${chapterIndex + 1}章合并返工失败（沿用原稿）：${error?.message || error}`)
      break
    }
  }

  const chosen = tracker.bestPayload()
  const bestMotivation: MotivationAuditResult = chosen?.motivation ?? { ok: true, issues: [] }
  const bestEmotion = chosen?.emotion ?? null
  const bestConsistency = chosen?.consistency ?? null
  const bestFindings = chosen?.findings ?? []
  const best = tracker.best()
  for (const issue of bestMotivation.issues.filter(i => i.severity === 'low')) {
    pushLog(`动机审计低风险：${issue.who}：${issue.problem}`)
  }
  for (const f of bestFindings.filter(f => f.dimension === 'consistency')) {
    pushLog(`一致性${f.severity === 'high' ? '高危' : '低风险'}：${f.problem}`)
  }

  // 动机硬闸：返工后仍有中高风险 → 抛出，触发整章重写（既有语义，不在合并时弄丢）
  const remaining = blockingMotivationIssues(bestMotivation)
  if (remaining.length) {
    throw new Error(`动机质量闸返工后仍未通过：${remaining.slice(0, 2).map(i => `${i.who}-${i.problem}`).join('；')}`)
  }
  // ★ 审计 P1-5：一致性高危原来只写日志、稿子照样落进正文。返工后仍在的高危
  // 与动机同等对待——抛出触发整章重写。校雠官抓的是"老莫说纸烧了、后文说藏在
  // 档案室"这类硬矛盾（v48 实测），放进正文就是读者能直接看出的破绽。
  const remainingConsistency = bestConsistency && !bestConsistency.degraded
    ? blockingConsistencyIssues(bestConsistency)
    : []
  if (remainingConsistency.length) {
    throw new Error(`一致性质量闸返工后仍未通过：${remainingConsistency.slice(0, 2).map(i => i.problem).join('；')}`)
  }
  return {
    ...best, emotion: bestEmotion, consistency: bestConsistency,
    reworkRounds: tracker.reworkRounds(), blockingFirstRound,
    verification: chosen?.verification ?? { status: 'verified' as const, unverifiedDimensions: 0, note: '' }
  }
}



/**
 * 把长篇的 volumes 结构 flatten 成一个 AutoOutline（把每个 volume 当作一个 act）。
 * UI（阅读器 / 出版工厂）能沿用短篇的数据结构。
 */
function flattenLongOutline(
  bookMeta: { title: string; premise: string; power_system?: string; genre?: string; tone?: string; themes?: string[] },
  volumes: LongVolume[]
): AutoOutline {
  const acts: AutoOutlineAct[] = volumes.map(v => ({
    title: v.title,
    summary: `${v.opening} → ${v.climax} → ${v.hook_to_next}`,
    chapters: v.chapters ?? []
  }))
  const totalChapters = volumes.reduce((s, v) => s + (v.chapters?.length || 0), 0)
  return {
    title: bookMeta.title,
    genre: bookMeta.genre,
    tone: bookMeta.tone,
    themes: bookMeta.themes,
    premise: bookMeta.premise,
    power_system: bookMeta.power_system,
    target_chapters: totalChapters,
    acts
  }
}

/** 把一份写好的稿子（body/summary）写回第 index 章的 state + 持久化 + 镜像。canon 校正在调用前做过则不重复。 */
async function applyChapterDraft(index: number, draft: { body: string; summary: string }, title: string) {
  const st = state.value
  const next = [...st.chapters]
  // 重写覆盖前留存旧稿供撤销（首次写入无旧稿则不留）
  const prev = st.chapters[index]?.content
  next[index] = { index, title, content: draft.body, summary: draft.summary, wordCount: countProseCharacters(draft.body), writtenAt: new Date().toISOString(), previousContent: prev && prev.trim() ? prev : undefined }
  st.chapters = next
  if (prev && prev !== draft.body) invalidateVolumePlotLineAuditForChapter(index)
  await persistState()
  try { await mirrorToPublishingState() } catch { /* 忽略 */ }
}

/** 定向重生成一章（不置 running，供 UI 的 regenerateChapter 与续跑补占位章复用）。注入 canon 保证与全书一致。
 *  directive：可选的重写指令（如"打斗写激烈些"），追加到史官 prompt 末尾。 */
async function regenerateChapterCore(index: number, directive?: string) {
  const st = state.value
  if (index < 0 || index >= st.chapters.length || !st.seed || !st.outline) return
  const flat = flattenChapters(st.outline)
  const chap = flat[index]
  if (!chap) return
  let actIndex = 0, cum = 0
  for (let a = 0; a < st.outline.acts.length; a++) {
    if (index < cum + st.outline.acts[a].chapters.length) { actIndex = a; break }
    cum += st.outline.acts[a].chapters.length
  }
  const prev = st.chapters.slice(Math.max(0, index - 3), index)
  pushLog(`重写第 ${index + 1} 章…${directive ? `（指令：${directive.slice(0, 30)}）` : ''}`)
  const written = await callChronicler(chap, st.outline.acts[actIndex], actIndex, st.outline, prev, st.seed.targetWordsPerChapter, undefined, st.seed, directive)
  if (st.canon) { const fix = correctChapterAgainstCanon(written.body, st.canon); written.body = fix.corrected }
  await applyChapterDraft(index, written, chap.title)
  pushLog(`第 ${index + 1} 章已重写（${countProseCharacters(written.body)} 字）`)
}

const DRAW_CANDIDATE_MAX = 3
const DRAW_TEMPERATURES = [0.8, 0.85, 0.9]

/**
 * 抽卡模式：并行生成同一章的多份候选稿，不写入 state，供用户挑选后用 applyChapterDraft 换上。
 * 复用 regenerateChapterCore 的上下文组装逻辑（act 定位 + 前情 3 章），但每份候选独立
 * useAgentStream 实例（module 级 streamClient 是单例，并发调用会互相踩状态）+ 各自微抖温度。
 * 要求管线空闲：running 期间占用会与主管线抢共享状态，直接拒绝。
 */
async function draftChapterCandidates(chapterIndex: number, count: number): Promise<Array<{ body: string; summary: string }>> {
  if (running.value) throw new Error('管线正在跑，抽卡请等当前操作结束')
  const st = state.value
  const index = chapterIndex
  if (index < 0 || index >= st.chapters.length || !st.seed || !st.outline) {
    throw new Error(`没有第 ${chapterIndex + 1} 章可抽`)
  }
  const flat = flattenChapters(st.outline)
  const chap = flat[index]
  if (!chap) throw new Error(`没有第 ${chapterIndex + 1} 章可抽`)
  let actIndex = 0, cum = 0
  for (let a = 0; a < st.outline.acts.length; a++) {
    if (index < cum + st.outline.acts[a].chapters.length) { actIndex = a; break }
    cum += st.outline.acts[a].chapters.length
  }
  const act = st.outline.acts[actIndex]
  const prev = st.chapters.slice(Math.max(0, index - 3), index)
  const n = Math.max(1, Math.min(DRAW_CANDIDATE_MAX, Math.floor(count) || DRAW_CANDIDATE_MAX))

  running.value = true
  pushLog(`第 ${index + 1} 章抽卡：并行请 ${n} 位史官各写一稿…`)
  try {
    const results = await Promise.allSettled(
      Array.from({ length: n }, (_, i) =>
        callChronicler(
          chap, act, actIndex, st.outline!, prev, st.seed!.targetWordsPerChapter,
          undefined, st.seed!, undefined,
          { client: useAgentStream(), temperature: DRAW_TEMPERATURES[i] ?? DRAW_TEMPERATURES[DRAW_TEMPERATURES.length - 1] }
        )
      )
    )
    const candidates = results
      .filter((r): r is PromiseFulfilledResult<{ body: string; summary: string }> => r.status === 'fulfilled')
      .map(r => {
        const draft = r.value
        if (st.canon) { const fix = correctChapterAgainstCanon(draft.body, st.canon); draft.body = fix.corrected }
        return draft
      })
    if (!candidates.length) {
      const firstError = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      throw new Error(`抽卡全部失败：${firstError?.reason?.message || firstError?.reason || '未知错误'}`)
    }
    pushLog(`第 ${index + 1} 章抽卡完成：${candidates.length}/${n} 稿成功`)
    return candidates
  } finally {
    running.value = false
  }
}

async function runPipeline() {
  const myRun = ++runSeq
  const stale = () => myRun !== runSeq
  running.value = true
  pauseRequested = false
  cancelRequested = false
  const seed = state.value.seed
  if (!seed) { running.value = false; return }
  // 写法资产池：每次开跑/续跑刷新一次（公子可能在两轮之间改了启停或加了新手法）
  await refreshWritingMethods()

  try {
    let { profileText, bibleText, hasBible } = await loadStudioContext()

    // Phase -2（G13 创意竞技场）：定调之前先发散——5-8 方向→同质淘汰→三强决赛→选定主方向。
    // 禁止把推导者第一次想到的答案直接当全书根基（SK-FORGE v4.0 采纳）。
    if (!state.value.arena) {
      state.value.phase = 'building-arena'
      state.value.progress = 0
      await persistState()
      pushLog('创意竞技场开赛：多方向发散、同质淘汰、三强决赛…')
      const arenaResult = await buildArena(seed)
      const autoPick = state.value.approvalMode === 'auto'
      state.value.arena = {
        finalists: arenaResult.finalists,
        recommended: arenaResult.recommended,
        chosenIndex: autoPick ? arenaResult.recommended : -1,
        rationale: arenaResult.rationale
      }
      await persistState()
      pushLog(`竞技场决赛：${formatArenaForLog(arenaResult)}｜理由：${arenaResult.rationale.slice(0, 80)}`)
      if (autoPick) {
        pushLog(`完全访问：按推荐选定方向「${arenaResult.finalists[arenaResult.recommended].name}」`)
      } else {
        state.value.phase = 'awaiting-arena-choice'
        await persistState()
        pushLog('竞技场决赛出稿，停靠等公子选主方向')
        running.value = false
        return
      }
    }

    // Phase -1（G7.5 定调追问层）：先定调，后长世界——元素提取→五问定调→定调文档为锚
    if (!state.value.tuning) {
      state.value.phase = 'building-tuning'
      state.value.progress = 0
      await persistState()
      pushLog('定调师起手：提取故事元素…')
      const tuningDoc = await buildTuningDoc(seed)
      state.value.tuning = tuningDoc
      await writeSharedFile('tuning.json', JSON.stringify(tuningDoc, null, 2))
      const tuningViolations = checkTuningDoc(tuningDoc)
      for (const v of tuningViolations) pushLog(`定调校验⚠ ${v}`)
      pushLog(`定调文档已定稿：道路=${tuningDoc.road.slice(0, 40)}…｜卖点=${tuningDoc.sellingPoint.manifestation.slice(0, 30)}…`)
      await persistState()
      // 驾驶/审批闸（与圣经同款语义）：定调出稿先停下来过目
      if (state.value.driver === 'agent' && state.value.approvalMode !== 'auto') {
        state.value.phase = 'awaiting-agent-step'
        await persistState()
        pushLog('驾驶模式：定调文档出稿，等砚秋审阅放行')
        running.value = false
        return
      }
      if (state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss') {
        state.value.phase = 'awaiting-bible-review'
        await persistState()
        pushLog('逐步审批：定调文档出稿，停靠等待过目')
        running.value = false
        return
      }
    }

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
        if (state.value.mode === 'long') {
          // 长篇 bible 是 chronicler 连贯性的关键依赖，静默降级会漂书
          throw new Error(`世界构建师失败（长篇不允许无 bible 继续）：${e?.message || e}`)
        }
        pushLog(`世界构建师失败：${e?.message || e}（短篇降级：不注入 bible 继续跑）`)
        bibleText = ''
      }
      await persistState()
      // 砚秋驾驶模式：圣经出稿先停在她手里（她审阅、向公子呈现，advance_pipeline 才继续）
      if (state.value.driver === 'agent' && state.value.approvalMode !== 'auto' && bibleText) {
        state.value.phase = 'awaiting-agent-step'
        await persistState()
        pushLog('驾驶模式：设定圣经出稿，等砚秋审阅放行')
        running.value = false
        return
      }
      // 逐步审批：圣经出稿即停靠，等用户过目后放行（resume 重入会跳过已建圣经继续）
      if ((state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss') && bibleText) {
        state.value.phase = 'awaiting-bible-review'
        await persistState()
        pushLog('逐步审批：设定圣经出稿，停靠等待过目')
        running.value = false
        return
      }
    }

    // Phase 0.5: 前置定稿故事 canon（家谱/角色/动机/反派计划），供全书注入
    if (!state.value.canon) {
      state.value.phase = 'building-canon'
      await persistState()
      pushLog('总设定师：前置定稿故事 canon（全部主次角色卡/动机/反派计划）…')
      try {
        let canon = await buildStoryCanon(seed, bibleText)
        const review = await reviewStoryCanon(canon)
        if (review.issues.length) {
          pushLog(`监制审表发现 ${review.issues.length} 处：${review.issues.slice(0, 3).map((i: any) => i.problem || i.where).join('；')}`)
        }
        const relConflicts = checkRelationConsistency(canon)
        if (relConflicts.length) pushLog(`关系图检出 ${relConflicts.length} 处矛盾：${relConflicts.slice(0, 3).map(c => `${c.subject}(${c.problem})`).join('；')}`)
        const canonGrill = await runStoryCanonGrillLoop(canon, seed, bibleText)
        canon = canonGrill.artifact
        announceGrillOutcome('canon', saveGrillReport('canon', 3, canonGrill))
        // 明暗线程序校验升级修订轮（真机 v22：暗线被错写成明线段、darkLine 空，校验只进日志挡不住）
        const plotViolations = checkPlotLines(canon)
        if (plotViolations.length) {
          const directive = '【上轮 canon 的明暗线程序校验违规，本次必须逐条修正】' + String.fromCharCode(10)
            + plotViolations.map(v => '- ' + v).join(String.fromCharCode(10))
          try {
            // 先走定点补丁（体积小、截断风险低），不可用再回退整份重生成
            const patched = await repairCanonByPatch(canon, directive, seed)
            const repaired = patched ?? await buildStoryCanonOnce(seed, bibleText, directive)
            const left = checkPlotLines(repaired)
            // 只在真的更干净时才采纳：旧实现无条件 canon = repaired，
            // 返工把违规改多了照样收下（各程序闸统一走 pickCleanerDraft）
            const choice = pickCleanerDraft(
              { artifact: canon, violations: plotViolations },
              { artifact: repaired, violations: left }
            )
            canon = choice.artifact
            pushLog(choice.improved
              ? `明暗线校验修订轮：违规 ${plotViolations.length} → ${left.length} 处，采纳返工稿`
              : `明暗线校验修订轮未改善（${plotViolations.length} → ${left.length} 处），沿用原稿`)
          } catch (e: any) { pushLog(`明暗线校验修订轮失败（沿用首稿）：${e?.message || e}`) }
        }
        state.value.canon = canon
        // 终局条件账本初始化（漏洞1）：全部未集齐，之后每卷收尾由 Auditor 核销
        state.value.endingConditions = (canon.endingPlan?.conditionList || []).map(text => ({ text, met: false }))
        await writeSharedFile(CANON_FILE, JSON.stringify(canon, null, 2))
        await finalizeCanonPlanningArtifacts(canon)
        pushLog(`故事 canon 已定稿：${canon.cards.length} 张角色卡，主角=${canon.protagonist}`)
        await persistState()
        // 砚秋驾驶模式：canon 出稿先停在她手里（auto 不停车，里程碑播报）
        if (state.value.driver === 'agent' && state.value.approvalMode !== 'auto') {
          state.value.phase = 'awaiting-agent-step'
          await persistState()
          pushLog('驾驶模式：故事圣经出稿，等砚秋审阅放行')
          running.value = false
          return
        }
        // 评审闸门：开了就停下等用户 approveCanon()；逐步审批模式强制停
        if ((state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss')) {
          state.value.phase = 'awaiting-canon-review'
          await persistState()
          running.value = false
          return
        }
      } catch (e: any) {
        if (state.value.mode === 'long') throw new Error(`故事 canon 失败（长篇不允许无 canon）：${e?.message || e}`)
        pushLog(`故事 canon 失败：${e?.message || e}（短篇降级：无 canon 继续）`)
      }
    }

    // 覆盖 authored 预载入与 canon 人工修改后的重入；指纹相同只做幂等台账同步，不重复计数。
    if (state.value.canon) await finalizeCanonPlanningArtifacts(state.value.canon)

    // 洞8：有角色卡后，注入的圣经文本去掉人物段（人物唯一权威=canon），
    // 只保留世界（规则/派系/物品/时间线）
    if (state.value.canon) bibleText = stripBibleCharacterSection(bibleText)

    // Phase 1: 大纲（模式分叉）
    if (state.value.mode === 'long') {
      // 长篇：先出卷纲
      if (state.value.volumes.length === 0) {
        state.value.phase = 'planning-outline'
        state.value.progress = 0
        await persistState()
        pushLog('长篇模式：卷纲编剧起手…')
        let volResult = await callVolumeArchitect(seed, profileText, bibleText)
        const volumeGrill = await runVolumeGrillLoop(volResult, seed, profileText, bibleText)
        volResult = volumeGrill.artifact
        const exactIssues = checkExactVolumeConstraints(volResult.volumes, seed)
        if (exactIssues.length) {
          throw new Error(`卷纲违反用户不可改规模约束：${exactIssues.join('；')}`)
        }
        state.value.volumes = volResult.volumes
        announceGrillOutcome('卷纲', saveGrillReport('outline', 2, volumeGrill))
        state.value.outline = flattenLongOutline({
          title: volResult.title,
          premise: volResult.premise,
          power_system: volResult.power_system,
          genre: seed.genre,
          tone: seed.tone,
          themes: seed.themes
        }, state.value.volumes)
        const totalPlanned = state.value.volumes.reduce((s, v) => s + v.chapters_target, 0)
        assertOutlineCoverage(totalPlanned, seed.targetChapters)
        state.value.totalChapters = totalPlanned
        pushLog(`卷纲完成：${state.value.volumes.length} 卷、目标 ${totalPlanned} 章`)
        await persistState()
        // 砚秋驾驶模式：卷纲出稿先停在她手里（auto 不停车，里程碑播报）
        if (state.value.driver === 'agent' && state.value.approvalMode !== 'auto') {
          state.value.phase = 'awaiting-agent-step'
          await persistState()
          pushLog('驾驶模式：卷纲出稿，等砚秋审阅放行')
          running.value = false
          return
        }
        // 逐步审批：卷纲出稿即停靠（resume 重入时 volumes 已在，跳过重建）
        if ((state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss')) {
          state.value.phase = 'awaiting-outline-review'
          await persistState()
          pushLog('逐步审批：卷纲出稿，停靠等待过目')
          running.value = false
          return
        }
      }
    } else if (!state.value.outline) {
      // 短篇：一次性 flat outline
      state.value.phase = 'planning-outline'
      state.value.progress = 0
      await persistState()
      state.value.outline = await callArchitect(seed, profileText, bibleText)
      const flatCount = flattenChapters(state.value.outline).length
      assertOutlineCoverage(flatCount, seed.targetChapters)
      pushLog(`大纲完成：${state.value.outline.acts.length} 卷、${flatCount} 章`)
      state.value.totalChapters = flatCount
      await persistState()
      // 砚秋驾驶模式：大纲出稿先停在她手里（auto 不停车，里程碑播报）
      if (state.value.driver === 'agent' && state.value.approvalMode !== 'auto') {
        state.value.phase = 'awaiting-agent-step'
        await persistState()
        pushLog('驾驶模式：大纲出稿，等砚秋审阅放行')
        running.value = false
        return
      }
      // 逐步审批：大纲出稿即停靠
      if ((state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss')) {
        state.value.phase = 'awaiting-outline-review'
        await persistState()
        pushLog('逐步审批：大纲出稿，停靠等待过目')
        running.value = false
        return
      }
    }

    // Phase 2: 逐章（长篇按卷 lazy 展开）
    // G8 期3 并发闸：同时写正文的书 <=2。规划相位不取令牌（一次性大调用、彼此隔得远），
    // 会打满账号配额的是逐章那条连续长流；v50 实测一次 529 就够杀掉整本书。
    // 排队期间本书停在这里等，不占模型也不报错——公子在任务面板看得到"排队中"。
    if (!writerToken) {
      const waitingAhead = writerGate.active().filter(id => id !== (instanceBookId || '')).length
      if (waitingAhead >= MAX_CONCURRENT_WRITERS) pushLog(`并发闸：已有 ${waitingAhead} 本书在写正文，本书排队等待`)
      writerToken = await writerGate.acquire(instanceBookId || 'anonymous')
    }
    state.value.phase = 'writing-chapters'
    const isLong = state.value.mode === 'long'

    if (isLong) {
      // 长篇：outline 是 flatten 视图，实际数据来自 volumes；确保当前卷已展开
      state.value.outline = flattenLongOutline({
        title: state.value.outline!.title,
        premise: state.value.outline!.premise,
        power_system: state.value.outline!.power_system,
        genre: seed.genre,
        tone: seed.tone,
        themes: seed.themes
      }, state.value.volumes)
    }

    let outline = state.value.outline!
    let flat = flattenChapters(outline)
    let consecutiveArchivistFailures = 0

    // 长篇：先统计已展开的章数；未展开时 totalChapters 用目标数
    if (isLong) {
      const plannedTotal = state.value.volumes.reduce((s, v) => s + v.chapters_target, 0)
      state.value.totalChapters = plannedTotal
      await auditCompletedVolumesNeedingRetry()
    } else {
      state.value.totalChapters = flat.length
    }

    /** 长篇模式下：找到 i 章所在的卷（0-based）+ 卷内相对位置 */
    function locateVolume(chapterIndex: number): { volumeIndex: number; positionInVolume: number } {
      return locateChapterInVolumes(state.value.volumes, chapterIndex)
    }

    // resume：跳过已写过的章
    // 兼容旧版占位坏章：必须先补齐才能续写，否则后文会在断章上继续。
    for (let k = 0; k < state.value.chapters.length; k++) {
      if (stale() || cancelRequested) break
      const c = state.value.chapters[k]
      if ((!c.content || c.summary === '[生成失败]') && state.value.outline) {
        pushLog(`发现占位坏章第 ${k + 1}，重生成`)
        try {
          await regenerateChapterCore(k)
        } catch (e: any) {
          throw new Error(`补第 ${k + 1} 章失败，不能跳过续写：${e?.message || e}`)
        }
      }
    }

    const startIndex = state.value.chapters.length
    for (let i = startIndex; i < state.value.totalChapters; i++) {
      if (stale()) return
      if (cancelRequested) {
        pushLog('已取消')
        state.value.phase = 'idle'
        await persistState()
        running.value = false
        return
      }
      if (pauseRequested) {
        state.value.phase = 'paused'
        await persistState()
        pushLog('已暂停，点"继续"恢复')
        while (pauseRequested && !cancelRequested && !stale()) {
          await new Promise(r => setTimeout(r, 300))
        }
        if (stale()) return
        if (cancelRequested) {
          pushLog('已取消')
          state.value.phase = 'idle'
          await persistState()
          running.value = false
          return
        }
      }
      state.value.phase = 'writing-chapters'
      state.value.currentChapter = i + 1

      // 长篇：lazy 展开当前卷（如果还没展开）
      let chronicerExtras: { worldStateText?: string; volumeContext?: string; chapterInVolume?: string; snapshotText?: string } | undefined
      if (isLong) {
        const loc = locateVolume(i)
        state.value.currentVolumeIndex = loc.volumeIndex
        const currentVolume = state.value.volumes[loc.volumeIndex]
        if (!currentVolume.chapters || currentVolume.chapters.length === 0) {
          state.value.phase = 'expanding-volume'
          await persistState()
          pushLog(`长篇：展开第 ${loc.volumeIndex + 1} 卷《${currentVolume.title}》的章纲（${currentVolume.chapters_target} 章）…`)
          try {
            await buildVolumeCanon(loc.volumeIndex, currentVolume)
            const lastCh = state.value.chapters[state.value.chapters.length - 1]
            // 摘要 + 结尾原文都给：只给 140 字摘要时，新卷首章会把上一卷末章
            // 的钩子场景静默跳过（实测 ch70→71 跳过了承诺给厄瑞斯的真相对话）
            const prevEnding = lastCh
              ? `摘要：${lastCh.summary || '(无)'}\n结尾原文：…${(lastCh.content || '').slice(-400)}`
              : ''
            const usedTitles = state.value.chapters.map(c => c.title)
            let expanded: AutoOutlineChapter[] | null = null
            let expandErr = ''
            // 分批展开（百万字阻断 A）：一次调用装不下 100+ 章的章纲（32768 上限 ×
            // beatSheet 后的单章体积），按批出再合并；15 章测试书是单批，行为不变。
            const batches = planExpansionBatches(currentVolume.chapters_target)
            if (batches.length > 1) {
              pushLog(`第 ${loc.volumeIndex + 1} 卷 ${currentVolume.chapters_target} 章超过单批上限，分 ${batches.length} 批展开`)
            }
            const collected: AutoOutlineChapter[][] = []
            const titleAccum = [...usedTitles]
            for (const [bi, b] of batches.entries()) {
              let batchOut: AutoOutlineChapter[] | null = null
              for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                  // 承接材料：本卷已展开批次的末几章摘要（首批没有，用上一卷末章）
                  const prior = collected.flat().slice(-3)
                    .map(c => `第${c.number}章《${c.title}》：${c.summary}`).join(String.fromCharCode(10))
                  const candidate = await callVolumeExpansion(
                    state.value.volumes, loc.volumeIndex,
                    state.value.outline!.title, bibleText, prevEnding, titleAccum,
                    batches.length > 1 ? { start: b.start, count: b.count, priorSummaries: prior } : undefined
                  )
                  // 少交章超过 20% 直接重试：收下会让 locateVolume（按目标数）
                  // 和 flat（按实际数）从这卷起整体错位
                  assertOutlineCoverage(candidate.length, b.count)
                  if (seed.volumeChapterTargets?.length && candidate.length !== b.count) {
                    throw new Error(`本批要求 ${b.count} 章，细纲实际仅 ${candidate.length} 章`)
                  }
                  batchOut = candidate
                  break
                } catch (e: any) {
                  expandErr = e?.message || String(e)
                  if (cancelRequested || stale()) break
                  const errKind = classifyErrorKind(expandErr)
                  if (errKind === 'overloaded') {
                    // 临时过载退避续命（v33：529 两连挂直接杀书）——等 45s 再试一轮，最多两轮
                    pushLog(`第 ${loc.volumeIndex + 1} 卷展开遇临时过载，45s 退避续命…`)
                    await new Promise(r => setTimeout(r, 45_000))
                    attempt--  // 过载轮不占 2 次预算
                    continue
                  }
                  if (errKind !== 'other') throw e
                  pushLog(`第 ${loc.volumeIndex + 1} 卷第 ${bi + 1}/${batches.length} 批展开第 ${attempt}/2 次失败：${expandErr}`)
                }
              }
              if (!batchOut) break
              collected.push(batchOut)
              titleAccum.push(...batchOut.map(c => c.title))
              if (batches.length > 1) {
                pushLog(`第 ${loc.volumeIndex + 1} 卷第 ${bi + 1}/${batches.length} 批已出 ${batchOut.length} 章`)
              }
            }
            if (collected.length === batches.length && batches.length > 0) {
              const merged = mergeExpandedBatches(collected)
              // 合并后仍按整卷口径复核覆盖率（分批不放松总量要求）
              assertOutlineCoverage(merged.length, currentVolume.chapters_target)
              expanded = merged
            }
            if (stale()) return
            if (!expanded) {
              if (cancelRequested) {
                pushLog('已取消')
                state.value.phase = 'idle'
                await persistState()
                running.value = false
                return
              }
              throw new Error(`卷 ${loc.volumeIndex + 1} 两次展开均失败：${expandErr}`)
            }
            if (expanded.length !== currentVolume.chapters_target) {
              // 80%-100% 的少交可以接受，但必须把 chapters_target 对齐到实际值，
              // 后续卷定位和总章数才不会漂移
              pushLog(`第 ${loc.volumeIndex + 1} 卷实际展开 ${expanded.length} 章（目标 ${currentVolume.chapters_target}），后续按实际数排布`)
              currentVolume.chapters_target = expanded.length
            }
            currentVolume.chapters = expanded
            state.value.volumes = [...state.value.volumes]
            state.value.outline = flattenLongOutline({
              title: state.value.outline!.title,
              premise: state.value.outline!.premise,
              power_system: state.value.outline!.power_system,
              genre: seed.genre,
              tone: seed.tone,
              themes: seed.themes
            }, state.value.volumes)
            outline = state.value.outline
            flat = flattenChapters(outline)
            state.value.totalChapters = state.value.volumes.reduce(
              (s, v) => s + (v.chapters?.length || v.chapters_target), 0
            )
            await persistState()
            pushLog(`第 ${loc.volumeIndex + 1} 卷章纲展开完成：${expanded.length} 章`)
            // G14 第三项：章纲停靠——开了这个开关就停在这里，正文一个字都不写
            if (state.value.chapterOutlineReview && state.value.approvalMode !== 'auto') {
              state.value.phase = 'awaiting-chapter-outline-review'
              await persistState()
              pushLog(`第 ${loc.volumeIndex + 1} 卷章纲已出，等公子过目后再动正文`)
              running.value = false
              return
            }
          } catch (e: any) {
            if (stale()) return
            const msg = e?.message || String(e)
            const kind = classifyErrorKind(msg)
            if (kind === 'insufficient-balance') {
              pushLog(`余额/额度不足，卷 ${loc.volumeIndex + 1} 无法展开。已保存到当前进度，充值完成后点"继续"续跑。`)
              state.value.phase = 'insufficient-balance'
            } else {
              pushLog(`第 ${loc.volumeIndex + 1} 卷展开失败：${msg}（终止管线）`)
              state.value.phase = 'error'
            }
            state.value.lastError = msg
            await persistState()
            running.value = false
            return
          }
          state.value.phase = 'writing-chapters'
        } else if (currentVolume.chapters.length !== currentVolume.chapters_target) {
          // 旧版本持久化下来的卷可能实际章数 ≠ 目标数，续跑前先对齐，防止错位
          currentVolume.chapters_target = currentVolume.chapters.length
          state.value.totalChapters = state.value.volumes.reduce(
            (s, v) => s + (v.chapters?.length || v.chapters_target), 0
          )
        }

        // 组装长篇专用 extras
        const worldStateText = state.value.worldState ? formatWorldStateForPrompt(state.value.worldState) : ''
        const volumeContext = `第 ${loc.volumeIndex + 1} 卷《${currentVolume.title}》
开篇：${currentVolume.opening}
中转：${currentVolume.midpoint}
高潮：${currentVolume.climax}
卷末钩子：${currentVolume.hook_to_next}
关键角色：${currentVolume.key_characters.join('、')}
核心冲突：${currentVolume.key_conflicts.join('、')}`
        const chapterInVolume = `第 ${loc.positionInVolume + 1} / ${currentVolume.chapters_target} 章（本卷中间位置：${Math.round((loc.positionInVolume + 1) / currentVolume.chapters_target * 100)}%）`
        const snapshotText = formatSnapshotsForPrompt(pickRecentSnapshots(state.value.stateSnapshots || []))
        chronicerExtras = { worldStateText, volumeContext, chapterInVolume, snapshotText }
      }

      const chapter = flat[i]
      // 找到 chapter 所在的 act
      let actIndex = 0
      let cumulative = 0
      for (let a = 0; a < outline.acts.length; a++) {
        if (i < cumulative + outline.acts[a].chapters.length) { actIndex = a; break }
        cumulative += outline.acts[a].chapters.length
      }
      const act = outline.acts[actIndex]

      pushLog(`第${i + 1}/${state.value.totalChapters}章《${chapter.title}》开写…`)
      const startMs = Date.now()
      const maxRetries = Math.max(1, state.value.retriesPerChapter)
      // 记下开写这一刻生效的章级观点：本章 prompt 只包含它们，章末也只消耗它们
      // （写作中途注入的留给下一章，不许被烧掉——用户注入后石沉大海是实测事故）
      const chapterVpIds = (state.value.viewpoints || []).filter(v => v.active && v.scope === 'chapter').map(v => v.id)
      let written: { body: string; summary: string } | null = null
      let lastErr = ''
      let lastErrKind: ReturnType<typeof classifyErrorKind> = 'other'
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          let candidate = await callChronicler(
            chapter, act, actIndex, outline, state.value.chapters, seed.targetWordsPerChapter, chronicerExtras, seed
          )
          if (state.value.canon) {
            const fix = correctChapterAgainstCanon(candidate.body, state.value.canon)
            if (fix.changes.length) {
              candidate.body = fix.corrected
              pushLog(`canonGuard 校正第 ${i + 1} 章 ${fix.changes.length} 处：${fix.changes.slice(0, 3).map(c => `${c.before}→${c.after}`).join('；')}`)
            }
          }
          // 段落文风确定性校正（公子实测 v39：prompt 里"一段一个句号/破折号≤2"没有牙齿，
          // 史官不当回事——学 canonGuard，写完直接程序拆段、限量破折号，日志留痕）
          const styleFix = fixParagraphStyle(candidate.body)
          if (styleFix.splitParagraphs || styleFix.dashesRemoved || styleFix.separatorLinesRemoved) {
            candidate.body = styleFix.fixed
            pushLog(`段落文风校正第 ${i + 1} 章：拆多句号叙述段 ${styleFix.splitParagraphs} 处（+${styleFix.extraParagraphs} 段）、破折号限量替换 ${styleFix.dashesRemoved} 处、删超额分隔符行 ${styleFix.separatorLinesRemoved} 行`)
          }
          // 情绪节奏红线（确定性，只红标）
          const flatlines = checkEmotionFlatlines(candidate.body)
          trackProgramGate('emotionFlatline', flatlines.length)
          for (const f of flatlines) pushLog(`情绪节奏红线⚠ ${f}`)

          // 句长节奏返工（独立于三审：确定性触发，改的是文风不是内容）
          if (needsRhythmRework(candidate.body)) {
            const before = analyzeSentenceRhythm(candidate.body)
            pushLog(`第${i + 1}章句长塌陷（长句 ${(before.longRatio * 100).toFixed(1)}%／中位 ${before.median} 字），定向返工一次`)
            try {
              const retry = await callChronicler(chapter, act, actIndex, outline, state.value.chapters, seed.targetWordsPerChapter, chronicerExtras, seed, buildRhythmDirective(before))
              if (state.value.canon) retry.body = correctChapterAgainstCanon(retry.body, state.value.canon).corrected
              retry.body = fixParagraphStyle(retry.body).fixed
              const after = analyzeSentenceRhythm(retry.body)
              // v51 真 bug 修复：原来只按长句比打分，结果返工把长句比拉高、中位却从 14 跌到 11
              // 也照收——稿子被改得更两极而不是整体右移。改用综合分（中位权重最高）。
              const gap = (r: typeof before) => Array.from({ length: Math.max(0, Math.round(rhythmScore(r))) }, (_, k) => String(k))
              const choice = pickCleanerDraft(
                { artifact: candidate, violations: gap(before) },
                { artifact: retry, violations: gap(after) }
              )
              candidate = choice.artifact
              // 综合分是**罚分**（离语料基准的距离），越低越好——v53 日志里"综合分 65→32"
              // 读起来像倒退，其实是改好了。写清楚，别让公子对着读数猜。
              pushLog(choice.improved
                ? `第${i + 1}章句长返工：长句 ${(before.longRatio * 100).toFixed(1)}%→${(after.longRatio * 100).toFixed(1)}%，中位 ${before.median}→${after.median}，偏离度 ${Math.round(rhythmScore(before))}→${Math.round(rhythmScore(after))}（越低越贴语料），采纳返工稿`
                : `第${i + 1}章句长返工未改善（偏离度 ${Math.round(rhythmScore(before))}→${Math.round(rhythmScore(after))}，越低越好；中位 ${before.median}→${after.median}），沿用原稿`)
            } catch (e: any) {
              pushLog(`第${i + 1}章句长返工失败（沿用原稿）：${e?.message || e}`)
            }
          }

          // ★ 三审并发 + 合并成一次返工（取代原来动机/情绪/校雠各审各改的三条串行链）
          const quality = await enforceChapterQuality(
            i, candidate, chapter, act, actIndex, outline, state.value.chapters,
            seed.targetWordsPerChapter, chronicerExtras, seed, state.value.currentVolumeIndex
          )
          candidate = { body: quality.body, summary: quality.summary }

          // 留档：校雠逐章记录（v46 教训——只进技能报告聚合数字就无法事后判误报）
          if (quality.consistency) {
            // v53 教训：reworked 曾写死 false、blockingBefore 取的却是返工**之后**的残留——
            // 字段名与取值对不上，事后根本判不了返工有没有生效（v46 立这份留档就是为了能判）。
            state.value.consistencyAudits = [
              ...state.value.consistencyAudits.filter(item => item.chapterIndex !== i),
              buildConsistencyAuditRecord({
                chapterIndex: i,
                audit: quality.consistency,
                reworked: quality.reworkRounds > 0,
                blockingBefore: quality.blockingFirstRound
              })
            ]
          }
          // 留档：情绪核销
          if (quality.emotion && !quality.emotion.degraded && quality.emotion.beats.length) {
            const missed = undeliveredBeats(quality.emotion)
            const tally = satisfactionTally(quality.emotion)
            state.value.emotionAudits.push({
              chapterIndex: i + 1,
              volumeNumber: state.value.currentVolumeIndex + 1,
              declared: tally.declared,
              delivered: tally.delivered,
              missedBeats: missed.map(b => `第${b.index}拍 ${b.emotion}`),
              flatlines: flatlines.length
            })
          }
          // ★ 审计 P1-5：核验不完整的章不许显示成"通过"——如实记一条红标
          if (quality.verification.status === 'unverified') {
            pushLog(`【红标】第${i + 1}章未能完成质量核验（${quality.verification.note}）：正文已采用，但这一章没有经过完整核验`)
          }
          written = candidate
          if (attempt > 1) pushLog(`第${i + 1}章第 ${attempt} 次尝试成功`)
          break
        } catch (e: any) {
          lastErr = e?.message || String(e)
          lastErrKind = classifyErrorKind(lastErr)
          // 用户取消/管线过期：这次失败是我们主动掐断的，别再重试烧钱
          if (cancelRequested || stale()) break
          pushLog(`第${i + 1}章第 ${attempt}/${maxRetries} 次尝试失败：${lastErr}`)
          // 余额不足 / auth 错重试没用，立刻跳出
          if (lastErrKind === 'insufficient-balance' || lastErrKind === 'auth' || lastErr.startsWith('动机审计连续失败')) break
          if (attempt < maxRetries) {
            // 指数退避 2s / 4s
            await new Promise(r => setTimeout(r, 2000 * attempt))
          }
        }
      }

      // 管线过期：reset 已强制作废本世代，什么都不许碰，直接退出
      if (stale()) return
      // 取消发生在本章调用期间：丢弃这章立刻退出（reset 可能已把状态换新，别往里塞旧章）
      if (cancelRequested) {
        pushLog('已取消')
        state.value.phase = 'idle'
        await persistState()
        running.value = false
        return
      }

      // 余额/auth 类不可恢复错误：不 mark chapter error，直接暂停整条管线让用户处理
      if (!written && (lastErrKind === 'insufficient-balance' || lastErrKind === 'auth')) {
        state.value.phase = lastErrKind === 'insufficient-balance' ? 'insufficient-balance' : 'error'
        state.value.lastError = lastErr
        if (lastErrKind === 'insufficient-balance') {
          pushLog(`余额/额度不足，第 ${i + 1} 章未写入。已保存到第 ${state.value.chapters.length} 章，充值完成后点"继续"续跑。`)
        } else {
          pushLog(`API 认证失败：${lastErr}（去设色页面检查 key）`)
        }
        await persistState()
        running.value = false
        return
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
          wordCount: countProseCharacters(written.body),
          writtenAt: new Date().toISOString()
        }
        state.value.chapters = [...state.value.chapters, finished]
        state.value.progress = (i + 1) / state.value.totalChapters
        overloadRetries = 0  // 写成一章即视为恢复正常，把退避预算还回去
        // 滚动快照：每满 5 章确定性存一格（不调模型，少一个失败模式）。
        // 史官注入只带最近 2 格——长程记忆覆盖面从 3 章扩到 13 章而体积几乎不变。
        if (isSnapshotDue(state.value.chapters.length)) {
          const snapshot = buildSnapshot(state.value.chapters, state.value.chapters.length)
          state.value.stateSnapshots = appendSnapshot(state.value.stateSnapshots || [], snapshot)
          pushLog(`已存第 ${snapshot.fromChapter}-${snapshot.toChapter} 章滚动摘要（共 ${state.value.stateSnapshots.length} 格）`)
        }
        // 章级小观点用一次即熄灭（留痕不删）——只熄灭真正进了本章 prompt 的那批
        state.value.viewpoints = consumeChapterViewpointsById(state.value.viewpoints || [], chapterVpIds)
        // 章 pace 落地校验（漏洞5，确定性只警告不打回）：快章看对白密度，慢章看章尾强钩
        const paceWarnings = checkChapterPace(chapter.pace, written.body)
        trackProgramGate('chapterPace', paceWarnings.length)
        for (const w of paceWarnings) pushLog(`第${i + 1}章节奏校验⚠ ${w}`)
        // G7.6 期3：三个确定性章级闸（beat 字数偏差 / 信息密度 / 章末钩），同样只红标不杀书
        const structureWarnings = [
          ...checkBeatWordDeviation(chapter.beats || [], countProseCharacters(written.body)),
          ...checkInfoDensity(written.body),
          ...checkChapterHook(written.body),
          ...checkSentenceRhythm(written.body)
        ]
        trackProgramGate('chapterStructure', structureWarnings.length)
        for (const w of structureWarnings) pushLog(`第${i + 1}章结构校验⚠ ${w}`)
        // 遮罩泄露闸（明暗线期 2，确定性只警告）：本章暗线的读者不可见侧片段出现在正文即点名
        const leakLoc = locateVolume(i)
        const leakVol = state.value.volumes[leakLoc.volumeIndex]
        const maskLeaks = findMaskLeaks(written.body, effectiveCanon(leakLoc.volumeIndex), state.value.volumes, leakLoc.volumeIndex, leakLoc.positionInVolume, leakVol?.chapters?.length || leakVol?.chapters_target || 0)
        trackProgramGate('maskLeak', maskLeaks.length)
        for (const leak of maskLeaks) pushLog(`第${i + 1}章遮罩泄露⚠ 暗线不可见侧片段「${leak}」出现在正文`)
        pushLog(`第${i + 1}章完成（${countProseCharacters(written.body)}字，用时 ${Math.round(durMs / 1000)}s）`)
        await persistState()

        // 每章实时镜像到出版状态：阅读器（藏本）随时能翻看已写部分，不用等全书完成
        try { await mirrorToPublishingState() } catch { /* 镜像失败不拦截主管线 */ }

        // 死亡→角色状态表（洞5：status 是人物存亡的唯一来源，不再进 ledger）
        if (state.value.canon) {
          const deathRe = /([一-龥]{2,4})(已死|死了|的尸体|阵亡|牺牲了|完全崩解)/g
          let dm: RegExpExecArray | null
          while ((dm = deathRe.exec(written.body)) !== null) {
            const card = findCard(state.value.canon, dm[1])
            if (!card) continue
            const prev = state.value.canonStatus[card.name]
            state.value.canonStatus = { ...state.value.canonStatus, [card.name]: { location: prev?.location || '', aliveState: '死', situation: dm[0], knows: prev?.knows || '', relationToProtagonist: prev?.relationToProtagonist || '', sinceChapter: i + 1 } }
            pushLog(`角色状态更新：第 ${i + 1} 章 ${card.name} → 死`)
          }
          try { await writeSharedFile(STATUS_FILE, JSON.stringify(state.value.canonStatus, null, 2)) } catch { /* 忽略 */ }
        }

        // 长篇：每章后跑档案师更新世界状态（含批二：行动提取 + 动机冲突判定 + 返工）
        if (isLong) {
          // 动机摘要：喂给档案师做 motivation_conflicts 判定（core/底线/演进）
          const motivationsDigest = state.value.canon
            ? state.value.canon.cards
                .filter(c => c.motivation?.core)
                .map(c => `- ${c.name}：核心动机=${c.motivation.core}${c.motivation.redLine ? `；底线=${c.motivation.redLine}` : ''}${c.motivation.evolution ? `；允许演进=${c.motivation.evolution}` : ''}`)
                .join('\n')
            : ''
          let archErr = ''
          const runArchivist = async (body: string): Promise<any> => {
            for (let attempt = 1; attempt <= 2; attempt++) {
              try {
                const r = await callArchivist(i + 1, chapter.title, body, state.value.worldState ? JSON.stringify(state.value.worldState, null, 2) : '', (i + 1) % 40 === 0, motivationsDigest)
                if (r) return r
                archErr = '档案师输出为空或无法解析为 JSON'
              } catch (e: any) {
                archErr = e?.message || String(e)
                if (cancelRequested || stale()) return null
                // 余额/认证类直接抛给主管线分流（进 insufficient-balance 暂停）
                if (classifyErrorKind(archErr) !== 'other') throw e
              }
              pushLog(`档案师第 ${attempt}/2 次失败：${archErr}`)
            }
            return null
          }

          let nextWorldState: any = await runArchivist(written.body)

          // 档案师作为第二视角只补一次返工；入库前的专用动机闸已是主防线。
          let motivationRework = 0
          while (nextWorldState && state.value.canon && motivationRework < 1 && !cancelRequested && !stale()) {
            const conflicts = Array.isArray(nextWorldState.motivation_conflicts)
              ? nextWorldState.motivation_conflicts.filter((x: any) => x?.who && x?.why)
              : []
            if (!conflicts.length) break
            motivationRework++
            const detail = conflicts.slice(0, 3).map((x: any) => `${x.who}：${x.action || ''}（${x.conflictsWith || ''}——${x.why}）`).join('；')
            pushLog(`第 ${i + 1} 章档案师复核发现动机冲突 ${conflicts.length} 处，补充返工：${detail}`)
            try {
              const directive = `【动机返工·必须修正】上一稿中以下行动违反了角色的动机主线/底线：\n${conflicts.map((x: any) => `- ${x.who}：${x.action || ''} → ${x.why}`).join('\n')}\n重写本章：让这些角色的行为回到其动机与底线之内（或给出充分的剧情铺垫），其余剧情尽量保留。`
              const redo = await callChronicler(chapter, act, actIndex, outline, state.value.chapters.slice(Math.max(0, i - 3), i), seed.targetWordsPerChapter, chronicerExtras, seed, directive)
              if (state.value.canon) {
                const fix2 = correctChapterAgainstCanon(redo.body, state.value.canon)
                redo.body = fix2.corrected
              }
              const nextChs = [...state.value.chapters]
              nextChs[i] = { ...nextChs[i], content: redo.body, summary: redo.summary, wordCount: countProseCharacters(redo.body) }
              state.value.chapters = nextChs
              written = redo
              await persistState()
              try { await mirrorToPublishingState() } catch { /* 忽略 */ }
              nextWorldState = await runArchivist(redo.body)
            } catch (e: any) {
              pushLog(`动机返工失败（保留原稿）：${e?.message || e}`)
              break
            }
          }
          // 独立复核仍不同意时如实记档，不在已入库章节上无限嵌套重写。
          if (nextWorldState && Array.isArray(nextWorldState.motivation_conflicts) && nextWorldState.motivation_conflicts.length && motivationRework >= 1) {
            state.value.errors = [...state.value.errors, `第${i + 1}章动机复核分歧未消（已补充返工1次）：${nextWorldState.motivation_conflicts.slice(0, 2).map((x: any) => `${x.who}-${x.why}`).join('；')}`]
            pushLog(`第 ${i + 1} 章动机复核分歧仍在，已记入复核队列`)
          }

          if (nextWorldState) {
            // v2 档案师输出：{ world, characters_in_chapter, new_characters, status_updates }
            // 兼容旧 shape（顶层就是 world）
            const out = nextWorldState as any
            const world = out.world && typeof out.world === 'object' ? out.world : out
            state.value.worldState = world
            // 写盘失败必须传染到主管线：世界状态丢了，后面每一章都在陈旧状态上漂
            await writeSharedFile('world_state.json', JSON.stringify(world, null, 2))

            if (state.value.canon) {
              // ① 状态变化 → 角色状态表（人物存亡/位置唯一来源，洞5）
              if (out.status_updates && typeof out.status_updates === 'object') {
                const merged = { ...state.value.canonStatus }
                for (const [rawName, u] of Object.entries<any>(out.status_updates)) {
                  const card = findCard(state.value.canon, rawName)
                  const key = card ? card.name : String(rawName).trim()
                  if (!key) continue
                  const prev = merged[key]
                  merged[key] = {
                    location: String(u?.location || prev?.location || ''),
                    aliveState: (['活', '死', '囚', '失踪'].includes(u?.aliveState) ? u.aliveState : (prev?.aliveState || '活')),
                    situation: String(u?.situation || prev?.situation || ''),
                    knows: String(u?.knows || prev?.knows || ''),
                    relationToProtagonist: prev?.relationToProtagonist || '',
                    sinceChapter: i + 1
                  }
                }
                state.value.canonStatus = merged
                try { await writeSharedFile(STATUS_FILE, JSON.stringify(merged, null, 2)) } catch { /* 忽略 */ }
              }
              // ② 出场登记 + 新角色 → 花名册
              const seen: string[] = Array.isArray(out.characters_in_chapter) ? out.characters_in_chapter.map(String) : []
              const newcomers: Array<{ name: string; brief: string }> = Array.isArray(out.new_characters)
                ? out.new_characters.map((n: any) => ({ name: String(n?.name || '').trim(), brief: String(n?.brief || '') })).filter((n: any) => n.name)
                : []
              let canonNext = state.value.canon
              for (const n of newcomers) canonNext = upsertRoster(canonNext, n.name, i + 1, n.brief)
              for (const nm of seen) canonNext = upsertRoster(canonNext, nm, i + 1)
              state.value.canon = canonNext
              // ③ 提级：登场达阈值且没卡 → 补建角色卡钉死（洞1）
              for (const entry of canonNext.roster) {
                if (!shouldPromote(entry, 3)) continue
                try { await promoteRosterCharacter(entry.name, entry.brief) }
                catch (e: any) { pushLog(`提级建卡 ${entry.name} 失败（下章自动重试）：${e?.message || e}`) }
              }
              try { await writeSharedFile(CANON_FILE, JSON.stringify(state.value.canon, null, 2)) } catch { /* 忽略 */ }
              // ④ 批二：本章重要行动入行动逻辑表（只采纳最终稿的），镜像到 story_actions.json
              const acts = coerceActions(out.actions, i + 1)
              if (acts.length) {
                state.value.canonActions = appendActions({ entries: state.value.canonActions }, acts).entries
                try { await writeSharedFile(ACTIONS_FILE, JSON.stringify({ entries: state.value.canonActions }, null, 2)) } catch { /* 忽略 */ }
              }
            }

            await persistState()
            consecutiveArchivistFailures = 0
            pushLog('世界状态/角色状态已更新')
          } else {
            consecutiveArchivistFailures++
            state.value.errors = [...state.value.errors, `第${i + 1}章档案师失败：${archErr}`]
            if (consecutiveArchivistFailures >= 3) {
              throw new Error(
                `档案师连续 ${consecutiveArchivistFailures} 章失败，世界状态已陈旧，` +
                `继续写会漂——暂停管线。最后错误：${archErr}`
              )
            }
            pushLog(`档案师失败（连续 ${consecutiveArchivistFailures} 次，满 3 次熔断）：${archErr}`)
            await persistState()
          }
        }
      } else {
        pushLog(`第${i + 1}章 ${maxRetries} 次尝试全部失败，已暂停管线，不跳章`)
        state.value.errors = [...state.value.errors, `第${i + 1}章：${lastErr}`]
        state.value.lastError = lastErr
        state.value.phase = 'error'
        await persistState()
        running.value = false
        return
      }

      // 逐章停靠：仅当用户显式开了 chapterReview（默认关——自主写作是连续写、
      // 用户随时插话返工，而不是每章停等放行；全书最后一章走 completed）。
      // resume 重入从 chapters.length 继续，成本只是循环重进，安全
      if (written && (state.value.approvalMode === 'step' || state.value.approvalMode === 'discuss') && state.value.chapterReview && i + 1 < state.value.totalChapters) {
        state.value.phase = 'awaiting-chapter-review'
        await persistState()
        pushLog(`逐步审批：第 ${i + 1} 章写完，停靠等待放行`)
        running.value = false
        return
      }

      // 卷间停靠：本卷最后一章写完且开了检阅，就停下等放行（agent 或旧 UI 的"继续"）
      if (written && isLong) {
        const locEnd = locateVolume(i)
        const vol = state.value.volumes[locEnd.volumeIndex]
        const volLen = vol.chapters?.length || vol.chapters_target
        // 终局条件账本核销（漏洞1）：本卷最后一章写完，所有模式都跑（不止停靠模式）
        if (volLen > 0 && locEnd.positionInVolume === volLen - 1) {
          await auditEndingConditions(locEnd.volumeIndex)
          await auditVolumePlotLines(locEnd.volumeIndex)
        }
        if (state.value.approvalMode !== 'auto' && state.value.volumeReview
          && shouldGateAfterChapter(locEnd.positionInVolume, volLen, i, state.value.totalChapters, true)) {
          state.value.phase = 'awaiting-volume-review'
          await persistState()
          pushLog(`第 ${locEnd.volumeIndex + 1} 卷《${vol.title}》完卷，停靠等待检阅`)
          running.value = false
          return
        }
      }
    }

    state.value.completedAt = new Date().toISOString()
    state.value.progress = 1
    pushLog(`全书完成，共 ${state.value.chapters.length} 章`)
    try {
      const report = await generateSkillReport()
      pushLog(`技能效果报告已生成：文风指纹 ${report.styleFingerprint.overallScore} 分，${report.alerts.length ? `发现 ${report.alerts.length} 项连续恶化` : '暂无连续恶化提示'}`)
    } catch (error) {
      state.value.skillReport = null
      state.value.skillReportFile = undefined
      pushLog(`技能效果报告生成失败：${error instanceof Error ? error.message : String(error)}`)
    }
    // 先保存报告并完成归档尝试，再切 completed，确保砚秋的完本播报不抢跑。
    await persistState()
    await mirrorToPublishingState()
    state.value.completionArchiveStatus = await archiveToLibrary('完本', true) ? 'archived' : 'failed'
    state.value.phase = 'completed'
    pushLog(state.value.completionArchiveStatus === 'archived'
      ? '已写入出版工厂状态并归档进藏本书库，可去阅读器 / 精修工厂 继续处理'
      : '已写入出版工厂状态，但藏本归档失败；请按日志原因处理后重试')
    await persistState()
  } catch (e: any) {
    // 过期管线的报错不许污染新一轮的状态
    if (stale()) return
    const msg = e?.message || String(e)
    const kind = classifyErrorKind(msg)
    // 供应商临时过载：整线退避续跑，别让一次 529 报废整本书（v50 实测死在定调层）。
    // runSeq 世代隔离保证重入安全：新一代接管后，本代 finally 会认出自己已过期不误清 running。
    if (kind === 'overloaded' && overloadRetries < MAX_OVERLOAD_RETRIES) {
      overloadRetries++
      state.value.lastError = msg
      pushLog(`供应商过载，${OVERLOAD_BACKOFF_MS / 1000}s 后自动续跑（第 ${overloadRetries}/${MAX_OVERLOAD_RETRIES} 次）：${msg.slice(0, 80)}`)
      await persistState()
      await new Promise(r => setTimeout(r, OVERLOAD_BACKOFF_MS))
      if (stale()) return
      void runPipeline()
      return
    }
    if (kind === 'insufficient-balance') {
      state.value.phase = 'insufficient-balance'
      state.value.lastError = msg
      pushLog(`余额/额度不足：${msg}。已保存进度，充值后点"继续"。`)
    } else {
      state.value.phase = 'error'
      state.value.lastError = msg
      state.value.errors = [...state.value.errors, msg]
      pushLog(`管线失败：${msg}`)
    }
    await persistState()
  } finally {
    // 只有当前世代才有资格释放 running：僵尸的 finally 不能把新管线的标志打掉
    if (myRun === runSeq) {
      running.value = false
      // 令牌必须还：停靠/出错/完本都算离场，否则闸位被幽灵占死，别的书永远排不上
      writerToken?.release()
      writerToken = null
    }
  }
}

function buildPipelineApi() {
  const isRunning = computed(() =>
    state.value.phase === 'building-world'
    || state.value.phase === 'building-canon'
    || state.value.phase === 'planning-outline'
    || state.value.phase === 'expanding-volume'
    || state.value.phase === 'writing-chapters'
  )
  const isPaused = computed(() => state.value.phase === 'paused')
  const canStart = computed(() => !running.value && !isRunning.value)
  const canResume = computed(() => !running.value && (
    isPaused.value ||
    // 有 seed 就能续：大纲阶段就失败时 outline/chapters 都是空的，
    // 老条件会让错误卡上的"继续"按钮渲染出来但点了没反应（黑盒实测的死按钮）
    ((state.value.phase === 'error' || state.value.phase === 'insufficient-balance')
      && !!state.value.seed) ||
    (['awaiting-volume-review', 'awaiting-bible-review', 'awaiting-outline-review', 'awaiting-chapter-review', 'awaiting-chapter-outline-review', 'awaiting-agent-step', 'awaiting-arena-choice'].includes(state.value.phase) && !!state.value.seed) ||
    // "停止"会落到 idle：只要还有已写章节就必须能续跑，否则起手表单只剩
    // "开始生成"，一点就覆盖（用户误点停止后差点丢 155 万字的根因）
    (state.value.phase === 'idle' && state.value.chapters.length > 0 && !!state.value.seed)
  ))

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

  async function start(seed: AutoNovelSeed, options?: { autoBuildBible?: boolean; retriesPerChapter?: number; reviewCanon?: boolean; volumeReview?: boolean; chapterReview?: boolean; approvalMode?: 'step' | 'auto' | 'discuss'; driver?: 'pipeline' | 'agent' }) {
    if (!canStart.value) return
    // 防误删：start 会用空白状态覆盖，若旧状态还有已写章节先落一份带时间戳的备份，
    // 万一是误点也能从 shared_workspace 找回（用户误点停止后又点开始生成的惨痛教训）
    if (state.value.chapters.length > 0) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      try {
        await writeSharedFile(`auto_novel_state.backup-${stamp}-beforestart.json`, JSON.stringify(state.value, null, 2))
      } catch { /* 备份失败不拦截 */ }
      // 旧书归档进藏本书库：新书会覆盖 publishing_state，不归档旧书就从书架消失了
      await archiveToLibrary('开新书前自动归档')
    }
    // ★ authored 模式：仅当用户为"这本书"刚定过稿（authoredPending）才启用；否则清掉上一本残留的
    // authored 设定/成品，避免新书顶着旧书的世界观与 canon 写（跨书污染，真机实测踩过）。
    let authoredMode = false
    let preloadedCanon: StoryCanon | null = null
    let clearedForNewSeed = false
    if (authoredPending) {
      try {
        const authored = await readSharedFile(AUTHORED_SETTING_FILE)
        if (authored && authored.trim()) {
          authoredMode = true
          const rawCanon = await readSharedFile(CANON_FILE)
          if (rawCanon && rawCanon.trim() && rawCanon.trim() !== '{}') {
            preloadedCanon = JSON.parse(rawCanon) as StoryCanon
          }
        }
      } catch { /* 读不到就走常规 */ }
    } else {
      // 非 authored 的新书：无条件清掉所有 per-book 残留（authored 设定/圣经/世界状态/canon/
      // 状态/行动/成品），让新书从干净地基重建。start() 只用于开新书（续跑走 resume），无条件清
      // 是安全的——否则复用同一句种子开第二本时会顶着上一本残留写（Frankenstein，真机实测踩过）。
      // 指令防上轮污染（SK-FORGE 采纳）：清旧 canon 前提取上本书专有名词，扫跨书常驻的技能书，
      // 命中即提醒——技能顶着旧书人名进新书 prompt 是指令层污染（对话层清过，指令层此前没清）。
      try {
        const prevCanonRaw = await readSharedFile(CANON_FILE)
        if (prevCanonRaw && prevCanonRaw.trim() && prevCanonRaw.trim() !== '{}') {
          const prevTerms = collectCanonTerms(JSON.parse(prevCanonRaw) as StoryCanon)
          if (prevTerms.length) {
            const skillsRaw = await readSharedFile('agent_skills.json')
            if (skillsRaw && skillsRaw.trim()) {
              const hits = scanInstructionPollution(skillsRaw, prevTerms)
              if (hits.length) pushLog(`指令污染提醒：技能书残留上一本书专有名词 ${hits.slice(0, 5).join('、')}，建议清理相关技能后再开新书`)
            }
          }
        }
      } catch { /* 扫描失败不拦截开书 */ }
      try {
        // 只清**扁平的全局文件**。圣经/世界状态/canon/状态/行动/成品早已按书分目录
        // （G8 期1），新书自带新目录，本来就没有残留可清。
        //
        // 期3 实测的雷：并发时新书实例还没认领 id，这些写会回落到全局映射，
        // 于是"给新书清地基"变成**把正在跑的那本书的 canon 清成 {}**。
        // 这不是防污染，这是删别人的书。
        await writeSharedFile(AUTHORED_SETTING_FILE, '')
        clearedForNewSeed = true
      } catch { /* 清不掉靠 worldbuilder 覆盖 */ }
    }
    authoredPending = false
    state.value = {
      ...createInitialState(),
      seed,
      mode: resolveNovelMode(seed.targetChapters, LONG_FORM_THRESHOLD),
      autoBuildBible: authoredMode ? false : (options?.autoBuildBible ?? true),
      canon: preloadedCanon,
      retriesPerChapter: options?.retriesPerChapter ?? 3,
      reviewCanon: options?.reviewCanon ?? false,
      volumeReview: options?.volumeReview ?? false,
      chapterReview: options?.chapterReview ?? false,
      driver: options?.driver ?? 'pipeline',
      approvalMode: options?.approvalMode ?? state.value.approvalMode ?? 'step',
      // phase 会在 runPipeline 的第一步内根据是否有 bible 决定
      phase: 'building-world',
      startedAt: new Date().toISOString()
    }
    // G8 期1：新书的私有状态落 books/<id>/（含旧档一次性迁移）
    instanceBookId = currentBookLibraryId()
    setCurrentBookId(currentBookLibraryId())
    void migrateFlatStateToBook(currentBookLibraryId()!)
    pushLog(`启动自动模式（${state.value.mode === 'long' ? '长篇' : '短篇'}管线）：${seed.seedSentence.slice(0, 40)}`)
    if (authoredMode) pushLog('检测到已定稿设定：管线跳过世界构建与 canon 生成，直接进入卷纲/正文')
    if (clearedForNewSeed) pushLog('新书起手：已清空扁平旧档残留（按书分目录后各书天然隔离）')
    await persistState()
    void runPipeline()
  }

  /** G8 期2：任务注册表——books/ 下所有书的管线状态摘要（任务面板数据源）。 */
  async function listPipelineTasks(): Promise<Array<{ id: string; title: string; phase: string; chapters: number; totalChapters: number; updatedAt: string }>> {
    const dirs = await listSharedDirs('books')
    const out: Array<{ id: string; title: string; phase: string; chapters: number; totalChapters: number; updatedAt: string }> = []
    for (const id of dirs) {
      try {
        const parsed = JSON.parse(await readSharedFile(`books/${id}/auto_novel_state.json`))
        out.push({
          id,
          title: parsed?.outline?.title || parsed?.seed?.title || '(未定名)',
          phase: parsed?.phase || 'unknown',
          chapters: Array.isArray(parsed?.chapters) ? parsed.chapters.length : 0,
          totalChapters: parsed?.totalChapters || 0,
          updatedAt: parsed?.startedAt || ''
        })
      } catch { /* 无状态文件的书跳过 */ }
    }
    // 内存里活着的实例：标出谁真的在跑（磁盘状态看不出来——停电和在写的 phase 一样）
    const live = new Map(livePipelines().map(t => [t.bookId, t]))
    for (const task of out) {
      const l = live.get(task.id)
      if (l) { task.phase = l.phase; task.chapters = l.chapters }
    }
    // 当前书可能还没落 books/（新书起手前），补进来
    const cur = state.value
    if (cur.seed && !out.some(t => t.id === getCurrentBookId())) {
      out.unshift({
        id: getCurrentBookId() || 'current',
        title: cur.outline?.title || cur.seed?.title || '(未定名)',
        phase: cur.phase,
        chapters: cur.chapters.length,
        totalChapters: cur.totalChapters,
        updatedAt: cur.startedAt
      })
    }
    return out
  }

  /**
   * 切换写作任务。
   *
   * G8 期3 起这只是**换焦点**，不再是"把状态搬进唯一实例"——每本书有自己的管线实例，
   * 被切走的那本继续跑（期2 时必须先暂停，因为切书=覆盖唯一 state，切走等于停摆）。
   */
  async function switchPipelineBook(bookId: string): Promise<{ ok: boolean; message: string }> {
    if (bookId === currentBookLibraryId()) return { ok: true, message: '已在这本书上' }
    await persistState()
    focusBook(bookId)
    const target = getPipeline(bookId)
    if (!target.state.value.seed) await target.loadPersistedState()
    const t = target.state.value
    if (!t.seed) {
      focusBook(currentBookLibraryId())
      return { ok: false, message: `这本书没有可恢复的进度（books/${bookId}/ 下没有状态文件）` }
    }
    const alive = target.isRunning.value ? '（正在跑，切焦点不打断它）' : ''
    return { ok: true, message: `已切到《${t.outline?.title || t.seed?.title || bookId}》（${t.phase}，第 ${t.chapters.length}/${t.totalChapters} 章）${alive}` }
  }

  /** G13：竞技场选定主方向（公子/砚秋点选），选定后自动续跑到定调 */
  async function chooseArenaDirection(index: number) {
    const arena = state.value.arena
    if (!arena || state.value.phase !== 'awaiting-arena-choice') return
    if (!Number.isInteger(index) || index < 0 || index >= arena.finalists.length) return
    arena.chosenIndex = index
    pushLog(`主方向已选定：「${arena.finalists[index].name}」${arena.finalists[index].coreDilemma.slice(0, 40)}`)
    await persistState()
    await resume()
  }

  async function resume() {
    if (!state.value.seed) return
    const pendingScope = pendingDecisionScopeForPhase()
    if (pendingScope) {
      pushLog(`待决问题尚未处理：${pendingScope === 'canon' ? '故事圣经' : '卷纲'}不能放行`)
      return
    }
    // 会话内暂停：主循环还活着（running=true），清标志放行即可，
    // 不能走下面的 runPipeline（会叠出第二条管线）
    if (running.value) {
      if (state.value.phase === 'paused') {
        pauseRequested = false
        state.value.phase = 'writing-chapters'
        await persistState()
      }
      return
    }
    if (!canResume.value) return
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

  // 小观点注入：跑批中随时可加，不打断自动推进（软约束，硬设定优先）
  async function addViewpoint(text: string, scope: Viewpoint['scope']) {
    const t = (text || '').trim()
    if (!t) return
    const vp = createViewpoint(t, scope, scope === 'volume' ? state.value.currentVolumeIndex : undefined)
    state.value.viewpoints = [...(state.value.viewpoints || []), vp]
    await persistState()
    pushLog(`已注入观点（${scope === 'global' ? '全局' : scope === 'volume' ? '本卷' : '下一章'}）：${t.slice(0, 40)}`)
  }

  async function removeViewpoint(id: string) {
    state.value.viewpoints = (state.value.viewpoints || []).filter(v => v.id !== id)
    await persistState()
  }

  // 项目重命名（当前书）：outline 和 seed 的标题都要改，outline.title 是 UI/藏本显示的正源
  async function renameCurrentBook(title: string) {
    const t = (title || '').trim()
    if (!t) return
    if (state.value.outline) state.value.outline = { ...state.value.outline, title: t }
    if (state.value.seed) state.value.seed = { ...state.value.seed, title: t }
    await persistState()
    try { await mirrorToPublishingState() } catch { /* 镜像失败不拦截改名 */ }
    pushLog(`书名已改为：${t}`)
  }

  // 评审卡行内编辑：用编辑后的 canon 覆盖内存并落盘（在 approveCanon 之前调用）
  async function saveCanonEdits(edited: StoryCanon) {
    if (!edited || !Array.isArray(edited.cards)) return
    state.value.canon = edited
    try { await writeSharedFile(CANON_FILE, JSON.stringify(edited, null, 2)) } catch { /* 忽略 */ }
    await persistState()
    pushLog('故事圣经修改已保存')
  }

  // 评审闸门：用户看完 canon 后确认，续跑管线。
  // 修 v1 覆盖 bug：重新读取 story_canon.json（用户可能手改过），不再用内存旧值覆盖它。
  async function approveCanon() {
    if (state.value.phase !== 'awaiting-canon-review' || running.value) return
    if (hasPendingAuthorDecisions(state.value.grillReports?.canon)) {
      pushLog('待决问题尚未处理：故事圣经不能放行')
      return
    }
    try {
      const raw = await readSharedFile(CANON_FILE)
      if (raw && raw.trim() && raw.trim() !== '{}') {
        const edited = JSON.parse(raw) as StoryCanon
        if (Array.isArray(edited.cards)) state.value.canon = edited
      }
    } catch { /* 读不到/解析失败就沿用内存里的 canon */ }
    state.value.phase = 'planning-outline'
    await persistState()
    void runPipeline()
  }

  // 卷间停靠放行：与 approveCanon 同款模式
  async function approveVolume() {
    if (state.value.phase !== 'awaiting-volume-review' || running.value) return
    state.value.phase = 'writing-chapters'
    await persistState()
    void runPipeline()
  }

  /** 章纲停靠开关：开了以后每卷章纲展开完就停，正文不动（"只出章纲"用）。 */
  async function setChapterOutlineReview(enabled: boolean) {
    state.value.chapterOutlineReview = enabled
    await persistState()
    pushLog(enabled ? '章纲停靠已开启：每卷章纲出稿后停车等放行' : '章纲停靠已关闭')
  }

  async function setVolumeReview(enabled: boolean) {
    state.value.volumeReview = enabled
    await persistState()
    pushLog(`卷间停靠检阅已${enabled ? '开启' : '关闭'}`)
  }

  /** 逐章停靠开关：关掉时若正停在章级停靠态，立即放行续跑（对称 setApprovalMode 的 auto 释放）。 */
  async function setChapterReview(enabled: boolean) {
    state.value.chapterReview = enabled
    await persistState()
    pushLog(`逐章停靠检阅已${enabled ? '开启' : '关闭'}`)
    if (!enabled && state.value.phase === 'awaiting-chapter-review') await resume()
  }

  /** 权限模式即时切换：step=逐步审批，auto=完全访问。停靠在审批 gate 上时切 auto 立即放行。 */
  async function setApprovalMode(mode: 'step' | 'auto' | 'discuss') {
    const prevMode = state.value.approvalMode
    state.value.approvalMode = mode
    // G14 bug ②：进 auto 前先备份三闸，切回 step 时恢复——旧实现只清不还，
    // 公子"先全自动跑一段再切回逐步审批"之后卷间/逐章停靠就永远不再停车了
    const plan = planApprovalModeSwitch({
      from: prevMode,
      to: mode,
      gates: {
        reviewCanon: state.value.reviewCanon,
        volumeReview: state.value.volumeReview,
        chapterReview: state.value.chapterReview,
        chapterOutlineReview: state.value.chapterOutlineReview
      },
      savedGates: state.value.stepGates
    })
    state.value.reviewCanon = plan.gates.reviewCanon
    state.value.volumeReview = plan.gates.volumeReview
    state.value.chapterReview = plan.gates.chapterReview
    state.value.chapterOutlineReview = plan.gates.chapterOutlineReview
    state.value.stepGates = plan.savedGates
    if (mode === 'auto') {
      for (const scope of ['canon', 'outline'] as const) {
        if (hasPendingAuthorDecisions(state.value.grillReports?.[scope])) {
          await resolveGrillDecisions(scope, 'auto-recommended')
        }
      }
    }
    await persistState()
    pushLog(`权限模式已切换：${mode === 'step' ? '逐步审批' : mode === 'discuss' ? '只读讨论' : '完全访问（全自动）'}`)
    if (mode === 'auto') {
      // G14 bug ①：竞技场停靠也要放行——漏了它，停在选方向时切完全访问会把书卡死
      switch (resolveAutoReleaseAction(state.value.phase)) {
        case 'chooseArena': await chooseArenaDirection(state.value.arena?.recommended ?? 0); break
        case 'approveCanon': await approveCanon(); break
        case 'approveVolume': await approveVolume(); break
        case 'resume': await resume(); break
        default: break
      }
    }
  }

  /** 直接改某章正文（分栏手动编辑用）：写回 + 持久化 + 镜像出版态。 */
  async function updateChapterContent(index: number, content: string): Promise<boolean> {
    const at = state.value.chapters.findIndex(c => c.index === index)
    if (at < 0) return false
    const next = [...state.value.chapters]
    const prev = next[at].content
    next[at] = { ...next[at], content, wordCount: countProseCharacters(content), previousContent: prev && prev.trim() && prev !== content ? prev : next[at].previousContent }
    state.value.chapters = next
    if (prev !== content) invalidateVolumePlotLineAuditForChapter(index)
    await persistState()
    try { await mirrorToPublishingState() } catch { /* 镜像失败不拦截 */ }
    pushLog(`第 ${index + 1} 章正文已手动修订（${countProseCharacters(content)} 字）`)
    return true
  }

  /** 撤销/恢复某章上一版：content 与 previousContent 互换，可反复切换（相当于 redo）。 */
  async function undoChapter(index: number): Promise<boolean> {
    const at = state.value.chapters.findIndex(c => c.index === index)
    if (at < 0) return false
    const ch = state.value.chapters[at]
    if (!ch.previousContent || !ch.previousContent.trim()) return false
    const next = [...state.value.chapters]
    next[at] = { ...ch, content: ch.previousContent, wordCount: countProseCharacters(ch.previousContent), previousContent: ch.content }
    state.value.chapters = next
    invalidateVolumePlotLineAuditForChapter(index)
    await persistState()
    try { await mirrorToPublishingState() } catch { /* 忽略 */ }
    pushLog(`第 ${index + 1} 章已恢复上一版（${countProseCharacters(ch.previousContent)} 字）`)
    return true
  }

  // 改还没开写的卷的卷纲。clearChapters=true 会清掉已展开章纲让 lazy 展开按新卷纲重做，
  // 但已在写/写过的卷禁止清（会与已写正文错位）。
  /** 路径假释：记录一次卷纲改道（卷间对账时砚秋/公子发起），进状态台账+操作日志。 */
  async function recordArcRevision(entry: { volumeNumber: number; instruction: string; prevArcState?: string; newArcState?: string }): Promise<void> {
    state.value.arcRevisions = [...(state.value.arcRevisions || []), { ...entry, at: new Date().toISOString() }]
    await persistState()
    pushLog(`路径假释：第 ${entry.volumeNumber} 卷卷纲改道——${entry.instruction.slice(0, 60)}${entry.newArcState ? `（新弧状态：${entry.newArcState.slice(0, 40)}）` : ''}`)
  }

  async function updateVolume(
    volumeNumber: number,
    patch: Partial<Pick<LongVolume, 'title' | 'opening' | 'midpoint' | 'climax' | 'hook_to_next' | 'key_characters' | 'key_conflicts' | 'arcState' | 'pace' | 'irreversible' | 'hiddenBeat'>>,
    clearChapters = false
  ): Promise<boolean> {
    // 会话内暂停（phase === 'paused'）时主循环还在 pause 的 busy-wait 里睡着，
    // 未来卷是 lazy 展开、届时从 state 重读，此时改未开写的卷是安全的——
    // 与 useAgentChat.ts::rewriteVolume 用 isRunning（跑批中才拒）口径对齐，
    // 否则暂停时 LLM 白调一次、写回还被这里拒绝。
    if (running.value && state.value.phase !== 'paused') return false
    const idx = volumeNumber - 1
    const vol = state.value.volumes[idx]
    if (!vol) return false
    if (clearChapters && idx <= state.value.currentVolumeIndex && state.value.chapters.length > 0) return false
    const next: LongVolume = { ...vol, ...patch }
    if (clearChapters) next.chapters = undefined
    const volumes = [...state.value.volumes]
    volumes[idx] = next
    state.value.volumes = volumes
    await persistState()
    pushLog(`第 ${volumeNumber} 卷卷纲已更新${clearChapters ? '（章纲将按新卷纲重新展开）' : ''}`)
    return true
  }

  function pause() {
    pauseRequested = true
    // 立即反馈：黑盒实测点了暂停 UI 毫无动静，观感像按钮坏了
    pushLog('已请求暂停：当前章写完后停下（写一章约 1-2 分钟）')
  }
  async function cancel() {
    cancelRequested = true
    pauseRequested = false
    // 立刻掐断在途的流式调用，别等它把这一章跑完才响应取消
    streamClient.reset()
    // 停靠态（awaiting-canon-review / awaiting-volume-review / insufficient-balance /
    // error / 跨重启 paused）下主循环已经退出，没有人消费 cancelRequested 标志，
    // 上面两行是空操作、phase 原地不动——直接把 phase 落回 idle。
    // 章节与状态原样保留，canResume 的 idle-with-chapters 分支仍允许续跑。
    if (!running.value && state.value.phase !== 'idle') {
      state.value.phase = 'idle'
      await persistState()
      pushLog('已停止（停靠态直接落回空闲，进度保留可续）')
    }
  }

  async function reset() {
    cancelRequested = true
    pauseRequested = false
    // 立刻掐断在途的流式调用（否则 running 要等这一章流完才放下，
    // "开始生成"按钮会一直灰着）
    streamClient.reset()
    // 等主循环真正退出再动状态，最多 5s
    const deadline = Date.now() + 5000
    while (running.value && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 100))
    }
    if (running.value) {
      // 僵尸管线（卡在某个不归的 await 上）：作废它的世代号并强制释放。
      // 它醒来后所有写入点都会 stale 退出，碰不到新状态
      runSeq++
      running.value = false
    }
    // 有已写章节先备份一份：误点回滚不至于让烧掉的钱直接蒸发
    if (state.value.chapters.length > 0) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      try {
        await writeSharedFile(`auto_novel_state.backup-${stamp}.json`, JSON.stringify(state.value, null, 2))
      } catch { /* 备份失败不拦截重开 */ }
      // 回滚也把旧书归档进藏本书库（半本也归档，标记未完本）
      await archiveToLibrary('回滚前自动归档')
    }
    // 旧圣经/旧世界状态属于上一本书：留着会污染新种子（worldbuilder 检测到
    // 已有 bible 会直接跳过，新书顶着旧世界观开写）
    try {
      await writeSharedFile('studio_bible.json', '{}')
      await writeSharedFile('world_state.json', '{}')
      await writeSharedFile(CANON_FILE, '{}')
      await writeSharedFile(STATUS_FILE, '{}')
      await writeSharedFile(ACTIONS_FILE, '{}')
    } catch { /* 清理失败不拦截重开 */ }
    // 保留 seed：重开通常是想调参数重跑，不该逼用户重打一遍种子
    state.value = { ...createInitialState(), seed: state.value.seed }
    await persistState()
  }

  /** 删除语义专用：连 seed 一起清（reset 保留 seed 会在项目树留下幽灵项目）。 */
  async function clearSeed() {
    state.value = { ...state.value, seed: null }
    await persistState()
  }

  async function regenerateChapter(index: number, directive?: string): Promise<boolean> {
    if (running.value) return false
    running.value = true
    try { await regenerateChapterCore(index, directive); return true }
    catch (e: any) { pushLog(`重写第 ${index + 1} 章失败：${e?.message || e}`); return false }
    finally { running.value = false }
  }

  function currentDecisionArtifact(scope: GrillScope): unknown {
    return scope === 'canon' ? state.value.canon : state.value.volumes
  }

  function pendingDecisionScopeForPhase(): GrillScope | null {
    if (state.value.phase === 'awaiting-canon-review') {
      return hasPendingAuthorDecisions(state.value.grillReports?.canon) ? 'canon' : null
    }
    if (state.value.phase === 'awaiting-outline-review') {
      return hasPendingAuthorDecisions(state.value.grillReports?.outline) ? 'outline' : null
    }
    if (state.value.phase !== 'awaiting-agent-step') return null
    if (state.value.volumes.length > 0 && hasPendingAuthorDecisions(state.value.grillReports?.outline)) return 'outline'
    if (state.value.canon && hasPendingAuthorDecisions(state.value.grillReports?.canon)) return 'canon'
    return null
  }

  async function resolveGrillDecisions(
    scope: GrillScope,
    mode: DecisionResolutionMode
  ): Promise<{ ok: boolean; message: string }> {
    const report = state.value.grillReports?.[scope]
    if (scope === 'canon' && mode === 'user-edited') {
      try {
        const raw = await readSharedFile(CANON_FILE)
        const edited = raw?.trim() ? JSON.parse(raw) as StoryCanon : null
        if (edited && Array.isArray(edited.cards)) state.value.canon = edited
      } catch { /* 文件未改或无法解析时继续用内存工件，指纹闸会拒绝假修改 */ }
    }
    const currentFingerprint = fingerprintDecisionArtifact(currentDecisionArtifact(scope))
    const result = resolveDecisionGate(report, mode, currentFingerprint)
    if (!result.ok || !result.resolution || !report) {
      return { ok: false, message: result.error || '待决问题处理失败' }
    }
    const label = scope === 'canon' ? '故事圣经' : '卷纲'
    state.value.grillReports = {
      ...(state.value.grillReports || {}),
      [scope]: { ...report, decisionResolution: result.resolution, updatedAt: result.resolution.at }
    }
    await persistState()
    const wording = mode === 'recommended'
      ? '已采纳暂定推荐'
      : mode === 'user-edited' ? '已按作者修改后的工件定稿' : '完全访问已按构建者与顾问的暂定推荐自动定稿'
    pushLog(`${label}待决问题：${wording}（${report.authorDecisions?.length || 0} 项）`)
    return { ok: true, message: `${label}${wording}` }
  }

  return {
    state: readonly(state),
    /** 本实例所属书 id（未开书为 null）。并发下不能靠全局当前书反推。 */
    bookId: () => currentBookLibraryId(),
    isRunning,
    isPaused,
    canStart,
    canResume,
    etaSeconds,
    listPipelineTasks,
    switchPipelineBook,
    loadPersistedState,
    start,
    resume,
    approveCanon,
    saveCanonEdits,
    addViewpoint,
    chooseArenaDirection,
    removeViewpoint,
    renameCurrentBook,
    regenerateChapter,
    draftChapterCandidates,
    applyChapterDraft,
    approveVolume,
    setVolumeReview,
    setChapterOutlineReview,
    setChapterReview,
    setApprovalMode,
    resolveGrillDecisions,
    authorSetting,
    deriveCanonFromProse,
    packageBook,
    updateChapterContent,
    undoChapter,
    updateVolume,
    recordArcRevision,
    pause,
    cancel,
    reset,
    clearSeed
  }
}

  return { api: buildPipelineApi(), bookId: () => instanceBookId }
}

// -- G8 期3：管线注册表 --------------------------------------------------
//
// bookId -> 实例。多本书各自持有独立 state / running / runSeq / stream 客户端，
// 可以同时活着。"聚焦书"只决定视图和砚秋默认作用于谁，不再决定谁能跑。
//
// 未开书时先给一个匿名实例（bookId=null）——起手表单要有地方落 seed；
// start() 里算出真 id 后实例自己认领，注册表随后补登记。

type PipelineHandle = ReturnType<typeof createPipeline>

const pipelines = new Map<string, PipelineHandle>()
/** 还没有 id 的实例（正在起手的新书）。开书成功后迁进 pipelines。 */
let anonymousPipeline: PipelineHandle | null = null
/** 聚焦书：视图与砚秋默认作用的那本 */
const focusedBookId = ref<string | null>(null)

/** 同时写正文的书 <=2（限流与账单，见 pipelineConcurrency） */
export const writerGate = createConcurrencyGate()

function handleFor(bookId: string | null): PipelineHandle {
  if (!bookId) {
    if (!anonymousPipeline) anonymousPipeline = createPipeline(null)
    return anonymousPipeline
  }
  let handle = pipelines.get(bookId)
  if (!handle) {
    // 匿名实例开的正是这本书 -> 就地认领，不新建（否则刚起手的 seed 会丢）
    if (anonymousPipeline && anonymousPipeline.bookId() === bookId) {
      handle = anonymousPipeline
      anonymousPipeline = null
    } else {
      handle = createPipeline(bookId)
    }
    pipelines.set(bookId, handle)
  }
  return handle
}

/** 取句柄并顺手登记：匿名实例开完书后要能按 id 找回来（否则刚起手的书成孤儿）。 */
function resolveHandle(bookId?: string | null): PipelineHandle {
  const id = bookId === undefined ? focusedBookId.value : bookId
  const handle = handleFor(id)
  const realId = handle.bookId()
  if (realId && !pipelines.has(realId)) {
    pipelines.set(realId, handle)
    if (anonymousPipeline === handle) anonymousPipeline = null
    if (!focusedBookId.value) focusedBookId.value = realId
  }
  return handle
}

/** 取某本书的管线（缺省 = 聚焦书）。同一本书永远拿到同一个实例。 */
export function getPipeline(bookId?: string | null) {
  return resolveHandle(bookId).api
}

/**
 * 开新书：拿一个**全新实例**，不碰正在跑的那些书。
 *
 * 这是多书并行的触发点：以前开第二本必须先停第一本（模块级单例，开第二本就是覆盖）。
 * 现在两本各有各的 state / runSeq / stream 客户端，同时活着；
 * 真正的资源约束由 writerGate 兜（同时写正文 <=2）。
 */
export function openNewBook() {
  // 已有一个还没落种子的空实例就复用它，别造垃圾
  if (anonymousPipeline && !anonymousPipeline.api.state.value.seed) return anonymousPipeline.api
  const handle = createPipeline(null)
  anonymousPipeline = handle
  return handle.api
}

/** 聚焦书 id */
export function focusedBook(): string | null {
  return focusedBookId.value
}

/** 切换聚焦书。实例不受影响——被切走的书如果在跑，继续跑。 */
export function focusBook(bookId: string | null): void {
  // 刚发车的新书还挂在匿名位上：聚焦它时正式登记，否则它在任务面板里是孤儿
  if (bookId && anonymousPipeline && anonymousPipeline.bookId() === bookId) {
    pipelines.set(bookId, anonymousPipeline)
    anonymousPipeline = null
  }
  focusedBookId.value = bookId
  setCurrentBookId(bookId)
}

/** 所有活着的管线实例（任务面板数据源：谁在跑、跑到哪） */
export function livePipelines(): Array<{ bookId: string; phase: AutoPhase; chapters: number; totalChapters: number; title: string }> {
  const out: Array<{ bookId: string; phase: AutoPhase; chapters: number; totalChapters: number; title: string }> = []
  for (const [id, handle] of pipelines) {
    const s = handle.api.state.value
    if (!s.seed) continue
    out.push({
      bookId: id,
      phase: s.phase,
      chapters: s.chapters.length,
      totalChapters: s.totalChapters,
      title: s.outline?.title || s.seed?.title || '(未定名)'
    })
  }
  return out
}

/**
 * 兼容入口：老代码里遍地是 useAutoNovel()，语义 = 聚焦书的管线。
 * 保持不变；多书能力由 getPipeline(bookId) 提供。
 */
export function useAutoNovel() {
  return getPipeline()
}

/**
 * 对外唯一权威的"当前书 id"：未开书返回 null。
 * App.vue / AgentStudio / useAgentChat 一律用这个，不许再各自手抄公式
 * （手抄版曾在未开书时算出垃圾值 book_unknown，把会话绑死在幽灵项目上）。
 */
export function currentBookLibraryId(): string | null {
  return resolveHandle().bookId()
}
