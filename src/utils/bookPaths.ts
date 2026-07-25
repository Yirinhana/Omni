// G8 期1：按书分文件的路径解析。
// 管线私有状态文件映射到 books/<bookId>/ 下；全局资产（会话/书库索引/配置/技能/文库）不动。
// 读路径带旧档兼容：books/<id>/ 没有时回落到扁平旧文件（一次性自然迁移，写时落新址）。
import { registerStateFileMapper, readSharedFile, writeSharedFile } from '@/api/ipc'

/** 管线私有状态文件清单（这些按书隔离；其余文件一律保持原路径） */
const PIPELINE_STATE_FILES = new Set([
  'auto_novel_state.json',
  'story_canon.json',
  'story_actions.json',
  'studio_bible.json',
  'publishing_state.json',
  'world_state.json',
  'tuning.json',
  'book_meta.json'
])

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
