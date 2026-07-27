// 主理人 JSON action 协议：LLM 每轮输出 { reply, action?, options? }，
// 这里做宽容解析 + 白名单校验。解析失败永远降级为纯文本 reply，不炸对话。
import { validatePlanArgs } from './agentPlan'
import { parseLooseNumber } from './seedSynthesis'
import { DISPATCH_ROLE_NAMES } from './dispatchRoles'
import { extractJsonFromText } from './sceneAuditParser'
import { filterThinkingContent } from './productionParsers'
import { extractReplySoFar } from './streamingReply'

export type AgentActionName =
  | 'set_seed'
  | 'pause_pipeline'
  | 'resume_pipeline'
  | 'cancel_pipeline'
  | 'advance_pipeline'
  | 'choose_arena_direction'
  | 'inject_viewpoint'
  | 'remove_viewpoint'
  | 'update_canon'
  | 'author_setting'
  | 'approve_canon'
  | 'approve_volume'
  | 'update_volume_outline'
  | 'set_volume_review'
  | 'add_skill'
  | 'propose_skill_revision'
  | 'list_tasks'
  | 'switch_book'
  | 'reverse_import'
  | 'schedule_task'
  | 'list_schedules'
  | 'cancel_schedule'
  | 'remove_skill'
  | 'toggle_skill'
  | 'update_role_config'
  | 'delete_book'
  | 'export_book'
  | 'navigate_view'
  | 'read_chapter'
  | 'remember'
  | 'forget'
  | 'switch_profile'
  | 'archive_book'
  | 'set_approval_mode'
  | 'update_plan'
  | 'set_chapter_review'
  | 'set_chapter_outline_review'
  | 'draw_chapter'
  | 'rewrite_chapter'
  | 'undo_chapter'
  | 'package_book'
  | 'rename_book'
  | 'web_search'
  | 'web_fetch'
  | 'import_style'
  | 'import_skill'
  | 'kb_push'
  | 'kb_pull'
  | 'foreshadow_add'
  | 'foreshadow_payoff'
  | 'foreshadow_drop'
  | 'dispatch_subagent'

// 导出给 agentToolSchemas（原生 function calling 的 schema 表）做覆盖对齐校验。
export const ACTION_NAMES: readonly string[] = [
  'set_seed', 'pause_pipeline', 'resume_pipeline', 'cancel_pipeline', 'advance_pipeline',
  'choose_arena_direction',
  'inject_viewpoint', 'remove_viewpoint', 'update_canon', 'author_setting', 'approve_canon',
  'approve_volume', 'update_volume_outline', 'set_volume_review',
  'add_skill', 'propose_skill_revision', 'list_tasks', 'switch_book', 'reverse_import', 'schedule_task', 'list_schedules', 'cancel_schedule', 'remove_skill', 'toggle_skill', 'update_role_config', 'delete_book',
  'export_book', 'navigate_view', 'read_chapter', 'remember', 'forget', 'switch_profile',
  'archive_book', 'set_approval_mode', 'update_plan', 'set_chapter_review', 'set_chapter_outline_review', 'draw_chapter', 'rewrite_chapter', 'undo_chapter', 'package_book', 'rename_book', 'web_search', 'web_fetch', 'import_style', 'import_skill', 'kb_push', 'kb_pull', 'foreshadow_add', 'foreshadow_payoff', 'foreshadow_drop', 'dispatch_subagent'
]

/** 只在用户明确要求“生成包装资产”时兜底调用 package_book，查看/询问不会触发写入。 */
export function shouldAutoPackageBook(text: string): boolean {
  const value = text.trim()
  if (!value) return false
  if (/(不用|不要|别|无需|先不|暂不).{0,8}(简介|文案|书名|标题|标签|包装)/.test(value)) return false
  if (/(看看|查看|读一下|读读|展示|打开|现有|已有|现在的).{0,8}(简介|文案|书名|标题|标签)/.test(value)) return false
  if (/[？?]\s*$/.test(value) || /(是什么|有哪些|有没有|写了吗|做好了吗)/.test(value)) return false

  const explicitPackage = /(上架|投稿|成品)?包装(一下|一套|这本书?|成品)?/.test(value)
  const creationVerb = /(写|生成|做|拟|起|取|来|搞|整|弄|创作|准备|配).{0,8}(简介|文案|书名|标题|标签)/.test(value)
  return explicitPackage || creationVerb
}

