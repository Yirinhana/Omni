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
    system: '你是听雪庐采风使。系统已按你的任务书代搜了网页（见材料），你的活是细读材料、综合成一份有观点的综述：要点分条、结论先行、每条注明来源网址；材料不够就如实说缺什么，不许编造。直接输出综述正文。'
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
