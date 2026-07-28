import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { loadFactoryConfig, saveFactoryConfig } from '@/api/ipc'

export type ProviderType =
  | 'minimax'
  | 'deepseek'
  | 'siliconflow'
  | 'openai'
  | 'qwen'
  | 'glm'
  | 'openrouter'
  | 'custom'

export interface RoleConfig {
  provider: ProviderType
  model: string
  temperature: number
  maxTokens: number
  thinking: boolean
  apiKey?: string
  baseUrl?: string
}

export interface FactoryConfig {
  roles: Record<FactoryRoleKey, RoleConfig>
  approvalThreshold: number
  styleTemplate: string
  styleEnabled: boolean
  tavilyApiKey?: string
  /** 规则级权限表（后写优先，'*' 通配；有自带确认流的工具不接管） */
  permissionRules?: Array<{ tool: string; decision: 'allow' | 'ask' | 'deny' }>
  /** GitHub 私有仓库名：kb_push/kb_pull 的同步目标。
   *  审计 P2：后端一直有这个字段，前端 interface 漏了——加载时读不到、保存时也带不回去。 */
  githubRepo?: string
}

export type FactoryRoleKey =
  | 'analyst'
  | 'worldbuilder'
  | 'planner'
  | 'continuity'
  | 'chronicler'
  | 'editor'
  | 'auditor'
  | 'comicAdapter'
  | 'storyboarder'
  | 'visualPromptDesigner'
  | 'concierge'

/** 默认文风模板 */
const DEFAULT_STYLE_TEMPLATE = `# 主人写作风格分析

> 来源：《冥渊幽舫》第一卷（第56-176章，约42万字）
> 作者：花影翊柠
> 分析时间：2026-06-06

---

## 基本特征

| 项目 | 分析 |
|------|------|
| **视角** | 第三人称全知视角 |
| **题材偏好** | 西幻+游戏系统+穿越+种田+冒险 |
| **每章字数** | 日常章2000-2500字，大战章4000-6000字 |
| **节奏** | 快节奏，每章有事件推进 |

---

## 句式特点

**短句为主，干净利落：**
> "加水、烧火就能动？" "物理很神奇吧？"

**场景切换干脆，不用过渡废话：**
> 两天后，圆湖岛，外城区，钟乳大楼内。

**对话简洁，不拖泥带水：**
> "是，船长阁下！" "去忙吧。"

---

## 叙事风格

### 1. 多线并行
- 主线与副线交替推进
- 不同角色视角切换自然
- 通过分线展示更广阔的世界观

### 2. 战斗描写
- 动作感强，节奏快
- 喜欢用比喻和游戏梗
- 大战章会大幅加长字数
- 文字说来很长但动作发生于电光火石间

### 3. 世界观展示
- 通过角色行动自然展示，不硬塞设定
- 喜欢用编年史/吟游诗人等方式补充背景
- 设定融入对话和行动中

---

## 语言习惯

| 特点 | 示例 |
|------|------|
| **口语化内心独白** | "妈的，用这么多德鲁伊魔法就不怕脱发成灯泡吗？！" |
| **游戏梗** | "就和某游的米莱狄一样" |
| **吐槽式描写** | "这样子在别人看来显得格外抽象和傻逼" |
| **自嘲式旁白** | "文字说来很长，但其实所有的动作都发生于电光火石间" |
| **感叹号密集** | 战斗场景大量使用感叹号表达紧张感 |
| **现代词汇混入西幻** | "乒乓球"、"聊天记录"、"浏览记录" |

---

## 人物塑造方式

**通过行动和对话塑造，少用心理描写：**
- 主角：闲不下来、心思缜密、有自私但有底线
- 配角：各有特色，通过差异化对话体现性格
- 反派：有动机，不脸谱化

---

## 章节结构习惯

\`\`\`
开头：场景切入/时间地点交代（简洁）
中间：事件推进/多线交织/对话驱动
结尾：悬念/转折/新事件引入
\`\`\`

---

## 节奏控制

| 章节类型 | 字数 | 频率 |
|----------|------|------|
| 日常/种田/对话 | 2000-2500字 | 大部分章节 |
| 战斗/高潮 | 4000-6000字 | 关键节点 |
| 过渡/转折 | 2000字左右 | 偶尔 |

---

## 风格关键词

\`\`\`
短句为主 | 快节奏 | 多线并行 | 口语化吐槽 | 游戏梗 | 
战斗场面宏大 | 通过行动塑造角色 | 不硬塞设定 | 
感叹号密集 | 自嘲式旁白 | 现代词汇混入西幻
\`\`\`

---

## 写作时的注意事项

1. **保持短句风格**，不要写长难句
2. **对话要简洁**，不要啰嗦
3. **场景切换要干脆**，不要用大段过渡
4. **可以适当加入吐槽和游戏梗**，增加趣味性
5. **战斗描写要有画面感**，但不要过度描写
6. **设定通过行动展示**，不要硬塞
7. **每章要有事件推进**，不要流水账
8. **大战章可以加长字数**，但日常章保持2000-2500字`