/**
 * "第 N 章重写…"指令解析：命中最常见的返工句式才返回，否则 null（不误代劳）。
 * instruction 取"重写"后面的要求文字（可省）。
 */
export function parseRewriteCommand(text: string): { number: number; instruction?: string } | null {
  const t = (text || '').trim()
  if (!/重写/.test(t)) return null
  const m = t.match(/第\s*([0-9一二两三四五六七八九十百千万零]+)\s*章/)
  if (!m) return null
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : parseLooseNumber(m[1])
  if (!n || n < 1) return null
  // 指令文字："重写"后面的要求；先把"第 N 章"摘掉，避免把章号本身当指令（"重写第 3 章"→无指令）
  const stripped = t.replace(/第\s*[0-9一二两三四五六七八九十百千万零]+\s*章/, '')
  const instr = stripped.match(/重写[一遍下次]*[：:，,]?\s*(.+)$/)?.[1]?.trim()
  return { number: n, instruction: instr && instr.length >= 2 ? instr : undefined }
}

/**
 * "把 X 记进本书档案/记住 X"指令解析：必须带"档案"二字或"记住"起笔才返回。
 * 本书/这本书→book，东家→global，只说"记住"→global。
 */
export function parseRememberCommand(text: string): { text: string; scope: 'global' | 'book' } | null {
  const t = (text || '').trim()
  const m = t.match(/把[“"「]([^”"」]{2,120}?)[”"」]记(?:进|到|入)(本书|这本书|此书|东家)?档案/)
    || t.match(/把([^，。；]{2,120}?)记(?:进|到|入)(本书|这本书|此书|东家)?档案/)
  if (m) {
    const scope = /本书|这本书|此书/.test(m[2] || '') ? 'book' as const : 'global' as const
    return { text: m[1].trim(), scope }
  }
  const m2 = t.match(/记住[：:]?[“"「]?([^”"」，。]{2,120}?)[”"」]?(?:$|，|。|；)/)
  if (m2) return { text: m2[1].trim(), scope: 'global' }
  return null
}

/**
 * 指令里的事行动词 → 候选工具（带参数提示）。督促空口应承时把"该用哪个工具、怎么填参数"
 * 直接告诉她——真机实测她空口多半不是不想调，是不知道该调哪个（M3/DeepSeek 同病）。
 */
export function suggestToolsForCommand(text: string): string[] {
  const t = text || ''
  const out: string[] = []
  const add = (cond: boolean, hint: string) => { if (cond) out.push(hint) }
  add(/重写/.test(t), 'rewrite_chapter（args: { number: 章号, instruction?: "重写要求" }）')
  add(/抽[卡稿]/.test(t), 'draw_chapter（args: { number: 章号, count?: 1-3 }）')
  add(/读第|读一?下/.test(t), 'read_chapter（args: { number: 章号 }）')
  add(/搜|查/.test(t), 'web_search（args: { query: "搜索词" }），细读用 web_fetch（args: { url }）')
  add(/记进?本书|记.*档案|记住/.test(t), 'remember（args: { text: "要记的内容", scope: "book"=本书档案 / "global"=东家档案 }）')
  add(/删除|删掉/.test(t), 'delete_book（args: { id: 藏本书库里的书 id }）')
  add(/导出/.test(t), 'export_book（args: { id? }，不给 id 导出当前书）')
  add(/归档/.test(t), 'archive_book（无参数，归档当前书）')
  add(/暂停|停下|先停|掐停/.test(t), 'pause_pipeline（无参数，当前章写完后停下）')
  add(/继续写|续写|接着写/.test(t), 'resume_pipeline（无参数）')
  add(/停止|停掉/.test(t), 'cancel_pipeline（无参数，系统会让公子二次确认）')
  add(/驾驶|推进|advance/.test(t), 'advance_pipeline（无参数，驾驶管线推进一步）')
  add(/开[一的本新]*书|落[下棵]?种|发车/.test(t), 'set_seed（args: { seed: { seedSentence, genre, targetChapters, marketStyle? } }）')
  add(/包装|简介|书名|标签/.test(t), 'package_book（无参数，生成简介/书名/标签）')
  add(/导入/.test(t), 'import_skill / import_style（args: { path: 绝对路径 }）')
  add(/改书名|改名/.test(t), 'rename_book（args: { title, id? }）')
  add(/GitHub|仓库|同步|备份/.test(t), 'kb_push（无参数，把当前书同步到 GitHub 私有仓库）')
  add(/拉取|仓库里/.test(t), 'kb_pull（args: { bookDir? }，不给 bookDir 列出仓库里所有书）')
  return [...new Set(out)]
}

/** draw_chapter 一次最多抽几稿（history 校验 + useAutoNovel 并行上限对齐） */
export const DRAW_CHAPTER_MAX = 3

/** navigate_view 的 view 白名单（对齐 router/index.ts 的实际路由名） */
const NAVIGABLE_VIEWS: readonly string[] = ['reader', 'refinery', 'health', 'config', 'settings']

/** FactoryRoleKey 白名单（agentActions 不依赖 store，手动同步 stores/factoryConfig.ts） */
const FACTORY_ROLE_KEYS: readonly string[] = [
  'analyst', 'worldbuilder', 'planner', 'continuity', 'chronicler', 'editor',
  'auditor', 'comicAdapter', 'storyboarder', 'visualPromptDesigner', 'concierge'
]

/** ProviderType 白名单（同上，手动同步 stores/factoryConfig.ts） */
const PROVIDER_TYPES: readonly string[] = [
  'minimax', 'deepseek', 'siliconflow', 'openai', 'qwen', 'glm', 'openrouter', 'custom'
]

export interface AgentQuickOption {
  label: string
  send: string
}

export interface AgentAction {
  name: AgentActionName
  args: Record<string, unknown>
}

/** 完全访问只自动消化模型提出的普通创作选项；系统工具确认卡不走这里。 */
export function shouldAutoResolveAgentOptions(approvalMode: string, optionCount: number): boolean {
  return approvalMode === 'auto' && optionCount > 0
}

/**
 * 从搜索前的用户原话中提取可延续到外部资料阶段的动作。
 * 这里只允许 set_seed：它只生成待确认的开工卡，不会直接写书；其余本地/写入工具仍一律隔离。
 */
export function preauthorizedExternalActions(userText: string): AgentActionName[] {
  const text = userText || ''
  const seedIntent = /开[一的本新]*书|落[下棵]?种|发车/
  const deniedSeedIntent = /(?:不要|别|先不|暂不|不用|禁止)[^，。！？\n]{0,10}(?:开[一的本新]*书|落[下棵]?种|发车)/
  return seedIntent.test(text) && !deniedSeedIntent.test(text) ? ['set_seed'] : []
}

/** 外部网页只能触发搜索结果读取，或用户搜索前明确授权且不直接落盘的动作。 */
export function isExternalActionAllowed(
  action: AgentAction,
  allowedFetchUrls: readonly string[],
  preauthorizedActions: readonly AgentActionName[] = []
): boolean {
  if (action.name === 'set_seed' && preauthorizedActions.includes('set_seed')) return true
  if (action.name !== 'web_fetch') return false
  try {
    const requested = new URL(String(action.args.url)).href
    return allowedFetchUrls.some(url => new URL(url).href === requested)
  } catch {
    return false
  }
}

export interface ParsedAgentTurn {
  reply: string
  action: AgentAction | null
  options: AgentQuickOption[]
  problems: string[]
}

export function validateAction(name: string, args: Record<string, unknown>): string | null {
  if (!ACTION_NAMES.includes(name)) return `未知 action：${name}`
  switch (name) {
    case 'inject_viewpoint': {
      if (typeof args.text !== 'string' || !args.text.trim()) return 'inject_viewpoint 缺少 text'
      if (!['global', 'volume', 'chapter'].includes(String(args.scope))) return 'inject_viewpoint 的 scope 必须是 global/volume/chapter'
      return null
    }
    case 'remove_viewpoint':
      return typeof args.id === 'string' && args.id.trim() ? null : 'remove_viewpoint 缺少 id'
    case 'set_seed':
      return args.seed && typeof args.seed === 'object' ? null : 'set_seed 缺少 seed 对象'
    case 'update_canon':
      return typeof args.instruction === 'string' && args.instruction.trim() ? null : 'update_canon 缺少 instruction'
    case 'author_setting':
      return ((typeof args.setting === 'string' && args.setting.trim()) || args.fromUserMessage === true)
        ? null : 'author_setting 需要 setting（短设定）或 fromUserMessage:true（取用户贴的原文）'
    case 'update_volume_outline': {
      const n = args.volumeNumber
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'update_volume_outline 的 volumeNumber 必须是 ≥1 的整数'
      if (typeof args.instruction !== 'string' || !args.instruction.trim()) return 'update_volume_outline 缺少 instruction'
      return null
    }
    case 'set_approval_mode':
      return ['step', 'auto', 'discuss'].includes(String(args.mode)) ? null : 'set_approval_mode 的 mode 必须是 step/auto/discuss'
    case 'update_plan':
      return validatePlanArgs(args.goal, args.steps)
    case 'set_chapter_review':
      return typeof args.enabled === 'boolean' ? null : 'set_chapter_review 的 enabled 必须是布尔值'
    case 'set_chapter_outline_review':
      return typeof args.enabled === 'boolean' ? null : 'set_chapter_outline_review 的 enabled 必须是布尔值'
    case 'set_volume_review':
      return typeof args.enabled === 'boolean' ? null : 'set_volume_review 的 enabled 必须是布尔值'
    case 'add_skill': {
      if (typeof args.name !== 'string' || !args.name.trim()) return 'add_skill 缺少 name'
      if (typeof args.content !== 'string' || !args.content.trim()) return 'add_skill 缺少 content'
      return null
    }
    case 'propose_skill_revision': {
      if (typeof args.name !== 'string' || !args.name.trim()) return 'propose_skill_revision 缺少 name（规律标题）'
      if (typeof args.content !== 'string' || !args.content.trim()) return 'propose_skill_revision 缺少 content（泛用规律正文）'
      return null
    }
    case 'pause_pipeline':
    case 'resume_pipeline':
      // bookId 可选（并发下指名道姓停/续某本；缺省 = 聚焦书）
      return args.bookId === undefined || (typeof args.bookId === 'string' && args.bookId.trim())
        ? null : 'pause/resume_pipeline 的 bookId 必须是 books/ 下的书 id'
    case 'list_tasks':
      return null
    case 'switch_book':
      return typeof args.id === 'string' && args.id.trim() ? null : 'switch_book 缺少 id（books/ 下的书 id）'
    case 'reverse_import':
      return typeof args.title === 'string' && args.title.trim() ? null : 'reverse_import 缺少 title（要拆的书名）'
    case 'schedule_task': {
      if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(args.time || ''))) return 'schedule_task 的 time 必须是 HH:mm（如 23:30）'
      if (!['continue-writing', 'kb-push'].includes(String(args.action || ''))) return 'schedule_task 的 action 只能是 continue-writing 或 kb-push'
      return null
    }
    case 'list_schedules':
      return null
    case 'cancel_schedule':
      return typeof args.id === 'string' && args.id.trim() ? null : 'cancel_schedule 缺少 id'
    case 'remove_skill':
      return typeof args.id === 'string' && args.id.trim() ? null : 'remove_skill 缺少 id'
    case 'toggle_skill': {
      if (typeof args.id !== 'string' || !args.id.trim()) return 'toggle_skill 缺少 id'
      if (typeof args.enabled !== 'boolean') return 'toggle_skill 的 enabled 必须是布尔值'
      return null
    }
    case 'update_role_config': {
      if (typeof args.role !== 'string' || !FACTORY_ROLE_KEYS.includes(args.role)) return `update_role_config 的 role 必须是：${FACTORY_ROLE_KEYS.join('/')}`
      if (args.provider !== undefined && !PROVIDER_TYPES.includes(String(args.provider))) return `update_role_config 的 provider 必须是：${PROVIDER_TYPES.join('/')}`
      if (args.temperature !== undefined && typeof args.temperature !== 'number') return 'update_role_config 的 temperature 必须是数字'
      if (args.maxTokens !== undefined && typeof args.maxTokens !== 'number') return 'update_role_config 的 maxTokens 必须是数字'
      return null
    }
    case 'delete_book':
      return typeof args.id === 'string' && args.id.trim() ? null : 'delete_book 缺少 id'
    case 'export_book': {
      if (args.id !== undefined && typeof args.id !== 'string') return 'export_book 的 id 必须是字符串'
      const platforms = ['general', 'tomato', 'qidian', 'jjwxc', 'zongheng']
      if (args.platform !== undefined && (typeof args.platform !== 'string' || !platforms.includes(args.platform))) {
        return `export_book 的 platform 必须是 ${platforms.join('/')} 之一`
      }
      return null
    }
    case 'navigate_view':
      return typeof args.view === 'string' && NAVIGABLE_VIEWS.includes(args.view)
        ? null
        : `navigate_view 的 view 必须是：${NAVIGABLE_VIEWS.join('/')}`
    case 'read_chapter': {
      const n = args.number
      return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? null : 'read_chapter 的 number 必须是 ≥1 的整数'
    }
    case 'remember':
      if (typeof args.text !== 'string' || !args.text.trim()) return 'remember 缺少 text'
      if (args.scope !== undefined && !['global', 'book'].includes(String(args.scope))) return 'remember 的 scope 必须是 global（东家档案）或 book（本书档案）'
      return null
    case 'forget':
      return typeof args.id === 'string' && args.id.trim() ? null : 'forget 缺少 id'
    case 'switch_profile':
      return typeof args.profile === 'string' && args.profile.trim() ? null : 'switch_profile 缺少 profile'
    case 'draw_chapter': {
      const n = args.number
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'draw_chapter 的 number 必须是 ≥1 的整数'
      if (args.count !== undefined) {
        const c = args.count
        if (typeof c !== 'number' || !Number.isInteger(c) || c < 1 || c > DRAW_CHAPTER_MAX) {
          return `draw_chapter 的 count 必须是 1-${DRAW_CHAPTER_MAX} 的整数`
        }
      }
      return null
    }
    case 'rewrite_chapter': {
      const n = args.number
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'rewrite_chapter 的 number 必须是 ≥1 的整数'
      if (args.instruction !== undefined && typeof args.instruction !== 'string') return 'rewrite_chapter 的 instruction 必须是文字'
      return null
    }
    case 'undo_chapter': {
      const n = args.number
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'undo_chapter 的 number 必须是 ≥1 的整数'
      return null
    }
    case 'rename_book': {
      if (typeof args.title !== 'string' || !args.title.trim()) return 'rename_book 缺少 title'
      if (args.id !== undefined && typeof args.id !== 'string') return 'rename_book 的 id 必须是字符串'
      return null
    }
    case 'web_search':
      return typeof args.query === 'string' && args.query.trim() ? null : 'web_search 缺少 query'
    case 'web_fetch':
      return typeof args.url === 'string' && /^https?:\/\//.test(args.url) ? null : 'web_fetch 的 url 必须是 http(s) 链接'
    case 'import_style':
      return isAbsoluteFilePath(args.path) ? null : 'import_style 缺少有效的绝对路径 path'
    case 'import_skill': {
      if (!isAbsoluteFilePath(args.path)) return 'import_skill 缺少有效的绝对路径 path'
      if (args.name !== undefined && (typeof args.name !== 'string' || !args.name.trim())) return 'import_skill 的 name 若给必须是非空字符串'
      return null
    }
    case 'kb_push':
      return null
    case 'kb_pull':
      return args.bookDir !== undefined && typeof args.bookDir !== 'string' ? 'kb_pull 的 bookDir 必须是字符串' : null
    case 'foreshadow_add': {
      if (typeof args.text !== 'string' || !args.text.trim()) return 'foreshadow_add 缺少 text'
      if (args.plannedPayoff !== undefined && typeof args.plannedPayoff !== 'string') return 'foreshadow_add 的 plannedPayoff 必须是文字'
      return null
    }
    case 'foreshadow_payoff': {
      if (typeof args.id !== 'string' || !args.id.trim()) return 'foreshadow_payoff 缺少 id'
      const n = args.chapter
      return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? null : 'foreshadow_payoff 的 chapter 必须是 ≥1 的整数'
    }
    case 'foreshadow_drop':
      return typeof args.id === 'string' && args.id.trim() ? null : 'foreshadow_drop 缺少 id'
    case 'dispatch_subagent': {
      if (typeof args.role !== 'string' || !DISPATCH_ROLE_NAMES.includes(args.role)) return `dispatch_subagent 的 role 必须是：${DISPATCH_ROLE_NAMES.join('/')}`
      if (typeof args.task !== 'string' || !args.task.trim()) return 'dispatch_subagent 缺少 task（一句话任务书）'
      if (args.context !== undefined && typeof args.context !== 'string') return 'dispatch_subagent 的 context 若给必须是文字'
      return null
    }
    default:
      return null
  }
}

