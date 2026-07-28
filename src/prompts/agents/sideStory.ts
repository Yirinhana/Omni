// 番外与世界线分支的 prompt。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态共用同一条链，prompt 只在"要它发散什么"与"约束块"两处分叉。
// 约束块本身在 utils/sideStory.ts 里（那里可测），这里只负责组装。

import {
  buildSideStoryConstraints, SIDE_STORY_MIN_CHAPTERS, SIDE_STORY_MAX_CHAPTERS,
  type SideStoryKind
} from '@/utils/sideStory'

const KIND_LABEL: Record<SideStoryKind, string> = {
  fill: '番外补白',
  ifline: 'if 线'
}

const KIND_BRIEF: Record<SideStoryKind, string> = {
  fill: [
    '番外补白写的是**正文没写的**：配角视角、前传、多年后、日常侧写。',
    '它与正文同属一条世界线，只补空白，不改已发生的事。',
    '好的补白让读者回头再看正文时，某个细节忽然有了分量。'
  ].join('\n'),
  ifline: [
    'if 线写的是**另一条世界线**：从分歧点起，主角做了不同的选择。',
    '它不推翻分歧点之前的任何事，只让之后长成另一个样子。',
    '好的 if 线让读者看完后更懂原结局为什么是那个结局——代价换了，重量不能轻。'
  ].join('\n')
}

export function buildSideStoryCandidateSystemPrompt(kind: SideStoryKind): string {
  return `你是网文主编，替一本已完本的书策划${KIND_LABEL[kind]}。

${KIND_BRIEF[kind]}

产出恰好 3 个**互斥**的候选：它们要指向不同的人物、不同的时间、不同的情绪，
不许是同一个点子的三种说法。每个候选给：
- name：番外名（6-12 字，像正式标题）
- premise：它写什么（一两句说清）
- hook：代价或看点（读者为什么要看这一篇）
- readerFeel：读者读完的感受（一个词到一句话）

再给 recommended：你最推荐的候选下标（0/1/2），以及 rationale：一句话说明为什么推荐它。

只输出 JSON，不要 markdown 包裹、不要解释：
{"candidates":[{"name":"","premise":"","hook":"","readerFeel":""}],"recommended":0,"rationale":""}`
}

export function buildSideStoryCandidateUserPrompt(opts: {
  bookTitle: string
  canonJson: string
  chapterDigest: string
  kind: SideStoryKind
  divergeSegmentId?: string
}): string {
  return `【已完本的书】《${opts.bookTitle}》

【故事 canon】
${opts.canonJson}

【全书章节梗概】
${opts.chapterDigest}

${buildSideStoryConstraints(opts.kind, { divergeSegmentId: opts.divergeSegmentId })}

请产出 3 个${KIND_LABEL[opts.kind]}候选。`
}

/**
 * 番外专用的跨文本一致性审计 system prompt。
 *
 * 不能直接借正文管线的 `buildConsistencyAuditSystemPrompt`（prompts/agents/consistencyAudit.ts）——
 * 那条 prompt 明写"只抓本章内部矛盾……不抓与未来章节才可能冲突的事（只审本章内部）"，
 * 而番外的要害恰恰是**跨全书对账**。直接复用会造成"数据通道有了，生效通道没有"的哑闸——
 * 与本项目吃过的章末钩闸 15/15 全触发、plotLine 闸恒为 0 是同一类缺陷（闸看着在，其实不响）。
 * 这里单开一条明说"这次审的是番外与已完本正文之间的矛盾"的 system prompt，
 * 不改 consistencyAudit.ts（正文写作期的章内自审仍要用它原来的口径）。
 */
export function buildSideStoryConsistencySystemPrompt(kind: SideStoryKind): string {
  const scopeRule = kind === 'fill'
    ? '补白与全书任何一处冲突都算数——它和正文同属一条世界线，全书事实一字都不能碰。'
    : 'if 线**只**审"分歧点之前"的部分：分歧点之前的人物生死/时间线/物件状态/已兑现的伏笔若被番外推翻，才算矛盾。' +
      '分歧点**之后**番外走向与正文不一致是它的本分（那正是 if 线存在的意义），绝不能把这个算成矛盾去报。'
  return `你是听雪庐校雠官，这次的活是**跨文本对账**：给你一批"已完本正文的相关章节原文"和一篇"番外正文"，
找番外有没有和已完本正文打架。

抓这几类：人物生死、时间线（日期/年龄/事件先后）、物件状态（存在性/位置/性质）、已兑现的伏笔（结果被无声推翻）。

${scopeRule}

每条矛盾必须给 quoteA 与 quoteB 两句证据，且**两句必须分居两侧**：
- quoteA 逐字取自【待审番外正文】
- quoteB 逐字取自【已完本正文原文】
两句都取自同一侧不算矛盾证据，会被判废。各 8-120 字——不许编造，不许转述大意后当作引用。
给你的正文原文是按相关性挑出来的若干章，不是全书：引不到原句就说明这条没有铁证，不报即可。
找不到铁证就不报，宁可漏报也不许疑罪从有。

不抓：措辞问题、文风问题、动机合理性问题（那是别人的活）。

输出：严格 JSON，禁止 markdown，直接以 { 开头。**先出 JSON，推演从简**。
{ "issues": [ {"severity": "high|medium|low", "problem": "一句话说清什么矛盾", "quoteA": "番外正文原句", "quoteB": "已完本正文原句"} ] }
severity 判定：high=读者当场出戏（物件存在性/时间线硬伤/伏笔结果被推翻）；medium=细读会发现；low=近似瑕疵。
没有矛盾就返回空 issues，不许为凑数找茬。`
}

export function buildSideStoryOutlineSystemPrompt(kind: SideStoryKind): string {
  return `你是网文细纲师，把一个${KIND_LABEL[kind]}方向展开成可直接开写的章纲。

章数必须在 ${SIDE_STORY_MIN_CHAPTERS}-${SIDE_STORY_MAX_CHAPTERS} 章之间——番外是一次更新的体量，
不是新开一本书。每章给：
- title：章标题
- summary：本章讲什么（两三句）
- beats：3-5 拍，每拍 { emotion（读者此刻该感到什么）, function（铺垫|冲突|反转|爽点|沉淀|钩子）, estWords（预估字数） }
  各拍 estWords 之和约等于本章目标字数

只输出 JSON，不要 markdown 包裹、不要解释：
{"chapters":[{"title":"","summary":"","beats":[{"emotion":"","function":"","estWords":0}]}]}`
}

export function buildSideStoryOutlineUserPrompt(opts: {
  direction: string
  canonJson: string
  chapterDigest: string
  targetWordsPerChapter: number
  kind: SideStoryKind
  divergeSegmentId?: string
}): string {
  return `【本篇方向】
${opts.direction}

【故事 canon】
${opts.canonJson}

【全书章节梗概】
${opts.chapterDigest}

${buildSideStoryConstraints(opts.kind, { divergeSegmentId: opts.divergeSegmentId })}

每章目标字数：${opts.targetWordsPerChapter} 字。请产出章纲。`
}