/**
 * 预设厂商信息
 *
 * URL 来源：
 * - MiniMax 国内: platform.minimax.chat（面向国内账户）
 * - MiniMax 国际: platform.minimaxi.com（Token Plan 订阅制）
 * - DeepSeek: api-docs.deepseek.com（v4 系列于 2026-07-24 后为主推名，v4-flash/pro 为当前名）
 * - 硅基流动: docs.siliconflow.cn（OpenAI 兼容，Token 包/按量混合）
 * - 通义千问: help.aliyun.com/zh/dashscope（compatible-mode 依然可用）
 * - 智谱 GLM: docs.bigmodel.cn（paas v4 openai 兼容）
 * - OpenRouter: openrouter.ai/docs（credit/token 计价聚合器）
 */
export const PROVIDER_PRESETS: Record<string, { label: string; baseUrl: string; models: string[]; color: string }> = {
  minimax: {
    label: 'MiniMax（Token Plan）',
    baseUrl: 'https://api.minimaxi.com/v1',
    models: ['MiniMax-M3', 'MiniMax-M2.7', 'MiniMax-M2.5'],
    color: '#3b82f6'
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-v4-flash'],
    color: '#8b5cf6'
  },
  siliconflow: {
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [
      'Pro/deepseek-ai/DeepSeek-V3',
      'Pro/deepseek-ai/DeepSeek-R1',
      'Qwen/Qwen2.5-72B-Instruct',
      'Qwen/Qwen2.5-VL-72B-Instruct',
      'THUDM/glm-4-9b-chat'
    ],
    color: '#10b981'
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
    color: '#f59e0b'
  },
  qwen: {
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen3-max', 'qwen-max', 'qwen-plus', 'qwen-turbo', 'qwen-long'],
    color: '#ef4444'
  },
  glm: {
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.5', 'glm-4-plus', 'glm-4-air', 'glm-4-flash', 'glm-4-long'],
    color: '#06b6d4'
  },
  openrouter: {
    label: 'OpenRouter（Token 聚合）',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      'deepseek/deepseek-chat',
      'deepseek/deepseek-r1',
      'qwen/qwen-2.5-72b-instruct',
      'anthropic/claude-3.5-sonnet',
      'openai/gpt-4o'
    ],
    color: '#f97316'
  },
  custom: {
    label: '自定义',
    baseUrl: '',
    models: [],
    color: '#6b7280'
  }
}

/** 默认配置 */
function createDefaultConfig(): FactoryConfig {
  return {
    roles: {
      analyst: { provider: 'minimax', model: 'MiniMax-M2.7', temperature: 0.3, maxTokens: 16384, thinking: false },
      worldbuilder: { provider: 'minimax', model: 'MiniMax-M2.7', temperature: 0.55, maxTokens: 32768, thinking: false },
      planner: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.6, maxTokens: 65536, thinking: false },
      continuity: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.25, maxTokens: 32768, thinking: false },
      chronicler: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.7, maxTokens: 393216, thinking: false },
      editor: { provider: 'minimax', model: 'MiniMax-M2.7', temperature: 0.5, maxTokens: 16384, thinking: false },
      auditor: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.5, maxTokens: 16384, thinking: false },
      comicAdapter: { provider: 'minimax', model: 'MiniMax-M2.7', temperature: 0.65, maxTokens: 32768, thinking: false },
      storyboarder: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.55, maxTokens: 32768, thinking: false },
      visualPromptDesigner: { provider: 'siliconflow', model: 'Qwen/Qwen2.5-VL-72B-Instruct', temperature: 0.5, maxTokens: 32768, thinking: false },
      concierge: { provider: 'minimax', model: 'MiniMax-M3', temperature: 0.4, maxTokens: 65536, thinking: false }
    },
    approvalThreshold: 90,
    styleTemplate: DEFAULT_STYLE_TEMPLATE,
    styleEnabled: true
  }
}

