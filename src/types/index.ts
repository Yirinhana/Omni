// Omni-Factory 核心类型定义

// ==================== Agent 角色定义 ====================

export type AgentRole = 
  | 'architect'        // 编剧 - 创意发散
  | 'critic'           // 审稿 - 逻辑收敛
  | 'master_director'  // 总导演 - 推演控制
  | 'actor_a'          // 演员A - 角色演绎
  | 'actor_b'          // 演员B - 角色演绎
  | 'auditor_prime'    // 监制 - 质量审计
  | 'chronicler'       // 史官 - 文学渲染
  | 'editor'           // 编辑 - 文本润色

export interface Agent {
  id: AgentRole
  name: string
  displayName: string
  icon: string
  color: string
  description: string
  workspacePath: string
  status: 'idle' | 'working' | 'error'
}

// ==================== 小说项目定义 ====================

export interface NovelProject {
  id: string
  title: string
  genre: string
  status: 'draft' | 'outlining' | 'casting' | 'producing' | 'rendering' | 'completed'
  createdAt: string
  updatedAt: string
  currentPhase: PhaseType
  progress: number
}

export type PhaseType = 
  | 'script'          // 剧本工厂
  | 'production'      // 演绎工厂
  | 'publishing'      // 出版工厂

// ==================== 大纲系统 ====================

export interface Outline {
  id: string
  projectId: string
  title?: string           // 小说标题
  premise: string          // 核心创意
  genre: string            // 题材类型
  themes: string[]         // 主题标签
  tone: string             // 基调风格
  power_system?: string    // 金手指/能力体系
  target_chapters?: number // 目标总章节数
  worldSetting: WorldSetting
  acts: Act[]
  version: number
  score?: number           // 审稿评分
}

export interface WorldSetting {
  rules: string            // 世界规则（完整）
  rulesSummary: string     // 规则摘要（AI用）
  history: string          // 历史背景（完整）
  historySummary: string   // 历史摘要（AI用）
  geography: string        // 地理环境（完整）
  geographySummary: string // 地理摘要（AI用）
  socialStructure?: string // 社会结构
  magicSystem?: string     // 力量体系
}

export interface Act {
  id: string
  number: number
  title: string
  summary: string
  detail?: string          // 完整剧情文本（来自对抗审查后的完整剧本）
  chapters?: ChapterPlan[] // 网文章节规划
  scenes: Scene[]
}

export interface ChapterPlan {
  number: number
  title: string
  summary: string
  hook: string
  cool_point: string
}

export interface Scene {
  id: string
  number: number
  title: string
  location: string
  time: string
  summary: string
  characters: string[]     // 出场角色ID
  plotPoints: string[]     // 情节点
}

// ==================== 角色系统 ====================

export interface Character {
  uid: string
  name: string
  roleType: 'protagonist' | 'antagonist' | 'supporting' | 'npc'
  traits: CharacterTraits
  background: string
  hiddenAgenda?: string    // 私密动机
  modelConfig: ModelConfig
  status: 'active' | 'inactive' | 'dead'
  relationships: Relationship[]
}

export interface CharacterTraits {
  personality: string      // 性格特征
  speechPattern: string    // 语言风格
  values: string[]         // 核心价值观
  fears: string[]          // 恐惧
  desires: string[]        // 渴望
  quirks: string[]         // 怪癖/口癖
}

export interface Relationship {
  targetId: string
  type: 'ally' | 'enemy' | 'family' | 'lover' | 'rival' | 'mentor' | 'other'
  description: string
  isPublic: boolean        // 是否公开关系
}

export interface ModelConfig {
  provider: string
  model: string
  apiKey?: string
  baseUrl?: string
  temperature?: number
  maxTokens?: number
}

// ==================== 推演系统 ====================

export interface Production {
  id: string
  projectId: string
  outlineId: string
  status: 'running' | 'paused' | 'completed' | 'ng'
  currentAct: number
  currentScene: number
  round: number
  maxRounds: number
  logs: StoryLog[]
  directorState: DirectorState
  auditorState: AuditorState
}

export interface StoryLog {
  id: string
  round: number
  act: number
  scene: number
  timestamp: string
  type: 'dialogue' | 'action' | 'thought' | 'event' | 'director' | 'auditor'
  characterId?: string
  characterName?: string
  content: string
  mood?: string
}

export interface DirectorState {
  currentMood: string
  pendingInstructions: string[]
  lastDecision: string
  chaosLevel: number        // 0-100
}

export interface AuditorState {
  oocViolations: number
  logicErrors: number
  ngCount: number
  maxNgAllowed: number
}

// ==================== 文学渲染 ====================

export interface Chapter {
  id: string
  projectId: string
  actNumber: number
  sceneNumber: number
  title: string
  content: string          // 渲染后的正文
  rawLogs: string[]        // 原始推演日志
  wordCount: number
  status: 'draft' | 'polished' | 'final'
  createdAt: string
}

// ==================== API 通信 ====================

export interface AgentRequest {
  provider: string
  model: string
  apiKey: string
  baseUrl?: string
  system: string
  messages: Message[]
  temperature?: number
  maxTokens?: number
  thinking?: { type: 'disabled' }
}

export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AgentResponse {
  success: boolean
  content: string
  error?: string
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

// ==================== 工作流状态 ====================

export interface WorkflowState {
  currentPhase: PhaseType
  completedPhases: PhaseType[]
  currentAgent?: AgentRole
  isProcessing: boolean
  message: string
  progress: number
}

// ★ 已删除 OpenClawConfig — 直连 LLM API，无 Gateway