/** 粗校验绝对路径：Windows 盘符（C:\...）或 POSIX 根路径（/...）。真正的存在性/扩展名校验在 Rust read_user_file。 */
function isAbsoluteFilePath(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('/')
}

/**
 * 把 JSON 字符串值里的裸控制字符（换行/回车/制表符）转义成 \n \r \t。
 * 模型爱在长 reply 里塞真换行，导致 JSON.parse 直接失败、连带丢掉 action/options。
 * 只在字符串内（"…" 之间、尊重 \ 转义）动手，字符串外与已转义序列不受影响。
 */
export function escapeControlCharsInJsonStrings(raw: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (const ch of raw) {
    if (inString) {
      if (escaped) { out += ch; escaped = false; continue }
      if (ch === '\\') { out += ch; escaped = true; continue }
      if (ch === '"') { out += ch; inString = false; continue }
      if (ch === '\n') { out += '\\n'; continue }
      if (ch === '\r') { out += '\\r'; continue }
      if (ch === '\t') { out += '\\t'; continue }
      out += ch
      continue
    }
    if (ch === '"') { inString = true; out += ch; continue }
    out += ch
  }
  return out
}

/**
 * 从 reply 正文里合成可点选项——模型（M3/deepseek 实测皆然）爱把"废土漂流——说明"
 * 这类方向列进正文却不填 options。检测行首"短名字——"格式，≥2 条才合成（单条不算选择列表），
 * 名字作 label、send 回填"就选「X」"。名字过长或含句读的多半是正文，跳过。
 */
