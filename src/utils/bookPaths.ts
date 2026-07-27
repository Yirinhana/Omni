// G8 期1：按书分文件的路径解析。
// 管线私有状态文件映射到 books/<bookId>/ 下；全局资产（会话/书库索引/配置/技能/文库）不动。
// 读路径带旧档兼容：books/<id>/ 没有时回落到扁平旧文件（一次性自然迁移，写时落新址）。
import { registerStateFileMapper, readSharedFile, writeSharedFile } from '@/api/ipc'

/** 管线私有状态文件清单（这些按书隔离；其余文件一律保持原路径） */
const PIPELINE_STATE_FILES = new Set([
  'auto_novel_state.json',
  'story_canon.json',
  'story_actions.json',
  'story_status.json',   // 期1 漏了它：并发时两本书会互相覆盖人物状态
  'studio_bible.json',
  'publishing_state.json',
  'world_state.json',
  'tuning.json',
  'book_meta.json'
])

export function isPipelineStateFile(filename: string): boolean {
  return PIPELINE_STATE_FILES.has(filename)
}

/**
 * G8 期3：显式按书解析（纯函数，不读任何全局态）。
 *
 * 下面那个 `currentBookId` 是模块级可变的，而且在 IPC 那一刻才解析——
 * 两条管线同时跑时，谁最后 setCurrentBookId 谁就把对方的章节写进自己目录。
 * 真并发的管线实例一律走这个函数，各自带自己的 bookId；
 * 全局映射器留给视图层（它们看的就是"聚焦书"，语义不变）。
 */
export function resolveBookFileFor(bookId: string | null, filename: string): string {
  if (!bookId || !PIPELINE_STATE_FILES.has(filename)) return filename
  return `books/${bookId}/${filename}`
}

let currentBookId: string | null = null

/** 设定当前书上下文（开书/切书时调用；null 表示无书，全部走扁平旧路径）。 */
export function setCurrentBookId(bookId: string | null): void {
  currentBookId = bookId
}

export function getCurrentBookId(): string | null {
  return currentBookId
}

/** 迁移期旁路：为 true 时映射器透传（迁移要能同时读扁平旧档与按书新址）。 */
let bypassMapping = false

/** 状态文件的按书路径；旁路/无当前书/不属清单时原样返回。 */
export function resolveBookFile(filename: string): string {
  if (bypassMapping || !currentBookId || !PIPELINE_STATE_FILES.has(filename)) return filename
  return `books/${currentBookId}/${filename}`
}

/** 注册进 ipc（模块加载即生效）。 */
export function installBookFileMapping(): void {
  registerStateFileMapper(resolveBookFile)
}

/** 一次性迁移：把扁平旧状态文件搬进 books/<bookId>/（已存在新址则跳过该文件）。
 *  全程旁路映射，否则旧档也被映射走读不到。 */
export async function migrateFlatStateToBook(bookId: string): Promise<void> {
  bypassMapping = true
  try {
    for (const file of PIPELINE_STATE_FILES) {
      const target = `books/${bookId}/${file}`
      try {
        await readSharedFile(target)
        continue // 新址已有，跳过
      } catch { /* 新址没有才搬 */ }
      try {
        const content = await readSharedFile(file)
        if (content && content !== '{}') {
          await writeSharedFile(target, content)
        }
      } catch { /* 旧档不存在，正常 */ }
    }
  } finally {
    bypassMapping = false
  }
}
