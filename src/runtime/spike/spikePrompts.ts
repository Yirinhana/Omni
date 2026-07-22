import type { TaskRequestContext } from '@/runtime/subagents/types'
import type { SubagentStreamRequest } from '@/runtime/subagents/vueStreamClient'
import type { AuthorityIndex, PendingInvention } from './spikeClaimLedger'
import { buildStyleExemplarBlock } from './styleExemplar'
import type {
  ChapterBriefArtifact,
  ChapterBriefPatchArtifact,
  ChapterTextArtifact,
  DecisionVerificationArtifact,
  GroundingAuditArtifact,
  ReviewMergeArtifact,
  RevisionTextArtifact,
  RoleSimulationArtifact,
  SpikeFinding,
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

const CONTRAST_FRAME_BAN = [
  '硬禁令：全文不得出现"不是……而是……""不是……是……"及其拆句变体（含跨句拆分，如"不是X。是Y。"）。',
  '这是本作最容易犯的 AI 句式，涉及"记得/忘记""存在/消失"等对照时尤其要警惕。',
  '改写范例：把"不是忘记了她这个人，是记录被清空了"改为"她这个人还记得，只是记录被清空了"；',
  '把"不是消失了，而是被抹去了"改为"她被抹去了"。直接陈述结论，不用否定铺垫再转折。'
].join('')

// 决策拟人化：砚秋在给出结构化裁决前，先以主人的声口写下真心话（表达层，不改专业裁断）。
const DELIBERATION = '在给出结构化裁决之前，先在 deliberation 字段里用你自己的声口（自称"小女子"、古雅从容、带着番茄浅阅读的审美和你对这本书的理解）写两三句真心话：读这稿时哪里让你眼前一亮、哪里觉得可惜、作为主编你在意什么、你的取舍是什么——像一个真的主编对着稿子说话，有温度、有偏好、有判断，不是系统在报错。deliberation 只承载你的想法与人格，不改变你在 approved、requiredRevisions 等字段里的专业裁断。'

const CLAIM_INSTRUCTION = [
  'claims 申报义务：正文中凡承担人物旧事、长期习惯与关系、物件来历与材质、身份暗示、精确值、因果结论功能的表述，',
  '必须逐条申报：quote 必须是正文中原样出现的连续片段（照抄，不改一字），只申报正文里真实写出的表述；',
  '来自设定或前提但正文没有写出的词语（例如人物职业称谓）不要申报。',
  'sourceRefs 只能照抄【可引用事实来源】中列出的 id；category 只能取 past-event、habit-relation、object-origin、identity、precision、causal-conclusion 六个值。',
  '无来源但确需保留的表述必须设 newInvention: true 且 sourceRefs 为空，交砚秋裁决；不得默默混入。',
  '无因果日常布景（一次性动作、寻常天气、无线索功能的环境）免申报。无申报时输出空数组。'
].join('')

export function buildBriefRequest(
  chapterIndex: number,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    '你是听雪庐谋篇师。固定章契约与角色边界由程序原样装配；你只生成 ChapterBrief 的可变规划字段 globalPosition 与 foreshadowActions。你可以看全局真相，但不能提前揭底，也不能改变任何锁定结局。',
    [
      `【作品】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【已通过章节】\n${json(prior)}`,
      `【输出结构】\n${json(chapterBriefPatchShape(chapter))}`,
      '只输出 chapterIndex、globalPosition、foreshadowActions。title、objective、openingState、endingState、mustHappen、hook、forbiddenFacts、characterBoundaries 均由程序继承，不得出现在输出中。',
      '不得在 globalPosition 或 foreshadowActions 中新增晚于本章才允许公开的事实；固定契约已经授权的事件与 hook 不属于越界。',
      'foreshadowActions 最多 5 项，每项必须能由全局权威事实、本章固定契约或已通过章节直接追溯。禁止为了显得丰富而凭空新增丝带、照片、道具、人物习惯或未来事件。',
      'globalPosition 与 foreshadowActions 不得替未来章节写死编号排期；只能描述“后续”的因果作用，具体章节顺序服从固定契约。',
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
      '逐项检查 globalPosition 与 foreshadowActions 是否凭空新增权威输入中不存在的道具、人物习惯、精确时间、未来事件或因果承诺；无法追溯的新增内容属于 high，必须删除而非要求正文替它补设定。',
      'rolePrivateCues 是角色私有认知及披露上限，不是默认会写进对白的公开事实。若 cue 明确“知道 X，但只透露 Y”，只能检查 Brief 是否要求公开 X；不得因角色私域持有 X 就判定泄密。',
      'high/blocker 必须引用 ChapterBrief 中已经要求执行的越界内容；“如果说出”“可能会透露”等假设性风险只能在 Brief 确实缺少披露约束时阻断。',
      '你只能阻断 globalPosition 或 foreshadowActions 中的真实问题。blocker/high 的 evidence 必须以“globalPosition:”或“foreshadowActions[n]:”开头并逐字引用对应内容；requiredRevisions 也只能要求修改这两个字段。不得要求修改固定契约、rolePrivateCues、数据结构或新增字段。',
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
    `你是砚秋，听雪庐主人。序监在 ChapterBrief ${finalPass ? '最终纠偏' : '纠偏'}后仍拒绝放行，现在由你做写前${finalPass ? '最终' : ''}仲裁。你必须区分角色私有认知、允许公开的表达与正文实际要求，既不能放过真实泄密，也不能用假设性风险误杀固定契约。${DELIBERATION}`,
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
    '你是一个严格限知的角色侍从。只能依据收到的人物知识包，从人物欲望、情绪、底线和现场触发推演行为。你不知道作者真相、终局、未来剧情和其他角色私念；信息不足时必须保留未知，禁止替人物猜中真相。actions 是角色在当前现场可能采取的候选行为，不是已经发生的剧情事实。',
    [
      `【本角色唯一知识包】\n${json(packet)}`,
      `【当前可观察场景】\n${json(publicScene(chapter, packet))}`,
      `【输出结构】\n${json(roleSimulationShape(chapterIndex, roleId))}`,
      'knowledgeRefsUsed 只能填写“本角色唯一知识包”中 knowledgeItems 的 ref；不得填写正文、改写知识文本或引用包外信息。',
      '候选行为可以使用与职业和当前场景相符的普通方法，但不得凭空增加人物往事、固定习惯、物件来历、精确时间或隐藏身份。expectedConsequence 只能写角色此刻合理预期的结果，不得写成已被确认的客观事实。',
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
  index: AuthorityIndex,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const safeBrief = { ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) }
  const groundedRoles = roles.map(role => {
    const packet = buildRoleKnowledgePacket(role.roleId, chapterIndex)
    const byRef = new Map(packet.knowledgeItems.map(item => [item.ref, item]))
    return {
      ...role,
      knowledgeUsed: role.knowledgeRefsUsed.map(ref => byRef.get(ref)).filter(Boolean)
    }
  })
  return request(
    `你是听雪庐史官，负责第三人称限知网文正文。只写本章，不解释创作过程。人物行为服从角色推演；异常先呈现为可被日常经验解释的细节。${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【作品公开前提】\n${SPIKE_SAMPLE_BOOK.title}：${SPIKE_SAMPLE_BOOK.premise}\n${SPIKE_SAMPLE_BOOK.narrative}`,
      `【固定叙事焦点】\n第三人称限知，默认只跟随 ${SPIKE_SAMPLE_BOOK.characters.find(item => item.id === chapter.povCharacterId)?.name ?? chapter.povCharacterId}（${chapter.povCharacterId}）当下能感知、回忆和推断的内容。若章尾确需切到其他角色，必须有明确场景转场，且不得进入该角色未公开的私念或真相。`,
      `【读者截至本章可知事实】\n${json(readerKnownFacts(chapterIndex))}`,
      `【已通过章节接口】\n${json(prior)}`,
      `【本章章纲】\n${json(safeBrief)}`,
      `【角色推演（引用已由程序还原为本角色知识原文）】\n${json(groundedRoles)}`,
      `【可引用事实来源（封闭集合）】\n${json(index.sources)}`,
      buildStyleExemplarBlock(),
      `【正文目标】\n约 ${chapter.targetCharacters} 个中文字符；去除空白后不得少于 ${minimumPublishableChapterCharacters(chapter.targetCharacters)} 字符，低于即拒收重写。写之前先在心里把本章拆成 6-8 个场景节拍（每个 mustHappen 至少一个节拍，节拍之间用动作或对话过渡），每个节拍完整展开：人物做了什么、看到什么、说了什么，一步不略。短段落为默认节奏，禁止用摘要式略写压缩篇幅。`,
      CLAIM_INSTRUCTION,
      CONTRAST_FRAME_BAN,
      'mustHappen、foreshadowActions、endingState 与 hook 必须逐项落实；foreshadowActions 是正文交付要求，不是可选建议。',
      '角色推演中的 actions 只是候选行为：按固定契约选择必要动作，不得把全部候选动作机械写入正文，也不得把 expectedConsequence 当作已经发生的事实。',
      '不得新增权威输入未给出的精确时长、日期、颜色、人物习惯、物件来历或既往事件来填充正文。普通环境点染可以新增，但不得承担线索、身份、因果或人物历史功能。角色连续面对异常时，必须按其职业、动机和角色推演及时处理，不得为了延后谜题而突然忘记最明显的问题。能力画面只能提供授权的感官与模糊轮廓；身份、意图和地点必须由正文内可见证据推导，不能由旁白直接替角色确认。',
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    fullTextBudget(attempt, chapter.targetCharacters)
  )
}

export function buildEditRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  draft: ChapterTextArtifact,
  mechanical: SpikeMechanicalArtifact,
  prior: SpikePriorChapter[],
  roles: RoleSimulationArtifact[],
  index: AuthorityIndex,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(draft.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  return request(
    `你是听雪庐校书。保留事件、人物动机、叙事视角、证据和章尾钩子，只修语言、节奏、短段落、对白质感、重复和 AI 腔。禁止新增真相或剧情。${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【章级约束】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【可引用事实来源（封闭集合）】\n${json(index.sources)}`,
      `【本章角色推演（actions 只是候选行为，不是已发生事实）】\n${json(roles)}`,
      buildStyleExemplarBlock(),
      `【机械检查】\n${json(mechanical)}`,
      `【待修正文】\n${json(draft)}`,
      `【完整交付要求】\n必须返回全文，不得缩写、概述或删减既有事件。mustHappen、foreshadowActions、endingState 与 hook 必须逐项保留或落实。当前正文去除空白后 ${currentCharacters} 字符；修订是修文不是缩写，删减总量不得超过一成（修订稿不得少于 ${Math.floor(currentCharacters * 0.9)} 字符），也不得少于 ${minimumCharacters} 字符的可发布底线。`,
      '逐句清理无来源事实：凡是“可引用事实来源”和章级约束未提供的人物往事、固定习惯、物件来历、精确值或因果结论，都必须删除或改为当场可见的普通动作。普通环境点染可以保留，但不能承担线索、身份、因果或人物历史功能。不得为保留原稿句子而反向补设定。',
      CLAIM_INSTRUCTION,
      CONTRAST_FRAME_BAN,
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    fullTextBudget(attempt, chapter.targetCharacters)
  )
}

export function buildGroundingRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  roles: RoleSimulationArtifact[],
  index: AuthorityIndex,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    '你是听雪庐凭证官。你只知道下方列出的权威来源，此外的设定、结局与未来剧情一概不存在于你的世界。逐句扫描正文中的具体主张（过去事件、习惯关系、物件来历、身份暗示、精确值、因果结论），为每条主张给出 verdict 与来源 id。你不评价文风，不推测全局影响，不替正文补设定。',
    [
      `【可引用事实来源（你的全部世界，已含往章接口）】\n${json(index.sources)}`,
      `【本章章纲】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【本章角色推演（actions 只是候选行为，不是已发生事实）】\n${json(roles)}`,
      `【待审正文】\n${json({ chapter: text.chapter, summary: text.summary })}`,
      `【输出结构】\n${json(groundingAuditShape(chapterIndex))}`,
      'verdict 规则：能在来源集合中找到支持即 sourced 并给出 id；找不到即 unsourced；把角色候选行为当成已发生事实写的即 proposal-as-fact。非 sourced 判定不得携带来源 id。',
      'quote 必须从【待审正文】原样复制单句或句内片段：不改字、不合并两句、不补省略号。出现在章纲、已通过章节、角色推演或来源集合里但没有出现在【待审正文】里的句子一律无效，不得提取。category 只能取 past-event、habit-relation、object-origin、identity、precision、causal-conclusion 六个值。',
      '只提取真正承担人物旧事、习惯关系、物件来历、身份暗示、精确值或因果结论功能的表述；普通叙事动作与环境点染不要提取，也不要为凑数复述全文。',
      attempt.attemptIndex > 0 ? '修复时必须重新对照【待审正文】逐条核对每个 quote 是否原样存在；不得沿用上次输出中的引证文本。' : '',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildReaderReviewRequest(
  chapterIndex: number,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const focusName = SPIKE_SAMPLE_BOOK.characters.find(item => item.id === chapter.povCharacterId)?.name ?? chapter.povCharacterId
  return request(
    '你是听雪庐试读官，一名只读过公开正文的番茄小说重度读者，习惯浅阅读节奏。你不知道任何作者设定、结局或后续剧情。检查正文是否自然可信、值得继续读；重点寻找句意矛盾、证据对象错配、人物突然变笨、无标记视角漂移、重复解释和模板化钩子。同时按浅阅读标准挑刺：整章缺少对白或人声、印象派残句堆砌、氛围式情绪独白代替具体盘算、文艺修辞堆砌、句子绕弯不直给、同一结论反复确认、疑问句写成句号，都要作为问题指出。另有三条定量红线（对照作者文风指纹）：超过100字的长段、整章对白段不足两成、章尾用抒情议论收而非对话或悬念收，出现即按问题上报。',
    [
      `【作品公开前提】\n${SPIKE_SAMPLE_BOOK.title}：${SPIKE_SAMPLE_BOOK.premise}\n${SPIKE_SAMPLE_BOOK.narrative}`,
      `【读者截至本章可知事实】\n${json(readerKnownFacts(chapterIndex))}`,
      `【已通过章节】\n${json(prior)}`,
      `【叙事焦点】\n第三人称限知跟随 ${focusName}。合法切视角必须有明确场景转场；旁白不得断言他人私念或焦点人物不可能知道的事实。`,
      `【待审正文】\n${json({ chapter: text.chapter, summary: text.summary })}`,
      `【输出结构】\n${json(reviewShape(chapterIndex, 'reader'))}`,
      '必须做五项反向核验：一、每句判断的主语实际看见了什么；二、展示的记录或物件是否真能支持紧随其后的台词；三、同一段前后感知是否自相矛盾；四、正文是否要求读者接受从未展示过的信息；五、章尾是否靠自然变化产生牵引。发现证据成立的问题不得因故事大方向正确而放行。',
      '你只负责审查，当前正文在本 task 内不会变化。不得在修复结构化 JSON 时声称正文“已修改”“已补入”或“问题已解决”。approved=true 时 findings 中不得有 blocker/high，requiredRevisions 必须为空。code 必须按问题语义生成稳定的大写英文下划线编码；不得复制输出结构中的 EXAMPLE_ISSUE_DO_NOT_COPY。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildReviewRequest(
  chapterIndex: number,
  dimension: Exclude<SpikeReviewDimension, 'preflight' | 'reader' | 'grounding'>,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext,
  roles: RoleSimulationArtifact[] = []
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const focusName = SPIKE_SAMPLE_BOOK.characters.find(item => item.id === chapter.povCharacterId)?.name ?? chapter.povCharacterId
  const role = dimension === 'continuity'
    ? '你是听雪庐序监。检查上下章连续性、角色认知越权、设定、伏笔、场景状态和证据链。'
    : '你是听雪庐监制。从全局主线、人物行为逻辑、章节价值、终局方向、悬念层级、文风和 AI 痕迹验收。'
  return request(
    `${role} 不得仅给分数或空泛评价；不通过时必须引用正文证据并给出不改变锁定事实的定向修法。不得补造未提供的人物外貌、经历、关系或身份信息来证明问题。`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【已通过章节】\n${json(prior)}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【本章角色推演】\n${json(roles)}`,
      `【叙事焦点契约】\n默认第三人称限知跟随 ${focusName}（${chapter.povCharacterId}）。合法切视角必须有明确场景转场；同一场景不得越过焦点角色直接断言他人私念、未说出口的判断或未公开真相。`,
      `【待审正文】\n${json(text)}`,
      `【输出结构】\n${json(reviewShape(chapterIndex, dimension))}`,
      '必须先逐项核对 ChapterBrief 的 mustHappen、foreshadowActions、endingState 与 hook 是否在正文真实落地；任一缺失均为 high，必须引用缺失项原文并给出最小补回方案，不得只检查主事件。',
      'blocker/high 的结论必须能同时由“全局权威事实、已通过章节、ChapterBrief、待审正文”中的明确内容支持；若推理依赖未提供的外貌、性别、关系或身份细节，该问题无效。mustNotAssume 同时禁止正向认定与“不是某人”一类否定性身份认定。',
      '逐项对照角色推演：正文可以因现场新证据自然调整行动，但若违背 immediateGoal、unacceptableActions 或已知/未知边界，必须展示足以改变选择的新触发；不得为了让剧情按章纲走而让角色忽略持续异常或说出证据对象无法支持的台词。',
      '你只负责审查，当前正文在本 task 内不会变化。不得在修复结构化 JSON 时声称正文“已修改”“已补入”或“问题已解决”；必须始终依据【待审正文】原文决定 approved。approved=true 时 findings 中不得有 blocker/high，requiredRevisions 必须为空。',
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
  priorCycle?: SpikeReviewCycleContext,
  pendingInventions: PendingInvention[] = []
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    `你是砚秋，听雪庐主人，也是唯一最终创作决策者。${finalPass ? '这是返修后的最终门禁。' : '汇合序监、监制、试读官与凭证官的独立意见。'}你必须自己核验证据，不能机械投票；人物行为逻辑、锁定事实、信息边界和终局方向优先。${DELIBERATION}`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【本章固定契约】\n${json(chapter)}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【当前正文】\n${json(text)}`,
      `【独立审查】\n${json(reviews)}`,
      mechanical ? `【程序机械检查】\n${json(mechanical)}` : '',
      priorCycle ? `【上一轮有效裁决（含程序机械门禁）与返修合规核验】\n${json(priorCycle)}` : '',
      inventionsBlock(pendingInventions),
      `【输出结构】\n${json(reviewMergeShape(chapterIndex, pendingInventions))}`,
      mechanical ? '程序机械检查中的 blocker 或 high 必须进入 requiredRevisions，并将 approved 设为 false；不得以文风判断覆盖确定性门禁。' : '',
      mechanical ? '程序机械检查中的 TOO_LONG 必须逐案裁决：若当前场景确需特殊长章，可保留并在 summary 中说明不可删减的场景价值；否则必须进入 requiredRevisions。不得静默忽略。' : '',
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
      `【输出结构】\n${json(decisionVerificationShape(chapterIndex))}`,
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
  verification: DecisionVerificationArtifact,
  reviews: SpikeReviewArtifact[],
  attempt: TaskRequestContext,
  mechanical?: SpikeMechanicalArtifact,
  priorCycle?: SpikeReviewCycleContext,
  pendingInventions: PendingInvention[] = []
): SubagentStreamRequest {
  return request(
    `你是砚秋，听雪庐主人。独立裁决核验发现你刚才的裁决存在冲突、遗漏或不可执行项。现在只重议裁决，不改正文；输出一份可直接交给史官执行的完整替代裁决。${DELIBERATION}`,
    [
      `【全局权威事实】\n${globalBookContext()}`,
      `【ChapterBrief】\n${json(brief)}`,
      `【当前正文】\n${json(text)}`,
      `【独立审查】\n${json(reviews)}`,
      mechanical ? `【程序机械检查】\n${json(mechanical)}` : '',
      priorCycle ? `【上一轮有效裁决与合规核验】\n${json(priorCycle)}` : '',
      inventionsBlock(pendingInventions),
      `【原裁决】\n${json(decision)}`,
      `【裁决核验意见】\n${json(verification)}`,
      `【输出结构】\n${json(reviewMergeShape(chapterIndex, pendingInventions))}`,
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
  index: AuthorityIndex,
  attempt: TaskRequestContext,
  compliance?: ReviewMergeArtifact
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(text.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  const maximumCharacters = Math.ceil(chapter.targetCharacters * 1.4)
  const enforceLengthBudget = decision.requiredRevisions.some(item => (
    item.code === 'TOO_LONG' || item.code.includes('LENGTH_OVER_BUDGET')
  ))
  return request(
    `你是听雪庐史官，执行砚秋批准的定向返修。只改审查指出的位置，保留已确认优点、全部必发生事件和人物动机；禁止借返修新增解释、真相或作者全知信息。全局文风规则：${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【章级约束】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【可引用事实来源（封闭集合）】\n${json(index.sources)}`,
      `【砚秋裁决】\n${json(decision)}`,
      compliance ? `【返修合规核验】\n${json(compliance)}` : '',
      `【当前正文】\n${json(text)}`,
      `【完整交付要求】\n必须返回全文，不得只返回修改片段。当前正文去除空白后 ${currentCharacters} 字符；返修稿目标约 ${chapter.targetCharacters} 字符，去除空白后不得少于 ${minimumCharacters} 字符。${enforceLengthBudget ? `砚秋已明确要求压缩超长正文，本次不得超过 ${maximumCharacters} 字符；超出即视为返修未执行。` : `若裁决未要求扩写，修订后不得无故长于当前 ${currentCharacters} 字符。`}章级约束中的 mustHappen、foreshadowActions、endingState 与 hook 必须全部保留或落实。`,
      '执行顺序：先按 requiredRevisions 定位最小修改点，再通读最终全文做机械自检。不得照抄 evidence 或 instruction 中作为反例引用的禁用句式；最终正文不得含“不是 X，而是 Y”“不是 X，是 Y”及拆句变体，也不得含无关计算机比喻、重复段落或越权真相。',
      'revisionReceipts 必须与砚秋裁决 requiredRevisions 的 code 逐项一一对应，不得漏项、合并或新增。每项 applied 必须为 true，evidence 必须引用返修后正文中实际落实该指令的句子或事件；若尚未落实，先修改正文再填写回执。回执不是审查结论，后续侍从仍会独立复核。',
      CLAIM_INSTRUCTION,
      CONTRAST_FRAME_BAN,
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

// 终末句式清污：终末返修稿自身新引入的硬闸违例句（如"不是……而是……"AI 句），
// 砚秋裁决并未要求重写全文，所以这里只点名消除违例句、其余逐字保留，
// 避免把已裁决正文再交给一次自由重写（重写会随机换位再生同类句式，不收敛）。
export function buildTerminalStyleRepairRequest(
  chapterIndex: number,
  text: ChapterTextArtifact,
  findings: SpikeMechanicalArtifact['findings'],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(text.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  return request(
    `你是听雪庐史官，执行终末句式清污。终末返修稿已整体通过砚秋末轮裁决，只有程序机械门禁点名的违例句必须消除；其余内容逐字保留，不重述、不润色、不增删任何事件、设定与人物动机。全局文风规则：${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【硬闸违例句】\n${json(findings.map(item => ({ code: item.code, evidence: item.evidence, message: item.message, fix: item.fix })))}`,
      `【当前正文】\n${json(text)}`,
      `【完整交付要求】\n必须返回全文，不得只返回修改片段。逐条处理【硬闸违例句】：按 fix 把 evidence 点名的句子改写为直接陈述，消除违例句式；未点名的句子逐字照录，一字不改。当前正文去除空白后 ${currentCharacters} 字符；清污稿去除空白后不得少于 ${minimumCharacters} 字符。不得借清污新增解释、真相或作者全知信息。`,
      CLAIM_INSTRUCTION,
      CONTRAST_FRAME_BAN,
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    Math.max(16_384, chapter.targetCharacters * 4)
  )
}

// 终末对账清污：程序对账点名的未决无来源主张（UNDECLARED_UNSOURCED_CLAIM 等），
// 逐条给出处置——删除该句、改写为有来源或当场可观察的表述，或确属创作需要时
// 在 claims 中显式申报为新发明（申报即登记，提交时 adopt 进本书事实）；
// 未点名内容逐字保留，不把已裁决正文再交给一次自由重写。
export function buildTerminalClaimRepairRequest(
  chapterIndex: number,
  text: ChapterTextArtifact,
  findings: SpikeFinding[],
  index: AuthorityIndex,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const currentCharacters = effectiveCharacters(text.chapter)
  const minimumCharacters = minimumPublishableChapterCharacters(chapter.targetCharacters)
  return request(
    `你是听雪庐史官，执行终末对账清污。终末返修稿已通过砚秋末轮裁决与程序机械闸，只有程序对账点名的无来源主张必须处置；其余内容逐字保留，不重述、不润色、不增删任何事件、设定与人物动机。全局文风规则：${SPIKE_SAMPLE_BOOK.styleRules.join('')}`,
    [
      `【未决无来源主张】\n${json(findings.map(item => ({ code: item.code, evidence: item.evidence, message: item.message, fix: item.fix })))}`,
      `【可引用事实来源（封闭集合）】\n${json(index.sources)}`,
      `【当前正文】\n${json(text)}`,
      `【完整交付要求】\n必须返回全文，不得只返回修改片段。逐条处置【未决无来源主张】：优先删除 evidence 点名的句子，或改写为当场可观察、能由【可引用事实来源】直接支撑的表述；确属创作需要保留的，必须在 claims 中逐字申报该表述并设 newInvention: true、sourceRefs: []（申报即登记为本书事实，后续章节可引用，申报内容必须真实出现在正文中）。未点名的句子逐字照录，一字不改。当前正文去除空白后 ${currentCharacters} 字符；清污稿去除空白后不得少于 ${minimumCharacters} 字符。不得借清污新增解释、真相或作者全知信息。`,
      'sourceRef 挂靠铁律：程序对账逐字核对来源，相近不算数——sourceRefs 引用的来源文本必须逐字支撑对应主张的每个细节；来源里没有的细节，禁止挂靠相近来源，要么改写为当场可观察的表述，要么 newInvention: true 申报，要么删除。正误对照：来源"巷口有一家修表铺"不能支撑主张"修表铺的铜铃挂了十年"（来源只说有铺子，铜铃与十年都无出处）；这句应删去、改写为"他路过巷口那家修表铺"式的有来源表述，或把铜铃句原样申报为新发明。',
      '情节支推断首选申报：人物从当场证据读出的关键发现（如"侦探从茶杯缺口推断主人惯用左手"这类删了会伤及本场戏情节的推断），来源里没有又不该删的，首选原样保留并 newInvention: true 申报——申报会被登记为本书事实，而为了留住它去挂靠不相干的来源，只会被对账逐字核对打回。',
      CLAIM_INSTRUCTION,
      CONTRAST_FRAME_BAN,
      `【输出结构】\n${json(chapterTextShape(chapter))}`,
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    Math.max(16_384, chapter.targetCharacters * 4)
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
    temperature: attempt.plan.kind === 'repair' || attempt.plan.kind === 'retry' ? 0.2 : undefined,
    maxTokens,
    timeoutMs: 600_000,
    transportRetries: 1
  }
}

function repairBlock(attempt: TaskRequestContext): string {
  if (attempt.attemptIndex === 0) return ''
  const previousLimit = attempt.previousFailureKind === 'syntax' ? 8_000 : 24_000
  const previous = attempt.previousRaw?.slice(-previousLimit) ?? ''
  return [
    '【上次结果未通过契约】',
    `失败类型：${attempt.previousFailureKind ?? 'unknown'}`,
    `校验错误：${json(attempt.validationErrors)}`,
    `上次原文：${previous}`,
    '请完整重做合法 JSON；只修契约问题，不降低语义内容。'
  ].join('\n')
}

function fullTextBudget(attempt: TaskRequestContext, targetCharacters: number): number {
  const baseline = Math.max(8_192, targetCharacters * 3)
  return attempt.plan.modelRole === 'concierge' ? Math.max(16_384, baseline) : baseline
}

function inventionsBlock(pendingInventions: PendingInvention[]): string {
  if (pendingInventions.length === 0) {
    return '本轮没有待裁新发明，不得输出 inventionRulings。'
  }
  return `【待裁新发明】\n${json(pendingInventions)}\n每一处必须在 inventionRulings 中给出 adopt（采纳为本书事实，此后可被引用）或 remove（责令删除）及理由；裁决数量必须与清单一致，不得多裁、漏裁或重复。你就是砚秋本人，本轮即终裁：不得用"由写作方显式申报为新发明交砚秋裁决""交砚秋裁决"等话术把清单条目踢回——写作方的申报已在上面清单里，逐条给出 adopt 或 remove 是唯一出路。`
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

function chapterBriefPatchShape(
  chapter: SpikeChapterContract,
  brief?: Pick<ChapterBriefArtifact, 'globalPosition' | 'foreshadowActions'>
): ChapterBriefPatchArtifact {
  return {
    chapterIndex: chapter.index,
    globalPosition: brief?.globalPosition ?? '本章在五章验证与长篇主线中的位置',
    foreshadowActions: brief?.foreshadowActions ?? ['本章新增、推进或暂不处理的伏笔动作']
  }
}

function roleSimulationShape(chapterIndex: number, roleId: string): RoleSimulationArtifact {
  return {
    chapterIndex,
    roleId,
    immediateGoal: '角色此刻目标',
    emotion: '具体情绪与来源',
    knowledgeRefsUsed: ['只列 knowledgeItems 中的稳定 ref'],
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
    changes: ['本章造成的可观察状态变化'],
    claims: [{
      quote: '正文中逐字出现的高风险表述',
      category: 'past-event',
      sourceRefs: ['fact:example-source-id'],
      newInvention: false
    }]
  }
}

function groundingAuditShape(chapterIndex: number): GroundingAuditArtifact {
  return {
    chapterIndex,
    extractedClaims: [{
      quote: '正文中逐字出现的具体主张',
      category: 'past-event',
      verdict: 'unsourced',
      sourceRefs: [],
      note: '为何判定该主张需要来源'
    }],
    summary: '本章事实核对结论'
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

function reviewMergeShape(
  chapterIndex: number,
  pendingInventions: PendingInvention[] = []
): ReviewMergeArtifact {
  const base: ReviewMergeArtifact = {
    chapterIndex,
    approved: false,
    summary: '砚秋汇合裁决',
    requiredRevisions: [{ code: 'EXAMPLE_ISSUE_DO_NOT_COPY', target: '具体段落或事件', evidence: '原文证据', instruction: '不改锁定事实的修订指令' }],
    retainedStrengths: ['返修时必须保留的优点']
  }
  if (pendingInventions.length === 0) return base
  return {
    ...base,
    inventionRulings: pendingInventions.map(invention => ({
      quote: invention.quote,
      ruling: 'adopt',
      reason: '采纳或移除的具体理由'
    }))
  }
}

function decisionVerificationShape(chapterIndex: number): DecisionVerificationArtifact {
  return {
    chapterIndex,
    approved: false,
    summary: '裁决是否完整、可执行且服从锁定事实与 ChapterBrief',
    requiredRevisions: [{
      code: 'DECISION_OMISSION_EXAMPLE_DO_NOT_COPY',
      target: '原裁决中的具体结论或遗漏项',
      evidence: '原裁决原文与更高优先级约束的对照证据',
      instruction: '砚秋重议裁决时必须补足的内容'
    }]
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