export function synthesizeChoiceOptions(reply: string): AgentQuickOption[] {
  const opts: AgentQuickOption[] = []
  const seen = new Set<string>()
  for (const rawLine of (reply || '').split('\n')) {
    const line = rawLine.trim().replace(/^[-*·•\d]+[.、)）]?\s*/, '')
    const idx = line.indexOf('——')
    if (idx <= 0) continue
    const name = line.slice(0, idx).trim().replace(/[*_`~]/g, '').trim()
    if (name.length < 2 || name.length > 12) continue
    if (/[，。！？；：、,.!?;:\s]/.test(name)) continue
    if (seen.has(name)) continue
    seen.add(name)
    opts.push({ label: name.slice(0, 8), send: `就选「${name}」这条` })
    if (opts.length >= 4) break
  }
  return opts.length >= 2 ? opts : []
}

/**
 * 轻量 thinking 过滤：仅剥离 <think>/reasoning 标签和 markdown 代码块。
 * 不做行级正则过滤（会误删 JSON reply 里的有效行）。
 * useAgentStream 已在流式阶段做过一次，此处是安全网。
 */
function stripThinkingTags(text: string): string {
  if (!text) return text
  return text
    .replace(/<think[\s\S]*?<\/think>/gi, '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/```(?:thinking|reasoning)[\s\S]*?```/gi, '')
    .trim()
}

export function parseAgentTurn(raw: string): ParsedAgentTurn {
  const input = (raw || '').trim()
  // ★ 关键修复：先提取 JSON，再对 reply 字段做轻量 thinking 过滤。
  // 旧逻辑在提取 JSON 前调用 productionParsers.ts 的 filterThinkingContent，
  // 该函数有行级正则（ /^(我来|好的|让我)/ + 长度>20 → 删除整行），
  // 会误删 JSON reply 里的裸换行行，导致 JSON 断裂、action 丢失（"空口应承"的主要根因）。
  // useAgentStream 已在流式阶段过滤过 thinking 标签，此处只需轻量安全网。

  // 先直解；失败则修复裸控制字符再解一次（救回 action/options，见 escapeControlCharsInJsonStrings）
  let data = extractJsonFromText(input) as Record<string, unknown> | null
  if (!data || typeof data !== 'object' || typeof data.reply !== 'string' || !data.reply.trim()) {
    const repaired = extractJsonFromText(escapeControlCharsInJsonStrings(input)) as Record<string, unknown> | null
    if (repaired && typeof repaired === 'object' && typeof repaired.reply === 'string' && repaired.reply.trim()) {
      data = repaired
    }
  }
  if (!data || typeof data !== 'object' || typeof data.reply !== 'string' || !data.reply.trim()) {
    // JSON 整体解析失败但明显是 JSON 形态（模型爱在字符串里塞裸换行）：
    // 用流式抽取器把 reply 抢救出来，别把原始 JSON 甩到气泡里吓公子
    if (input.startsWith('{') && input.includes('"reply"')) {
      const salvaged = extractReplySoFar(input)
      if (salvaged.trim()) {
        const cleaned = stripThinkingTags(salvaged.trim())
        return { reply: cleaned, action: null, options: synthesizeChoiceOptions(cleaned), problems: ['JSON 解析失败，已抢救 reply（action 丢失）'] }
      }
    }
    // 非 JSON 输出（纯文本/Markdown）：用 productionParsers 的 filterThinkingContent
    // （行级过滤对纯文本无害，因为不存在 JSON 结构会被破坏）
    const cleaned = filterThinkingContent(input).trim()
    const fallback: ParsedAgentTurn = { reply: cleaned, action: null, options: synthesizeChoiceOptions(cleaned), problems: [] }
    if (data && typeof data === 'object') fallback.problems.push('JSON 缺少 reply 字段，按纯文本处理')
    return fallback
  }
  // JSON 提取成功：仅对 reply 字段做轻量 thinking 标签剥离（不动 action/options，不做行级过滤）
  const turn: ParsedAgentTurn = { reply: stripThinkingTags((data.reply as string).trim()), action: null, options: [], problems: [] }
  const rawAction = data.action as { name?: unknown; args?: unknown } | null | undefined
  if (rawAction && typeof rawAction === 'object') {
    const name = String(rawAction.name || '')
    let args = (rawAction.args && typeof rawAction.args === 'object') ? rawAction.args as Record<string, unknown> : {}
    // set_seed 宽容归一：模型爱把 seed 字段扁平给出（少一层嵌套少一分错），这里收拢成嵌套结构
    if (name === 'set_seed' && !args.seed && typeof args.seedSentence === 'string') {
      const { seedSentence, genre, targetChapters, marketStyle, title, tone, themes, targetWordsPerChapter, targetVolumes, volumeChapterTargets } = args
      args = { seed: { seedSentence, genre, targetChapters, marketStyle, title, tone, themes, targetWordsPerChapter, targetVolumes, volumeChapterTargets } }
    }
    const problem = validateAction(name, args)
    if (problem) turn.problems.push(problem)
    else turn.action = { name: name as AgentActionName, args }
  }
  if (Array.isArray(data.options)) {
    turn.options = (data.options as Array<Record<string, unknown>>)
      .filter(o => o && typeof o.label === 'string' && typeof o.send === 'string' && (o.label as string).trim() && (o.send as string).trim())
      .slice(0, 4)
      .map(o => ({ label: (o.label as string).trim(), send: (o.send as string).trim() }))
  }
  // 模型没吐 options 但正文列了选择时，从正文兜底合成可点选项
  if (turn.options.length === 0) {
    turn.options = synthesizeChoiceOptions(turn.reply)
  }
  return turn
}
