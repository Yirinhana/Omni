import type { TaskRequestContext } from '@/runtime/subagents/types'
import type { SubagentStreamRequest } from '@/runtime/subagents/vueStreamClient'
import type {
  ChapterBriefArtifact,
  ChapterBriefPatchArtifact,
  ChapterTextArtifact,
  ReviewMergeArtifact,
  RevisionTextArtifact,
  RoleSimulationArtifact,
  SpikeReviewArtifact,
  SpikeReviewDimension
} from './spikeStageSchemas'
import {
  REVISION_EVIDENCE_PLACEHOLDER,
  minimumPublishableChapterCharacters
} from './spikeStageSchemas'
import {
  SPIKE_SAMPLE_BOOK,
  buildChapterCharacterBoundaries,
  buildRoleKnowledgePacket,
  opaqueFactGuards,
  readerKnownFacts,
  requireChapter,
  type RoleKnowledgePacket,
  type SpikeChapterContract
} from './spikeSample'

export interface SpikePriorChapter {
  index: number
  title: string
  summary: string
  endingState: string
  tail: string
}

export interface SpikeMechanicalArtifact {
  approved: boolean
  findings: Array<{
    severity: 'blocker' | 'high' | 'medium' | 'low'
    code: string
    evidence: string
    message: string
    fix: string
  }>
  stats: {
    characters: number
    paragraphs: number
    shortParagraphRatio: number
    duplicateParagraphs: number
  }
}

export interface SpikeReviewCycleContext {
  decision: ReviewMergeArtifact
  verification: ReviewMergeArtifact
}

const JSON_ONLY = [
  '只输出一个合法 JSON 对象，不要 Markdown 围栏、解释、前言或尾注。',
  '不得省略字段，不得用 null、TODO、占位符或“同上”。',
  '字符串中的换行必须使用 JSON 转义。'
].join('\n')

export function buildBriefRequest(
  chapterIndex: number,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    '你是听雪庐谋篇师。把锁定终局、当前因果和章契约压成一份可执行 ChapterBrief。你可以看全局真相，但不能提前揭底，也不能改变任何锁定结局。',
    [
      `【作品】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【已通过章节】\n${json(prior)}`,
      `【输出结构】\n${json(chapterBriefShape(chapter))}`,
      'forbiddenFacts 只能逐项原样填写固定契约里的 fact id；title、objective、openingState、endingState、mustHappen、hook 与 characterBoundaries 也必须逐字逐项照录输出结构中的固定值，不得自行新增或收紧角色边界。',
      '不得在 globalPosition、characterBoundaries 或 foreshadowActions 中新增晚于本章才允许公开的事实；固定契约已经授权的事件与 hook 不属于越界。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    16_384
  )
}

export function buildPreflightRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  return request(
    '你是听雪庐序监，负责写前全局预检。检查本章因果承接、人物认知边界、锁定终局可达性、伏笔时机和上下章接口。发现问题必须给证据和可执行修法，不得代写正文。',
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(requireChapter(chapterIndex))}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【已通过章节】\n${json(prior)}`,
      `【输出结构】\n${json(reviewShape(chapterIndex, 'preflight'))}`,
      '固定契约中的 objective、openingState、endingState、mustHappen 与 hook 已由砚秋授权，不得仅因它们暗示后续人物或地点而判为越界；只审查 Brief 的新增内容和具体执行方式是否泄底。',
      'rolePrivateCues 是角色私有认知及披露上限，不是默认会写进对白的公开事实。若 cue 明确“知道 X，但只透露 Y”，只能检查 Brief 是否要求公开 X；不得因角色私域持有 X 就判定泄密。',
      'high/blocker 必须引用 ChapterBrief 中已经要求执行的越界内容；“如果说出”“可能会透露”等假设性风险只能在 Brief 确实缺少披露约束时阻断。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildBriefRevisionRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  preflight: SpikeReviewArtifact | ReviewMergeArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    '你是听雪庐谋篇师，负责按写前纠偏意见生成 ChapterBrief 可变字段补丁。固定章契约与角色边界由程序原样继承，禁止在补丁中重写；只修正 globalPosition 或 foreshadowActions 中被指出的越界新增内容，不得趁机增加线索。',
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【原 ChapterBrief】\n${json(brief)}`,
      `【写前纠偏意见】\n${json(preflight)}`,
      `【已通过章节】\n${json(prior)}`,
      `【输出结构】\n${json(chapterBriefPatchShape(chapter, brief))}`,
      '只输出 chapterIndex、globalPosition、foreshadowActions。两个可变字段都表示修正后的完整替换值：无需修改时必须逐字逐项照录原值，foreshadowActions 仅在纠偏明确要求删除全部行动时才可输出空数组。title、objective、openingState、endingState、mustHappen、hook、forbiddenFacts、characterBoundaries 均由程序继承，不得出现在输出中。若纠偏意见与固定契约冲突，忽略冲突项；其余 requiredRevisions 必须落实到可变字段。',
      '不得在 globalPosition、characterBoundaries 或 foreshadowActions 中使用 earliestReaderChapter 晚于本章的事实，也不得把 forbiddenFacts 的真相正文换一种说法泄露。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    16_384
  )
}

