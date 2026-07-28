// Tauri IPC 契约。每个 Rust `#[tauri::command]` 都在这里有一个对应的类型化包装函数。
//
// 使用方式：
//   import { loadScriptFactoryState, writeSharedFile } from '@/api/ipc'
// 而不是：
//   import { invoke } from '@tauri-apps/api/core'
//   await invoke('load_script_factory_state')  // any 返回值
//
// 命令签名与 `src-tauri/src/` 保持一致；改动 Rust 端时必须同步更新此文件。

import { invoke } from '@tauri-apps/api/core'

// ─────────────────────────────────────────────────────────────────────
// LLM 调用
// ─────────────────────────────────────────────────────────────────────

/**
 * MiniMax/DeepSeek/OpenAI-compatible 提供商在 SSE 流末尾回传的 usage 字段。
 * 命名为 snake_case，与 provider 原样透传保持一致；前端需要 camelCase
 * 时请自行映射（`stores/project.ts` 已有转换逻辑）。
 */
export interface LlmUsage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  [key: string]: unknown
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  /** 原生 function calling：assistant 轮发起的工具调用（回灌历史时带上，供应商据此认账） */
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
  /** role='tool' 的回执对应哪次调用 */
  tool_call_id?: string
}

/** 一次聚合完成的原生工具调用（OpenAI function calling）。arguments 是完整 JSON 字符串。 */
export interface LlmToolCall {
  id?: string
  name: string
  arguments: string
}

export interface LlmRequest {
  system: string
  messages: LlmMessage[]
  temperature?: number
  max_tokens?: number
  /** DeepSeek thinking mode control */
  thinking?: { type: string }
  /** OpenAI 兼容 tools（function calling），原样透传给 provider */
  tools?: unknown[]
}

export interface LlmResult {
  success: boolean
  content: string
  error?: string
  usage?: LlmUsage
  toolCalls?: LlmToolCall[]
}

export async function invokeLlm(agentWorkspace: string, request: LlmRequest): Promise<LlmResult> {
  return invoke<LlmResult>('invoke_llm', { agentWorkspace, request })
}

/** 返回 taskId；结果通过 `llm-chunk` / `llm-done` 事件推送。 */
export async function invokeLlmStream(
  agentWorkspace: string,
  request: LlmRequest,
  streamId?: string | null
): Promise<string> {
  return invoke<string>('invoke_llm_stream', {
    agentWorkspace,
    request,
    streamId: streamId ?? null
  })
}

/** 中止指定流；返回 false 表示该流已结束或尚未注册。 */
export async function cancelLlmStream(streamId: string): Promise<boolean> {
  return invoke<boolean>('cancel_llm_stream', { streamId })
}

// ─────────────────────────────────────────────────────────────────────
// 共享工作区文件读写（走 shared_workspace_root 解析）
// ─────────────────────────────────────────────────────────────────────

// G8 期1：按书分文件——状态文件经注册映射器改写路径（books/<bookId>/…），
// 未注册时原样透传（行为与旧版完全一致）。映射器由 bookPaths 模块注册。
let stateFileMapper: ((filename: string) => string) | null = null
export function registerStateFileMapper(mapper: (filename: string) => string): void {
  stateFileMapper = mapper
}
function mapStateFile(filename: string): string {
  try { return stateFileMapper ? stateFileMapper(filename) : filename } catch { return filename }
}

export async function readSharedFile(filename: string): Promise<string> {
  return invoke<string>('read_shared_file', { filename: mapStateFile(filename) })
}

export async function writeSharedFile(filename: string, content: string): Promise<void> {
  await invoke('write_shared_file', { filename: mapStateFile(filename), content })
}

export async function listSharedDirs(dirname: string): Promise<string[]> {
  try { return await invoke<string[]>('list_shared_dirs', { dirname }) } catch { return [] }
}

/** 列目录下的文件名（不递归）。孤儿恢复要用它——list_shared_dirs 只列目录。 */
export async function listSharedFiles(dirname: string): Promise<string[]> {
  try { return await invoke<string[]>('list_shared_files', { dirname }) } catch { return [] }
}

export async function writeBinarySharedFile(filename: string, data: number[]): Promise<void> {
  await invoke('write_binary_shared_file', { filename, data })
}

export async function openSharedWorkspace(): Promise<void> {
  await invoke('open_shared_workspace')
}

export async function revealSharedFile(filename: string): Promise<void> {
  await invoke('reveal_shared_file', { filename })
}

/** 导出文本到任意路径；相对路径落到桌面。返回最终写入的绝对路径 */
export async function exportTextFile(path: string, content: string): Promise<string> {
  return await invoke('export_text_file', { path, content })
}

/** 读取用户本地 txt/md 文件（文风导入 / 技能文件导入用）。只接受绝对路径，上限 2MB。 */
export async function readUserFile(path: string): Promise<string> {
  return invoke<string>('read_user_file', { path })
}

// ─────────────────────────────────────────────────────────────────────
// 状态持久化（每个工厂各自的 JSON 状态文件）
// 返回值统一为字符串（Rust 端 `atomic_write` 写、`read_to_string` 读）
// ─────────────────────────────────────────────────────────────────────

