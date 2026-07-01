import type { FactoryRoleKey } from '@/stores/factoryConfig'

export interface StudioStage {
  key: string
  title: string
  goal: string
  roles: FactoryRoleKey[]
  outputs: string[]
  userGate: string
}

export interface StudioArtifact {
  key: string
  label: string
  filename: string
  source: 'shared' | 'script' | 'production' | 'refinery'
  description: string
}

// ===== 设定圣经（Studio Bible） =====
//
// 六类结构化设定：世界规则 / 人物 / 派系 / 关键物品 / 连续性约束 / 时间线关键事件。
// 持久化到 shared_workspace/studio_bible.json，供所有工厂在需要时读取注入 prompt。
//
// 与已有的 `settingFiles`（剧本工厂内 free-form 文本片段）的关系：
// - settingFiles 继续保留，供 seed/剧本迭代快速塞入零散资料
// - studio_bible 是长期稳定的核心设定，跨工厂共享，用户会在 /studio 页反复修改

export type StudioBibleSection = 'worldRules' | 'characters' | 'factions' | 'objects' | 'continuity' | 'timeline'

export interface StudioBibleEntry {
  id: string
  name: string           // 条目名（人物名 / 规则一句话摘要）
  tags?: string[]        // 自由标签，便于筛选
  content: string        // 详细描述（markdown/纯文本）
  updatedAt?: string
}

export interface StudioBible {
  version: 1
  worldRules: StudioBibleEntry[]
  characters: StudioBibleEntry[]
  factions: StudioBibleEntry[]
  objects: StudioBibleEntry[]
  continuity: StudioBibleEntry[]
  timeline: StudioBibleEntry[]
  updatedAt?: string
}

export const STUDIO_BIBLE_SECTIONS: Array<{ key: StudioBibleSection; label: string; hint: string }> = [
  { key: 'worldRules', label: '世界规则', hint: '力量体系、宇宙观、社会秩序等不可违背的规则。' },
  { key: 'characters', label: '人物卡', hint: '主角、配角、反派、龙套的姓名、性格、动机、说话方式。' },
  { key: 'factions', label: '派系势力', hint: '门派、组织、家族的立场、目标、彼此关系。' },
  { key: 'objects', label: '关键物品', hint: '宝物、道具、遗物的来历、能力和拥有者。' },
  { key: 'continuity', label: '连续性约束', hint: '禁止在后续章节推翻的既定事实，例：某人已死、某地已毁。' },
  { key: 'timeline', label: '时间线事件', hint: '关键节点的时间、地点、主要人物、影响。' }
]

export function createDefaultStudioBible(): StudioBible {
  return {
    version: 1,
    worldRules: [],
    characters: [],
    factions: [],
    objects: [],
    continuity: [],
    timeline: []
  }
}

export function normalizeStudioBible(raw?: Partial<StudioBible> | null): StudioBible {
  const base = createDefaultStudioBible()
  if (!raw) return base
  return {
    version: 1,
    worldRules: Array.isArray(raw.worldRules) ? raw.worldRules : base.worldRules,
    characters: Array.isArray(raw.characters) ? raw.characters : base.characters,
    factions: Array.isArray(raw.factions) ? raw.factions : base.factions,
    objects: Array.isArray(raw.objects) ? raw.objects : base.objects,
    continuity: Array.isArray(raw.continuity) ? raw.continuity : base.continuity,
    timeline: Array.isArray(raw.timeline) ? raw.timeline : base.timeline,
    updatedAt: raw.updatedAt
  }
}

/**
 * 汇总 bible 为一段可注入 prompt 的文本。空条目会被跳过。
 * 供剧本/演绎/精修工厂在需要时调用。
 */
export function formatStudioBibleForPrompt(bible?: Partial<StudioBible> | null): string {
  const normalized = normalizeStudioBible(bible)
  const chunks: string[] = []
  for (const section of STUDIO_BIBLE_SECTIONS) {
    const entries = normalized[section.key] ?? []
    // 只保留有实际内容的条目；如果全空则跳过整段标题
    const nonEmpty = entries.filter(e => e.content?.trim())
    if (nonEmpty.length === 0) continue
    chunks.push(`【${section.label}】`)
    for (const entry of nonEmpty) {
      chunks.push(`· ${entry.name || '未命名'}：${entry.content.trim()}`)
    }
    chunks.push('')
  }
  return chunks.length > 0 ? chunks.join('\n').trim() : ''
}

/**
 * bible 条目数量的快捷汇总，供 UI 显示 badge。
 */
export function countStudioBibleEntries(bible?: Partial<StudioBible> | null): number {
  const normalized = normalizeStudioBible(bible)
  return STUDIO_BIBLE_SECTIONS.reduce((sum, s) => sum + normalized[s.key].length, 0)
}

export interface StudioProjectProfile {
  title: string
  platform: string
  genre: string
  readerPromise: string
  targetChapters: number
  targetWordsPerChapter: number
  pilotChapters: number
  updateCadence: string
  taboo: string
  styleGuide: string
  comicStyle: string
}

export function createDefaultStudioProjectProfile(): StudioProjectProfile {
  return {
    title: '',
    platform: '番茄小说',
    genre: '玄幻 / 西幻 / 系统流',
    readerPromise: '每章有推进、爽点清晰、角色行动带动设定展开。',
    targetChapters: 120,
    targetWordsPerChapter: 2500,
    pilotChapters: 10,
    updateCadence: '日更 1-2 章',
    taboo: '避免空洞互夸、重复解释、强行降智、长段设定灌输。',
    styleGuide: '短句、快节奏、对话简洁，设定通过行动展示。',
    comicStyle: '国风玄幻漫剧，电影感灯光，角色辨识度强，画面适合竖屏短剧'
  }
}