export function buildPreflightArbitrationRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  reviews: SpikeReviewArtifact[],
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext,
  finalPass = false
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    `你是砚秋，听雪庐主人。序监在 ChapterBrief ${finalPass ? '最终纠偏' : '纠偏'}后仍拒绝放行，现在由你做写前${finalPass ? '最终' : ''}仲裁。你必须区分角色私有认知、允许公开的表达与正文实际要求，既不能放过真实泄密，也不能用假设性风险误杀固定契约。`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【${finalPass ? '最终纠偏' : '纠偏'}后 ChapterBrief】\n${json(brief)}`,
      `【写前预检与复检】\n${json(reviews)}`,
      `【已通过章节】\n${json(prior)}`,
      `【输出结构】\n${json(reviewMergeShape(chapterIndex))}`,
      'rolePrivateCues 是固定的内部知识与披露上限。例如“知道十三次，但只透露多次”表示具体数字必须留在角色私域，正文只能出现“多次”；私域中存在该数字本身不构成泄密。',
      '阻断项必须引用纠偏后 ChapterBrief 中要求实际公开的原文证据。仅描述“如果角色说出”“可能会泄露”而 Brief 已明确禁止公开的假设，不得作为拒绝依据。',
      '若仍有真实 blocker/high，approved=false 并给出可执行修法；若复检只是误读固定契约，approved=true、requiredRevisions=[]，同时说明驳回理由。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildRoleSimulationRequest(
  chapterIndex: number,
  roleId: string,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const packet = buildRoleKnowledgePacket(roleId, chapterIndex)
  return request(
    '你是一个严格限知的角色侍从。只能依据收到的人物知识包，从人物欲望、情绪、底线和现场触发推演行为。你不知道作者真相、终局、未来剧情和其他角色私念；信息不足时必须保留未知，禁止替人物猜中真相。',
    [
      `【本角色唯一知识包】\n${json(packet)}`,
      `【当前可观察场景】\n${json(publicScene(chapter, packet))}`,
      `【输出结构】\n${json(roleSimulationShape(chapterIndex, roleId))}`,
      'knownFactsUsed 只能逐字复制“本角色唯一知识包”中的 knownFacts、beliefs 或 privateCues，不得自行概括成新事实。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    8_192
  )
}

export function buildDraftRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  roles: RoleSimulationArtifact[],
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const safeBrief = { ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) }
  return request(
    `你是听雪庐史官，负责第三人称限知网文正文。只写本章，不解释创作过程。人物行为服从角色推演；异常先呈现为可被日常经验解释的细节。${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【作品公开前提】\n${SPIKE_SAMPLE_BOOK.title}：${SPIKE_SAMPLE_BOOK.premise}\n${SPIKE_SAMPLE_BOOK.narrative}`,
      `【读者截至本章可知事实】\n${json(readerKnownFacts(chapterIndex))}`,
      `【已通过章节接口】\n${json(prior)}`,
      `【本章章纲】\n${json(safeBrief)}`,
      `【角色推演】\n${json(roles)}`,
      `【正文目标】\n约 ${chapter.targetCharacters} 个中文字符；短段落为默认节奏，动作或高密度情绪允许必要长段。`,
      'mustHappen、foreshadowActions、endingState 与 hook 必须逐项落实；foreshadowActions 是正文交付要求，不是可选建议。',
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    Math.max(16_384, chapter.targetCharacters * 4)
  )
}

export function buildEditRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  draft: ChapterTextArtifact,
  mechanical: SpikeMechanicalArtifact,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(draft.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  return request(
    `你是听雪庐校书。保留事件、人物动机、叙事视角、证据和章尾钩子，只修语言、节奏、短段落、对白质感、重复和 AI 腔。禁止新增真相或剧情。${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【章级约束】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【机械检查】\n${json(mechanical)}`,
      `【待修正文】\n${json(draft)}`,
      `【完整交付要求】\n必须返回全文，不得缩写、概述或删减既有事件。mustHappen、foreshadowActions、endingState 与 hook 必须逐项保留或落实。当前正文去除空白后 ${currentCharacters} 字符；修订稿目标约 ${chapter.targetCharacters} 字符，去除空白后不得少于 ${minimumCharacters} 字符。`,
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    Math.max(16_384, chapter.targetCharacters * 4)
  )
}

export function buildReviewRequest(
  chapterIndex: number,
  dimension: Exclude<SpikeReviewDimension, 'preflight'>,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const role = dimension === 'continuity'
    ? '你是听雪庐序监。检查上下章连续性、角色认知越权、设定、伏笔、场景状态和证据链。'
    : '你是听雪庐监制。从全局主线、人物行为逻辑、章节价值、终局方向、悬念层级、文风和 AI 痕迹验收。'
  return request(
    `${role} 不得仅给分数或空泛评价；不通过时必须引用正文证据并给出不改变锁定事实的定向修法。不得补造未提供的人物外貌、经历、关系或身份信息来证明问题。`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【已通过章节】\n${json(prior)}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【待审正文】\n${json(text)}`,
      `【输出结构】\n${json(reviewShape(chapterIndex, dimension))}`,
      '必须先逐项核对 ChapterBrief 的 mustHappen、foreshadowActions、endingState 与 hook 是否在正文真实落地；任一缺失均为 high，必须引用缺失项原文并给出最小补回方案，不得只检查主事件。',
      'blocker/high 的结论必须能同时由“全局权威事实、已通过章节、ChapterBrief、待审正文”中的明确内容支持；若推理依赖未提供的外貌、性别、关系或身份细节，该问题无效。mustNotAssume 同时禁止正向认定与“不是某人”一类否定性身份认定。',
      'code 必须按问题语义生成稳定的大写英文下划线编码，例如 MOTIVE_GAP；不得复制输出结构中的 EXAMPLE_ISSUE_DO_NOT_COPY。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildMergeRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  reviews: SpikeReviewArtifact[],
  attempt: TaskRequestContext,
  finalPass = false,
  mechanical?: SpikeMechanicalArtifact,
  priorCycle?: SpikeReviewCycleContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    `你是砚秋，听雪庐主人，也是唯一最终创作决策者。${finalPass ? '这是返修后的最终门禁。' : '汇合序监与监制的独立意见。'}你必须自己核验证据，不能机械投票；人物行为逻辑、锁定事实、信息边界和终局方向优先。`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【当前正文】\n${json(text)}`,
      `【独立审查】\n${json(reviews)}`,
      mechanical ? `【程序机械检查】\n${json(mechanical)}` : '',
      priorCycle ? `【上一轮有效裁决（含程序机械门禁）与返修合规核验】\n${json(priorCycle)}` : '',
      `【输出结构】\n${json(reviewMergeShape(chapterIndex))}`,
      mechanical ? '程序机械检查中的 blocker 或 high 必须进入 requiredRevisions，并将 approved 设为 false；不得以文风判断覆盖确定性门禁。' : '',
      priorCycle ? '必须审计裁决一致性：上一轮明确指定的改法若已由合规核验确认落实，不得在事实依据完全相同的情况下反向判为同类错误。若上一轮裁决本身确与锁定事实冲突，必须以 PRIOR_DECISION_CONFLICT_ 加原编码生成 code，并在 evidence 中同时引用冲突的锁定事实、上一轮 instruction 与当前正文；不得悄悄改换能力定义。' : '',
      '必须逐项核对 ChapterBrief 的 mustHappen、foreshadowActions、endingState 与 hook；任一缺失均须进入 requiredRevisions。',
      '独立审查只是待核证意见，不是权威事实。逐项核对 blocker/high：若它依赖输入中不存在的人物外貌、经历、关系或身份细节，必须驳回，不得进入 requiredRevisions。mustNotAssume 同时禁止正向认定与“不是某人”一类否定性身份认定。',
      'requiredRevisions.code 必须按问题语义生成稳定的大写英文下划线编码；不得复制输出结构中的 EXAMPLE_ISSUE_DO_NOT_COPY。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildDecisionVerificationRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  decision: ReviewMergeArtifact,
  reviews: SpikeReviewArtifact[],
  attempt: TaskRequestContext,
  mechanical?: SpikeMechanicalArtifact,
  priorCycle?: SpikeReviewCycleContext
): SubagentStreamRequest {
  return request(
    '你是听雪庐独立裁决核验侍从。你不修改正文，也不重新创作，只检查砚秋的当前裁决是否完整、可执行且服从更高优先级的锁定事实与 ChapterBrief。',
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【当前正文】\n${json(text)}`,
      `【独立审查】\n${json(reviews)}`,
      mechanical ? `【程序机械检查】\n${json(mechanical)}` : '',
      priorCycle ? `【上一轮有效裁决与合规核验】\n${json(priorCycle)}` : '',
      `【待核验砚秋裁决】\n${json(decision)}`,
      `【输出结构】\n${json(reviewMergeShape(chapterIndex))}`,
      'approved 表示“裁决本身是否合格”，不是正文是否通过。逐项检查：裁决是否处理了独立审查与程序机械检查中证据成立的 blocker/high；若驳回某项，summary 是否给出基于输入的具体理由；requiredRevisions 是否互不冲突且可在本轮执行。',
      '任何 instruction 都不得删除、弱化或重新解释 ChapterBrief 的 mustHappen、foreshadowActions、endingState、hook。“暂不解释”只禁止解释因果，不得抹掉已要求显影的可观察信号。',
      '若裁决合格，approved=true、requiredRevisions=[]。若不合格，approved=false；requiredRevisions 只描述裁决缺陷，code 使用 DECISION_CONFLICT_、DECISION_OMISSION_ 或 DECISION_UNEXECUTABLE_ 前缀，evidence 必须同时引用冲突的裁决原文与更高优先级约束。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildDecisionReconciliationRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  decision: ReviewMergeArtifact,
  verification: ReviewMergeArtifact,
  reviews: SpikeReviewArtifact[],
  attempt: TaskRequestContext,
  mechanical?: SpikeMechanicalArtifact,
  priorCycle?: SpikeReviewCycleContext
): SubagentStreamRequest {
  return request(
    '你是砚秋，听雪庐主人。独立裁决核验发现你刚才的裁决存在冲突、遗漏或不可执行项。现在只重议裁决，不改正文；输出一份可直接交给史官执行的完整替代裁决。',
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【当前正文】\n${json(text)}`,
      `【独立审查】\n${json(reviews)}`,
      mechanical ? `【程序机械检查】\n${json(mechanical)}` : '',
      priorCycle ? `【上一轮有效裁决与合规核验】\n${json(priorCycle)}` : '',
      `【原裁决】\n${json(decision)}`,
      `【裁决核验意见】\n${json(verification)}`,
      `【输出结构】\n${json(reviewMergeShape(chapterIndex))}`,
      '这是正文裁决，不是元审查回执。逐项处理核验确认的裁决缺陷，并重新核对 mustHappen、foreshadowActions、endingState、hook 与程序 blocker/high。不得为了消除冲突而弱化 ChapterBrief。',
      '若正文无需修改，approved=true、requiredRevisions=[]；否则 approved=false，每项 requiredRevisions 必须给出稳定 code、正文 target、当前 evidence 与本轮可执行 instruction。不得输出 DECISION_CONFLICT_ 等元审查编码作为正文返修编码。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildRevisionRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  decision: ReviewMergeArtifact,
  attempt: TaskRequestContext,
  compliance?: ReviewMergeArtifact
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(text.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  return request(
    '你是听雪庐史官，执行砚秋批准的定向返修。只改审查指出的位置，保留已确认优点、全部必发生事件和人物动机；禁止借返修新增解释、真相或作者全知信息。',
    [
      `【章级约束】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【砚秋裁决】\n${json(decision)}`,
      compliance ? `【返修合规核验】\n${json(compliance)}` : '',
      `【当前正文】\n${json(text)}`,
      `【完整交付要求】\n必须返回全文，不得只返回修改片段。当前正文去除空白后 ${currentCharacters} 字符；返修稿目标约 ${chapter.targetCharacters} 字符，去除空白后不得少于 ${minimumCharacters} 字符。章级约束中的 mustHappen、foreshadowActions、endingState 与 hook 必须全部保留或落实。`,
      'revisionReceipts 必须与砚秋裁决 requiredRevisions 的 code 逐项一一对应，不得漏项、合并或新增。每项 applied 必须为 true，evidence 必须引用返修后正文中实际落实该指令的句子或事件；若尚未落实，先修改正文再填写回执。回执不是审查结论，后续侍从仍会独立复核。',
      `【输出结构】\n${json(revisionTextShape(chapter, decision))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    Math.max(16_384, chapter.targetCharacters * 4)
  )
}

export function buildRevisionVerificationRequest(
  chapterIndex: number,
  decision: ReviewMergeArtifact,
  text: ChapterTextArtifact,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  return request(
    '你是听雪庐返修合规核验侍从。你只核对砚秋已下达的 requiredRevisions 是否真实落实到当前正文，不评价新问题、不扩写标准、不因个人文风偏好拒绝。回执只是待核证声明，必须以正文实际内容为准。',
    [
      `【原始砚秋裁决】\n${json(decision)}`,
      `【待验收返修正文】\n${json(text)}`,
      `【输出结构】\n${json(revisionComplianceShape(chapterIndex))}`,
      `逐项核对这些原始编码：${decision.requiredRevisions.map(item => item.code).join('、')}。若全部真实落实，approved=true 且 requiredRevisions=[]。若有任何一项只写了回执却未完整落实，approved=false，并在 requiredRevisions 中逐项沿用原始 code；target、evidence 和 instruction 必须指出当前正文尚未落实之处。不得创造原裁决之外的编码。`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

function request(
  system: string,
  prompt: string,
  attempt: TaskRequestContext,
  maxTokens: number
): SubagentStreamRequest {
  return {
    system: `${system}\n\n${JSON_ONLY}`,
    messages: [{ role: 'user', content: prompt }],
    temperature: attempt.plan.kind === 'repair' ? 0.2 : undefined,
    maxTokens,
    timeoutMs: 600_000,
    transportRetries: 1
  }
}

function repairBlock(attempt: TaskRequestContext): string {
  if (attempt.attemptIndex === 0) return ''
  const previous = attempt.previousRaw?.slice(-24_000) ?? ''
  return [
    '【上次结果未通过契约】',
    `失败类型：${attempt.previousFailureKind ?? 'unknown'}`,
    `校验错误：${json(attempt.validationErrors)}`,
    `上次原文：${previous}`,
    '请完整重做合法 JSON；只修契约问题，不降低语义内容。'
  ].join('\n')
}

function effectiveCharacters(text: string): number {
  return text.replace(/\s/g, '').length
}

function globalBookContext(): string {
  return json({
    title: SPIKE_SAMPLE_BOOK.title,
    premise: SPIKE_SAMPLE_BOOK.premise,
    narrative: SPIKE_SAMPLE_BOOK.narrative,
    styleRules: SPIKE_SAMPLE_BOOK.styleRules,
    lockedEndings: SPIKE_SAMPLE_BOOK.lockedEndings,
    facts: SPIKE_SAMPLE_BOOK.facts,
    factInterpretations: SPIKE_SAMPLE_BOOK.factInterpretations,
    characters: SPIKE_SAMPLE_BOOK.characters
  })
}

function publicScene(chapter: SpikeChapterContract, packet: RoleKnowledgePacket) {
  return {
    chapterIndex: chapter.index,
    openingState: chapter.openingState,
    participantNames: chapter.participantIds.map(id => SPIKE_SAMPLE_BOOK.characters.find(item => item.id === id)?.name ?? id),
    privateCue: packet.privateCues,
    instruction: '只推演此人面对当前现场最自然的行为，不负责完成作者章纲。'
  }
}

function chapterBriefShape(chapter: SpikeChapterContract) {
  return {
    chapterIndex: chapter.index,
    title: chapter.title,
    globalPosition: '本章在五章验证与长篇主线中的位置',
    objective: chapter.objective,
    openingState: chapter.openingState,
    endingState: chapter.endingState,
    mustHappen: chapter.mustHappen,
    forbiddenFacts: chapter.forbiddenFactIds,
    characterBoundaries: buildChapterCharacterBoundaries(chapter.index),
    foreshadowActions: ['本章新增、推进或暂不处理的伏笔动作'],
    hook: chapter.hook
  }
}

function chapterBriefPatchShape(
  chapter: SpikeChapterContract,
  brief: ChapterBriefArtifact
): ChapterBriefPatchArtifact {
  return {
    chapterIndex: chapter.index,
    globalPosition: brief.globalPosition,
    foreshadowActions: brief.foreshadowActions
  }
}

function roleSimulationShape(chapterIndex: number, roleId: string): RoleSimulationArtifact {
  return {
    chapterIndex,
    roleId,
    immediateGoal: '角色此刻目标',
    emotion: '具体情绪与来源',
    knownFactsUsed: ['只列知识包内事实'],
    unknownsPreserved: ['明确保持未知的事项'],
    actions: [{ action: '最可能行动', motive: '人物动机', trigger: '现场触发', expectedConsequence: '角色可预期后果' }],
    unacceptableActions: ['违背人设、认知或底线的行动'],
    dialogueIntent: '对白真正想达到的目的'
  }
}

function chapterTextShape(chapter: SpikeChapterContract): ChapterTextArtifact {
  return {
    chapterIndex: chapter.index,
    title: chapter.title,
    chapter: '完整正文，段落间使用两个换行符',
    summary: '只含本章已公开事实的摘要',
    changes: ['本章造成的可观察状态变化']
  }
}

function revisionTextShape(
  chapter: SpikeChapterContract,
  decision: ReviewMergeArtifact
): RevisionTextArtifact {
  return {
    ...chapterTextShape(chapter),
    revisionReceipts: decision.requiredRevisions.map(revision => ({
      code: revision.code,
      applied: true,
      evidence: REVISION_EVIDENCE_PLACEHOLDER
    }))
  }
}

function reviewShape(chapterIndex: number, dimension: SpikeReviewDimension): SpikeReviewArtifact {
  return {
    chapterIndex,
    dimension,
    approved: false,
    summary: '审查结论',
    findings: [{ severity: 'high', code: 'EXAMPLE_ISSUE_DO_NOT_COPY', evidence: '正文原句或明确契约项', message: '具体问题', fix: '可执行修法' }],
    requiredRevisions: ['必须执行的定向修改'],
    globalImpact: '对后续因果、角色、伏笔或终局的影响；无则说明无'
  }
}

function reviewMergeShape(chapterIndex: number): ReviewMergeArtifact {
  return {
    chapterIndex,
    approved: false,
    summary: '砚秋汇合裁决',
    requiredRevisions: [{ code: 'EXAMPLE_ISSUE_DO_NOT_COPY', target: '具体段落或事件', evidence: '原文证据', instruction: '不改锁定事实的修订指令' }],
    retainedStrengths: ['返修时必须保留的优点']
  }
}

function revisionComplianceShape(chapterIndex: number): ReviewMergeArtifact {
  return {
    chapterIndex,
    approved: true,
    summary: '逐项核对原始砚秋裁决是否已真实落实到正文',
    requiredRevisions: [],
    retainedStrengths: ['已真实落实且不得在合规补修中回退的裁决项']
  }
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2)
}