export async function loadScriptFactoryState(): Promise<string> {
  return invoke<string>('load_script_factory_state')
}

export async function saveScriptFactoryState(state: string): Promise<void> {
  await invoke('save_script_factory_state', { state })
}

export async function loadProductionFactoryState(): Promise<string> {
  return invoke<string>('load_production_factory_state')
}

export async function saveProductionFactoryState(state: string): Promise<void> {
  await invoke('save_production_factory_state', { state })
}

export async function deleteProductionFactoryState(): Promise<void> {
  await invoke('delete_production_factory_state')
}

export async function loadRefineryState(): Promise<string> {
  return invoke<string>('load_refinery_state')
}

export async function saveRefineryState(state: string): Promise<void> {
  await invoke('save_refinery_state', { state })
}

export async function loadProductionChapters(): Promise<string> {
  return invoke<string>('load_production_chapters')
}

export async function saveProductionChapters(chapters: string): Promise<void> {
  await invoke('save_production_chapters', { chapters })
}

// ─────────────────────────────────────────────────────────────────────
// 工厂配置（factory_config.rs）
// ─────────────────────────────────────────────────────────────────────

export async function loadFactoryConfig(): Promise<string> {
  return invoke<string>('load_factory_config_cmd')
}

export async function saveFactoryConfig(state: string): Promise<void> {
  await invoke('save_factory_config_cmd', { state })
}

// ─────────────────────────────────────────────────────────────────────
// 联网搜索（DuckDuckGo Lite）
// ─────────────────────────────────────────────────────────────────────

export interface SearchResultItem {
  title: string
  url: string
  snippet: string
}

export interface SearchWebResponse {
  results: SearchResultItem[]
  note?: string
}

/** 返回 JSON 字符串（Rust 命令原样返回 serde_json 序列化后的字符串）。 */
export async function searchWebRaw(query: string, maxResults?: number): Promise<string> {
  return invoke<string>('search_web', { query, maxResults })
}

/** 便捷版本：解析 searchWebRaw 的 JSON。失败返回空结果。 */
export async function searchWeb(query: string, maxResults?: number): Promise<SearchWebResponse> {
  const raw = await searchWebRaw(query, maxResults)
  try {
    const parsed = JSON.parse(raw) as SearchWebResponse
    return { results: parsed.results ?? [], note: parsed.note }
  } catch {
    return { results: [] }
  }
}

/** 读取网页正文（剥标签后的可读文本，上限 12000 字符）。 */
export async function fetchWebPage(url: string): Promise<string> {
  return invoke<string>('fetch_web_page', { url })
}

// ─────────────────────────────────────────────────────────────────────
// 元信息 / 诊断
// ─────────────────────────────────────────────────────────────────────

export async function getLogs(): Promise<string[]> {
  return invoke<string[]>('get_logs')
}

// ─────────────────────────────────────────────────────────────────────
// API key 存储（OS 凭据管理器）
// ─────────────────────────────────────────────────────────────────────

export type ApiKeyProvider = 'minimax' | 'deepseek'

/**
 * 把 API key 存到 OS 凭据管理器。空字符串等于删除已存记录。
 * 存完后需要重启应用才会被下一次 `keys()` 读取。
 */
export async function storeApiKey(provider: ApiKeyProvider, value: string): Promise<void> {
  await invoke('store_api_key', { provider, value })
}

/** 查询该 provider 是否已在凭据管理器里存过。 */
export async function hasStoredApiKey(provider: ApiKeyProvider): Promise<boolean> {
  return invoke<boolean>('has_stored_api_key', { provider })
}

// ─────────────────────────────────────────────────────────────────────
// GitHub 私有仓库（kb_repo 镜像同步，src-tauri/src/github.rs）
// ─────────────────────────────────────────────────────────────────────

export interface GithubStatus {
  patConfigured: boolean
  user?: string
  repo: string
  repoExists?: boolean
  error?: string
}

/** 查询 GitHub 连接状态（PAT 配置/登录用户/仓库存在性）。 */
export async function githubStatus(): Promise<GithubStatus> {
  const raw = await invoke<string>('github_status')
  return JSON.parse(raw) as GithubStatus
}

/** 验 PAT → 查仓 → 不存在则建私有仓 → kb_repo/ clone/init。返回状态文本。 */
export async function githubEnsureRepo(): Promise<string> {
  return invoke<string>('github_ensure_repo')
}

export interface KbGitSyncResult {
  status: 'committed' | 'clean'
  hash?: string
  changedFiles?: number
}

/** kb_repo/ 里 add -A → 有变更才 commit+push。无变更返回 status='clean'。 */
export async function kbGitSync(message: string): Promise<KbGitSyncResult> {
  const raw = await invoke<string>('kb_git_sync', { message })
  return JSON.parse(raw) as KbGitSyncResult
}

export interface KbGitPullResult {
  result: string
  books: Array<{ dir: string; chapters: number }>
}

/** git pull --ff-only，并扫 kb_repo/novel/ 书目（目录名 + 章数）。 */
export async function kbGitPull(): Promise<KbGitPullResult> {
  const raw = await invoke<string>('kb_git_pull')
  return JSON.parse(raw) as KbGitPullResult
}
