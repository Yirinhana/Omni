// 砚秋（concierge）原生 function calling 的工具 schema（OpenAI tools 格式）。
// 与 agentActions.ts 的 validateAction 校验规则对齐：required 即 validateAction 的必填项。
// 另加第 N+1 个 present_options——原生通道没有 options 字段，选择卡改走工具。
// 正文 JSON 协议仍保留作 fallback（见 prompts/agents/concierge.ts）。
import { ACTION_NAMES } from './agentActions'
import { selectAvailableToolNames, type ToolAvailabilityState } from './toolAvailability'

export interface AgentToolSchema {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

const FACTORY_ROLE_KEYS = [
  'analyst', 'worldbuilder', 'planner', 'continuity', 'chronicler', 'editor',
  'auditor', 'comicAdapter', 'storyboarder', 'visualPromptDesigner', 'concierge'
] as const

const PROVIDER_TYPES = [
  'minimax', 'deepseek', 'siliconflow', 'openai', 'qwen', 'glm', 'openrouter', 'custom'
] as const

const NAVIGABLE_VIEWS = ['reader', 'refinery', 'health', 'config', 'settings'] as const

/** 无参数工具的通用空 schema。 */
const NO_ARGS = { type: 'object', properties: {} } as const

function tool(name: string, description: string, parameters: Record<string, unknown> = NO_ARGS): AgentToolSchema {
  return { type: 'function', function: { name, description, parameters } }
}

/** 可指名道姓作用于某本书的工具参数（并发下"暂停"必须说得清停谁；缺省 = 聚焦书） */
const BOOK_TARGET = {
  type: 'object',
  properties: {
    bookId: { type: 'string', description: 'books/ 下的书 id；不填则作用于当前聚焦的书' }
  }
} as const

/** OpenAI tools 数组：覆盖 agentActions.ts 全部工具 + present_options。 */
export const AGENT_TOOL_SCHEMAS: AgentToolSchema[] = [
  tool('set_seed', '用户把书聊清楚后落种子开新书；调用后系统弹确认卡，用户确认才真正开写。', {
    type: 'object',
    properties: {
      seed: {
        type: 'object',
        properties: {
          seedSentence: { type: 'string', description: '一句话故事，用户的硬性标签（如"无cp"）原样并入' },
          title: { type: 'string' },
          genre: { type: 'string', description: '题材' },
          tone: { type: 'string' },
          themes: { type: 'array', items: { type: 'string' } },
          targetChapters: { type: 'integer', minimum: 1, maximum: 1000 },
          targetWordsPerChapter: { type: 'integer' },
          targetVolumes: { type: 'integer', minimum: 1, maximum: 20, description: '仅当用户明确指定卷数时填写，属于硬约束' },
          volumeChapterTargets: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            items: { type: 'integer', minimum: 1 },
            description: '用户明确指定的逐卷章数，如 3 卷每卷 5 章填 [5,5,5]；总和必须等于 targetChapters'
          },
          marketStyle: { type: 'string', enum: ['tomato', 'general', 'free'], description: 'tomato 番茄爆款 / general 通用 / free 自由，默认 tomato' }
        },
        required: ['seedSentence', 'genre', 'targetChapters']
      }
    },
    required: ['seed']
  }),
  tool('pause_pipeline', '暂停写书管线（等当前章写完才生效）。多本书同时在写时可带 bookId 指名道姓。', BOOK_TARGET),
  tool('resume_pipeline', '继续已暂停的写书管线。多本书同时在写时可带 bookId 指名道姓。', BOOK_TARGET),
  tool('cancel_pipeline', '停止整本书；系统会让用户二次确认，不要自己追问。'),
  tool('advance_pipeline', '大方向阶段的方向盘：推进一步（设定圣经→故事圣经→大纲），审阅产物、用户点头后再推下一步。'),
  tool('choose_arena_direction', '创意竞技场选主方向：报三强决赛候选的 index（0/1/2，候选见相位提示）。选定后管线自动续跑定调。', {
    type: 'object',
    properties: {
      index: { type: 'number', description: '决赛候选下标 0/1/2' }
    },
    required: ['index']
  }),
  tool('inject_viewpoint', '注入剧情观点，不打断管线。', {
    type: 'object',
    properties: {
      text: { type: 'string', description: '具体要求，如"下一章让她遇到刺客"' },
      scope: { type: 'string', enum: ['chapter', 'volume', 'global'], description: 'chapter 只影响下一章 / volume 当前卷 / global 全书' }
    },
    required: ['text', 'scope']
  }),
  tool('remove_viewpoint', '按 id 移除一条已注入的观点（id 在状态摘要的观点列表里）。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('update_canon', '故事圣经停靠时按一句完整中文指令修改设定。', {
    type: 'object',
    properties: { instruction: { type: 'string' } },
    required: ['instruction']
  }),
  tool('author_setting', '把与用户谈定的设定定稿为全书圣经并派生角色档案；用户贴整份文档时只用 fromUserMessage:true。', {
    type: 'object',
    properties: {
      setting: { type: 'string', description: '口头敲定的短设定原文' },
      fromUserMessage: { type: 'boolean', description: 'true = 逐字取用用户贴的那条原文（整份文档必用）' }
    }
  }),
  tool('approve_canon', '故事圣经停靠时放行。'),
  tool('approve_volume', '卷间停靠时放行，继续写下一卷。'),
  tool('update_volume_outline', '改某一卷（还没开写的卷）的卷纲。', {
    type: 'object',
    properties: {
      volumeNumber: { type: 'integer', minimum: 1 },
      instruction: { type: 'string', description: '一句完整中文指令说清改什么' }
    },
    required: ['volumeNumber', 'instruction']
  }),
  tool('set_volume_review', '开/关卷间停靠（用户想挂机连跑就关）。', {
    type: 'object',
    properties: { enabled: { type: 'boolean' } },
    required: ['enabled']
  }),
  tool('list_tasks', '列出所有写作任务（各书的相位与进度）。', { type: 'object', properties: {} }),
  tool('switch_book', '切换到另一本写作任务（当前书需已暂停）。', {
    type: 'object',
    properties: { id: { type: 'string', description: 'books/ 下的书 id（list_tasks 可见）' } },
    required: ['id']
  }),
  tool('reverse_import', '逆向拆书：把一本已有小说（藏本里的书名）拆成结构化设定资产（角色卡/谜题/反派/世界规则），供续写或学习。', {
    type: 'object',
    properties: { title: { type: 'string', description: '要拆的书名（藏本中的书）' } },
    required: ['title']
  }),
  tool('schedule_task', '定时写作：设一个每天定时的写作任务（到点继续写当前书或同步 GitHub 私库）。', {
    type: 'object',
    properties: {
      time: { type: 'string', description: '每天触发时间 HH:mm，如 23:30' },
      action: { type: 'string', description: 'continue-writing（继续写当前书）或 kb-push（同步私库）' },
      note: { type: 'string', description: '备注（可选）' }
    },
    required: ['time', 'action']
  }),
  tool('list_schedules', '列出所有定时写作任务。', { type: 'object', properties: {} }),
  tool('cancel_schedule', '取消一个定时写作任务（按 id）。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('propose_skill_revision', '技能飞轮：把公子纠正过的问题提炼成泛用规律，提技能修订提案（需公子批准才入库）。', {
    type: 'object',
    properties: {
      name: { type: 'string', description: '规律标题' },
      content: { type: 'string', description: '泛用规律正文' }
    },
    required: ['name', 'content']
  }),
  tool('add_skill', '把一条长期规矩/写作技巧存进庐中技能，此后每轮都带上。', {
    type: 'object',
    properties: {
      name: { type: 'string' },
      content: { type: 'string' }
    },
    required: ['name', 'content']
  }),
  tool('remove_skill', '按 id 删除一条技能。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('toggle_skill', '临时开关某条技能而不删除。', {
    type: 'object',
    properties: {
      id: { type: 'string' },
      enabled: { type: 'boolean' }
    },
    required: ['id', 'enabled']
  }),
  tool('update_role_config', '换某个角色用的模型或调参。', {
    type: 'object',
    properties: {
      role: { type: 'string', enum: [...FACTORY_ROLE_KEYS] },
      provider: { type: 'string', enum: [...PROVIDER_TYPES] },
      model: { type: 'string' },
      temperature: { type: 'number' },
      maxTokens: { type: 'number' }
    },
    required: ['role']
  }),
  tool('delete_book', '按 id 删除藏本书库里的书或当前书；系统会让用户二次确认。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('export_book', '导出书为 txt；不给 id 导出当前书，给 id 导出藏本；platform 选平台格式（各站章标题解析约定不同）。', {
    type: 'object',
    properties: {
      id: { type: 'string' },
      platform: { type: 'string', enum: ['general', 'tomato', 'qidian', 'jjwxc', 'zongheng'] }
    }
  }),
  tool('navigate_view', '带用户去某个页面。', {
    type: 'object',
    properties: { view: { type: 'string', enum: [...NAVIGABLE_VIEWS] } },
    required: ['view']
  }),
  tool('read_chapter', '读某章正文前段，用来回答"这章写了什么"类问题；读完要基于内容作答。', {
    type: 'object',
    properties: { number: { type: 'integer', minimum: 1, description: '1 起始的章号' } },
    required: ['number']
  }),
  tool('remember', '记一条东家档案（长期偏好）或本书档案（本书专属拍板）；值得记就主动调。', {
    type: 'object',
    properties: {
      text: { type: 'string' },
      scope: { type: 'string', enum: ['global', 'book'], description: 'global 东家档案（默认）/ book 本书档案' }
    },
    required: ['text']
  }),
  tool('forget', '按 id 忘掉一条记忆（两层档案都会找）。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('switch_profile', '切换记忆档案（换了个人在用），不存在会自动新建。', {
    type: 'object',
    properties: { profile: { type: 'string' } },
    required: ['profile']
  }),
  tool('archive_book', '把当前书归档进藏本并清空工作台（不删，随时可读可导出）。'),
  tool('set_approval_mode', '切换审批模式：step 逐步审批（默认）/ auto 全自动。', {
    type: 'object',
    properties: { mode: { type: 'string', enum: ['step', 'auto'] } },
    required: ['mode']
  }),
  tool('update_plan', '三步以上的复杂任务立工作单；传空 steps 收单。', {
    type: 'object',
    properties: {
      goal: { type: 'string', description: '一句话目标（立单必填）' },
      steps: { type: 'array', items: { type: 'string' }, description: '各步简述；空数组 = 收单' }
    },
    required: ['steps']
  }),
  tool('set_chapter_outline_review', '开/关章纲停靠：开了以后每卷章纲展开完就停车，正文一个字都不写（用户说"先只出章纲""大纲我要先看"时用）。', {
    type: 'object',
    properties: { enabled: { type: 'boolean' } },
    required: ['enabled']
  }),
  tool('set_chapter_review', '开/关逐章停靠（默认关，用户明说"每章都给我看看"才开）。', {
    type: 'object',
    properties: { enabled: { type: 'boolean' } },
    required: ['enabled']
  }),
  tool('draw_chapter', '同一章让多位史官各写一稿供用户挑（长操作 1-2 分钟）。', {
    type: 'object',
    properties: {
      number: { type: 'integer', minimum: 1 },
      count: { type: 'integer', minimum: 1, maximum: 3, description: '默认 3，上限 3' }
    },
    required: ['number']
  }),
  tool('rewrite_chapter', '定向重写某一章（自动注入全书设定），直接覆盖原稿（长操作约 1 分钟）。', {
    type: 'object',
    properties: {
      number: { type: 'integer', minimum: 1 },
      instruction: { type: 'string', description: '可选的重写要求' }
    },
    required: ['number']
  }),
  tool('undo_chapter', '把某章恢复成重写/手改前的上一版（再撤一次相当于 redo）。', {
    type: 'object',
    properties: { number: { type: 'integer', minimum: 1 } },
    required: ['number']
  }),
  tool('package_book', '给当前书做上架包装：简介 + 5 个书名候选 + 标签（长操作约 1 分钟）。'),
  tool('rename_book', '给书改名；不给 id 或 id 是当前书改当前书，否则改藏本。', {
    type: 'object',
    properties: {
      title: { type: 'string' },
      id: { type: 'string' }
    },
    required: ['title']
  }),
  tool('web_search', '联网搜资料/找参考；结果附网址，引用保留出处。', {
    type: 'object',
    properties: { query: { type: 'string' } },
    required: ['query']
  }),
  tool('web_fetch', '读网页正文；搜索后必须挑最相关的一两篇 fetch 读全文再作答。', {
    type: 'object',
    properties: { url: { type: 'string', description: 'http(s) 链接' } },
    required: ['url']
  }),
  tool('import_style', '从绝对路径的 txt/md 样本归纳文风分析文档，此后每章带上。', {
    type: 'object',
    properties: { path: { type: 'string', description: '绝对路径' } },
    required: ['path']
  }),
  tool('import_skill', '把绝对路径的 txt/md 文件整篇存为一条技能，不给 name 用文件名。', {
    type: 'object',
    properties: {
      path: { type: 'string', description: '绝对路径' },
      name: { type: 'string' }
    },
    required: ['path']
  }),
  tool('kb_push', '把当前书同步到 GitHub 私有仓库（备份 + 版本史）；step 模式先请示。'),
  tool('kb_pull', '从 GitHub 仓库拉取：不给 bookDir 列出所有书，给 bookDir 附该书书籍卡。', {
    type: 'object',
    properties: { bookDir: { type: 'string' } }
  }),
  tool('foreshadow_add', '登记一条伏笔进台账（埋设章自动落当前章数）。', {
    type: 'object',
    properties: {
      text: { type: 'string' },
      plannedPayoff: { type: 'string', description: '计划兑现区间，如"第 4-6 章"，可空' }
    },
    required: ['text']
  }),
  tool('foreshadow_payoff', '伏笔兑现了勾掉（chapter=兑现章号）。', {
    type: 'object',
    properties: {
      id: { type: 'string' },
      chapter: { type: 'integer', minimum: 1 }
    },
    required: ['id', 'chapter']
  }),
  tool('foreshadow_drop', '伏笔确认不要了标废弃（留痕不删）。', {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id']
  }),
  tool('dispatch_subagent', '把一件有边界的活派给子代理：polisher=史官写正文 / scout=采风使联网调研 / editor=审读官挑刺 / structor=译官结构化设定。', {
    type: 'object',
    properties: {
      role: { type: 'string', enum: ['polisher', 'scout', 'editor', 'structor'] },
      task: { type: 'string', description: '一句话任务书' },
      context: { type: 'string', description: '补充材料（可选）：章号内容/设定片段/背景' }
    },
    required: ['role', 'task']
  }),
  // 原生通道没有 options 字段：选择卡改走这个纯呈现工具（不进 executeAction）。
  tool('present_options', '给公子摆选择卡：reply 里展开讲每条方向，同时把每条的短名字放进 options 让他一点即选。', {
    type: 'object',
    properties: {
      options: {
        type: 'array',
        maxItems: 4,
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: '按钮文字，8 字内' },
            send: { type: 'string', description: '点击后替公子发送的话' }
          },
          required: ['label', 'send']
        }
      }
    },
    required: ['options']
  })
]

/**
 * 给 LLM 请求的 tools 参数（OpenAI 兼容格式）。
 * 传 state 时按状态门控裁剪（见 toolAvailability.ts）——52 个 schema 全量传是
 * 每轮 17.1k token 固定开销的大头；不传则给全量（降级/诊断用）。
 */
export function buildToolsParam(state?: ToolAvailabilityState): unknown[] {
  if (!state) return AGENT_TOOL_SCHEMAS as unknown[]
  const allowed = new Set(selectAvailableToolNames(state))
  return AGENT_TOOL_SCHEMAS.filter(schema => allowed.has(schema.function.name)) as unknown[]
}

// 防漂移：agentActions 加了新工具而这里没跟上时，尽早暴露（spec 里有同款断言）。
if (AGENT_TOOL_SCHEMAS.length !== ACTION_NAMES.length + 1) {
  console.warn(`[agentToolSchemas] 工具数对不上：schemas=${AGENT_TOOL_SCHEMAS.length}，actions=${ACTION_NAMES.length}+present_options`)
}