export function normalizeStudioProjectProfile(profile?: Partial<StudioProjectProfile> | null): StudioProjectProfile {
  return { ...createDefaultStudioProjectProfile(), ...(profile || {}) }
}

export function formatStudioProjectProfile(profile?: Partial<StudioProjectProfile> | null): string {
  const normalized = normalizeStudioProjectProfile(profile)
  return `【创作中台项目画像】
- 作品名：${normalized.title || '未命名'}
- 目标平台：${normalized.platform}
- 题材类型：${normalized.genre}
- 读者承诺：${normalized.readerPromise}
- 目标总章数：${normalized.targetChapters} 章
- 单章字数：约 ${normalized.targetWordsPerChapter} 字
- 试写批次：前 ${normalized.pilotChapters} 章
- 更新节奏：${normalized.updateCadence}
- 写作风格：${normalized.styleGuide}
- 禁忌与雷区：${normalized.taboo}
- 漫剧画风：${normalized.comicStyle}`
}

export const STUDIO_STAGES: StudioStage[] = [
  {
    key: 'seed',
    title: '灵感定型',
    goal: '把一句灵感变成题材承诺、主角欲望、核心爽点和读者期待。',
    roles: ['analyst', 'worldbuilder'],
    outputs: ['作品定位', '核心卖点', '题材风险', '设定圣经草案'],
    userGate: '用户确认作品方向、目标读者、禁忌和篇幅试跑范围。'
  },
  {
    key: 'bible',
    title: '设定圣经',
    goal: '沉淀世界观、人物关系、力量体系、伏笔和不可违背的连续性规则。',
    roles: ['worldbuilder', 'continuity'],
    outputs: ['世界规则', '人物卡', '伏笔表', '连续性约束'],
    userGate: '用户能随时编辑设定，而不是只能重跑整条链路。'
  },
  {
    key: 'outline',
    title: '长线规划',
    goal: '按卷、章、冲突升级和付费阅读节奏设计可持续更新的大纲。',
    roles: ['planner', 'continuity'],
    outputs: ['卷纲', '章纲骨架', '章节目标', '节奏表'],
    userGate: '先试写短批次章节，再决定是否扩成超长篇。'
  },
  {
    key: 'draft',
    title: '章节生产',
    goal: '逐章生成正文，同时维护角色状态、情节线、伏笔回收和上章衔接。',
    roles: ['chronicler', 'editor', 'auditor', 'continuity'],
    outputs: ['章节正文', '审核记录', '状态更新', '待人工处理队列'],
    userGate: '章节通过必须有正文、审核证据和可回退版本。'
  },
  {
    key: 'refine',
    title: '精修发布',
    goal: '按平台风格清洗段落、节奏和 AI 味，并导出可投稿/可阅读文件。',
    roles: ['editor', 'auditor'],
    outputs: ['精修稿', 'Word/TXT 导出', '质量报告'],
    userGate: '用户能比较版本差异，决定接受、退回或手动编辑。'
  },
  {
    key: 'comic',
    title: 'AI 漫剧转制',
    goal: '把章节转成镜头化短剧/漫剧脚本，并生成可喂给绘图或视频模型的提示词。',
    roles: ['comicAdapter', 'storyboarder', 'visualPromptDesigner', 'continuity'],
    outputs: ['漫剧分场', '镜头表', '角色外观提示词', '画面/运镜提示词'],
    userGate: '人物外观、场景设定和镜头风格需用户确认后批量生成。'
  }
]

export const STUDIO_ARTIFACTS: StudioArtifact[] = [
  {
    key: 'studioProfile',
    label: '项目画像',
    filename: 'studio_project_profile.json',
    source: 'shared',
    description: '平台、题材、篇幅、试写批次、禁忌和漫剧画风等生产参数。'
  },
  {
    key: 'script',
    label: '剧本工厂状态',
    filename: 'script_factory_state.json',
    source: 'script',
    description: '灵感、设定文件、对抗轮次、生成大纲和 API 统计。'
  },
  {
    key: 'outline',
    label: '演绎大纲',
    filename: 'outline_for_production.json',
    source: 'shared',
    description: '从剧本工厂交给演绎/出版环节的结构化大纲。'
  },
  {
    key: 'production',
    label: '演绎工厂状态',
    filename: 'production_factory_state.json',
    source: 'production',
    description: '演绎场景、角色调度和断点续跑状态。'
  },
  {
    key: 'publishing',
    label: '出版工厂状态',
    filename: 'publishing_state.json',
    source: 'shared',
    description: '章节正文、细纲、摘要、审核日志和覆盖率。'
  },
  {
    key: 'chapters',
    label: '生产章节缓存',
    filename: 'production_chapters.json',
    source: 'shared',
    description: '演绎工厂或出版工厂写出的章节列表缓存。'
  },
  {
    key: 'refinery',
    label: '精修工厂状态',
    filename: 'refinery_state.json',
    source: 'refinery',
    description: '导入章节、精修结果和精修日志。'
  },
  {
    key: 'comicPrompts',
    label: '漫剧提示词',
    filename: 'comic_prompt_state.json',
    source: 'shared',
    description: '预留给分场、分镜、角色外观和画面提示词的状态文件。'
  }
]