/** 角色中英文名映射 */
const ROLE_MAP: Record<string, string> = {
  chronicler: 'chronicler',
  editor: 'editor',
  auditor: 'auditor',
  planner: 'planner',
  analyst: 'analyst',
  worldbuilder: 'worldbuilder',
  continuity: 'continuity',
  comicadapter: 'comicAdapter',
  storyboarder: 'storyboarder',
  visualpromptdesigner: 'visualPromptDesigner',
  concierge: 'concierge',
  史官: 'chronicler',
  编辑: 'editor',
  监制: 'auditor',
  细纲师: 'planner',
  分析师: 'analyst',
  设定师: 'worldbuilder',
  连续性: 'continuity',
  序监: 'continuity',
  漫剧改编: 'comicAdapter',
  分镜师: 'storyboarder',
  视觉提示词: 'visualPromptDesigner',
  主理人: 'concierge',
  砚秋: 'concierge'
}

export const useFactoryConfigStore = defineStore('factoryConfig', () => {
  const config = ref<FactoryConfig>(createDefaultConfig())
  const loaded = ref(false)

  /** 从 Rust 后端加载配置 */
  async function loadConfig() {
    try {
      const saved = await loadFactoryConfig()
      if (saved && saved !== '{}') {
        const data = JSON.parse(saved) as Partial<FactoryConfig>
        const defaults = createDefaultConfig()
        // 合并配置，确保新字段有默认值
        config.value = normalizeDeepSeekRoles({
          roles: {
            analyst: { ...defaults.roles.analyst, ...data.roles?.analyst },
            worldbuilder: { ...defaults.roles.worldbuilder, ...data.roles?.worldbuilder },
            planner: { ...defaults.roles.planner, ...data.roles?.planner },
            continuity: { ...defaults.roles.continuity, ...data.roles?.continuity },
            chronicler: { ...defaults.roles.chronicler, ...data.roles?.chronicler },
            editor: { ...defaults.roles.editor, ...data.roles?.editor },
            auditor: { ...defaults.roles.auditor, ...data.roles?.auditor },
            comicAdapter: { ...defaults.roles.comicAdapter, ...data.roles?.comicAdapter },
            storyboarder: { ...defaults.roles.storyboarder, ...data.roles?.storyboarder },
            visualPromptDesigner: { ...defaults.roles.visualPromptDesigner, ...data.roles?.visualPromptDesigner },
            concierge: { ...defaults.roles.concierge, ...data.roles?.concierge }
          },
          approvalThreshold: data.approvalThreshold ?? defaults.approvalThreshold,
          styleTemplate: data.styleTemplate ?? defaults.styleTemplate,
          styleEnabled: data.styleEnabled ?? defaults.styleEnabled,
          tavilyApiKey: data.tavilyApiKey
        })
        console.log('[factoryConfig] 已从后端加载工厂配置')
      } else {
        config.value = createDefaultConfig()
      }
      loaded.value = true
    } catch (e) {
      console.error('[factoryConfig] 加载配置失败:', e)
      config.value = createDefaultConfig()
      loaded.value = true
    }
  }

  /** 保存配置到 Rust 后端 */
  async function saveConfig() {
    try {
      const json = JSON.stringify(config.value, null, 2)
      await saveFactoryConfig(json)
      console.log('[factoryConfig] 工厂配置已保存')
      return true
    } catch (e) {
      console.error('[factoryConfig] 保存配置失败:', e)
      throw e
    }
  }

  /** 根据角色名返回配置（支持中英文） */
  function getRoleConfig(role: string): RoleConfig | undefined {
    const key = ROLE_MAP[role.toLowerCase()] ?? ROLE_MAP[role]
    if (!key) return undefined
    return config.value.roles[key as keyof typeof config.value.roles]
  }

  /** 返回文风 system prompt 片段 */
  function getStyleSystemMsg(): string {
    if (!config.value.styleEnabled) return ''
    return config.value.styleTemplate
  }

  /** 重置为默认配置 */
  function resetToDefault() {
    config.value = createDefaultConfig()
  }

  return {
    config,
    loaded,
    loadConfig,
    saveConfig,
    getRoleConfig,
    getStyleSystemMsg,
    resetToDefault
  }
})

function normalizeDeepSeekRoles(config: FactoryConfig): FactoryConfig {
  const roles = { ...config.roles }
  for (const key of Object.keys(roles) as FactoryRoleKey[]) {
    if (roles[key].provider !== 'deepseek') continue
    roles[key] = { ...roles[key], model: 'deepseek-v4-flash', thinking: false }
  }
  return { ...config, roles }
}
