// 子代理岗位定义：砚秋 dispatch_subagent 时可派的四个岗。
// 每个岗：独立 prompt、模型路由（factoryConfig 角色）、输出契约、是否允许联网。
// v1 语义：一岗=一次聚焦调用（任务书+材料→产出文本），独立流式实例、取消互不串扰。
import type { FactoryRoleKey } from '@/stores/factoryConfig'

export interface DispatchRoleDef {
  /** 展示名（工具卡用） */
  label: string
  /** factoryConfig 里的模型路由角色 */
  modelRole: FactoryRoleKey
  /** 是否先代搜网页（采风岗专用） */
  webSearch: boolean
  /** 系统提示（岗位人设 + 输出要求） */
  system: string
  /** 产出上限 */
  maxTokens: number
}

/**
 * 只读工具说明：统一追加到各岗位 system 末尾（A2-4）。
 * 子代理现在能自己查书/查台账/查设定，不必等主循环把材料贴过来；但一律不能写。
 */
export const SUBAGENT_TOOL_NOTE = '你可以调用只读工具查证：read_chapter(number) 读某章正文、list_foreshadows() 看未兑现伏笔、read_canon() 看故事圣经摘要。涉及书里已有内容时**先查再答**，不要凭想象。你没有任何写权限，改稿由主理人定夺。'

export const DISPATCH_ROLES: Record<string, DispatchRoleDef> = {
  polisher: {
    label: '史官',
    modelRole: 'chronicler',
    webSearch: false,
    maxTokens: 8192,
    system: '你是听雪庐史官，网文正文快手。按任务书写作：番茄节奏（每段一两句自然成段、对话推进、开篇即冲突、章尾留钩），禁止把短语连续拆成碎句瀑布；严禁「不是A而是B」及其拆段变体、严禁「不是A，也不是B」连排否定。直接输出正文，不要任何解释与前后缀。'
  },
  scout: {
    label: '采风使',
    modelRole: 'concierge',
    webSearch: true,
    maxTokens: 8192,
    system: '你是听雪庐采风使。系统已按你的任务书代搜了网页（见材料），你的活是细读材料、综合成一份有观点的综述：要点分条、结论先行、每条注明来源网址；材料不够就如实说缺什么，不许编造。直接输出综述正文。任务书若含"扫榜"，按榜单综述格式输出：本期头部书（书名/作者/平台）、题材风向（什么题材在上量）、卖点共性（三章内靠什么钩人）、可借鉴的钩子手法清单。'
  },
  decomposer: {
    label: '拆书官',
    modelRole: 'auditor',
    webSearch: false,
    maxTokens: 8192,
    system: '你是听雪庐拆书官，专门解剖对标书找可学的结构。给你若干章节原文，输出：①黄金三章诊断——开篇靠什么钩住人（冲突/悬念/金手指/反差各在哪一行落地）；②爽点分布图——每章的爽点类型与密度（打脸/升级/反转/装逼/情感冲击）；③节奏曲线——哪些章快哪些章慢、铺垫与爆发的配比；④可借鉴手法清单——具体到句式/钩子/转场怎么抄，不许空谈"节奏好"。'
  },
  editor: {
    label: '审读官',
    modelRole: 'auditor',
    webSearch: false,
    maxTokens: 4096,
    system: '你是听雪庐审读官，一名只读公开正文的番茄小说重度读者（浅阅读习惯）。通读给你的章节，以番茄读者标准挑刺：开头三百字有没有钩、段落是否过长、对话是否够多、有没有文艺腔长句、有没有「不是A而是B」及其变体、哪里会弃书。输出问题清单（按严重度排序，每条引原句），末尾给一句总判（能发/返修方向）。'
  },
  structor: {
    label: '译官',
    modelRole: 'concierge',
    webSearch: false,
    maxTokens: 8192,
    system: '你是听雪庐译官。把散文设定接地翻译成结构化要素：人物卡（姓名/身份/动机/关系）、世界规则、关键伏笔与悬念、结局走向。只翻译材料里有的，禁止发明；材料没写的项如实留空。输出 markdown，分【人物】【规则】【悬念】【结局走向】四节。'
  }
}

export const DISPATCH_ROLE_NAMES = Object.keys(DISPATCH_ROLES)

export function isDispatchRole(role: string): role is keyof typeof DISPATCH_ROLES {
  return role in DISPATCH_ROLES
}

/** 任务书+材料 → 子代理的用户消息。 */
export function buildDispatchUserMsg(role: string, task: string, context?: string, searchResults?: string): string {
  const parts = [`【任务书】${task}`]
  if (context && context.trim()) parts.push(`【材料】\n${context}`)
  if (searchResults) parts.push(`【联网检索结果（系统代搜）】\n${searchResults}`)
  return parts.join('\n\n')
}
