// 多平台导出格式适配（B2-3，对标须弥的起点/番茄/晋江/纵横导出）。
//
// 此前只有一种裸 txt：书名页 + "第N章 标题"。各平台对章节标题的解析约定不同，
// 导错了作者要整篇手工改——链路断在"写完→归档"这一步，正是最该接通的地方。

export type ExportPlatform = 'general' | 'tomato' | 'qidian' | 'jjwxc' | 'zongheng'

export interface ExportChapter {
  title: string
  content: string
}

export interface ExportBook {
  title: string
  chapters: readonly ExportChapter[]
}

interface PlatformProfile {
  label: string
  /** 文件名后缀标识，导出多份不互相覆盖 */
  fileSuffix: string
  /** 是否带书名页与统计 */
  header: boolean
  /** 章标题怎么写 */
  chapterTitle: (index: number, title: string) => string
  /** 章之间的分隔 */
  separator: string
}

const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

/** 起点习惯中文章号（第一章/第十二章）；超出两位数回落阿拉伯数字。 */
function cnChapterNumber(n: number): string {
  if (n <= 10) return CN_NUM[n]
  if (n < 20) return `十${n === 10 ? '' : CN_NUM[n - 10]}`
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const ones = n % 10
    return `${CN_NUM[tens]}十${ones ? CN_NUM[ones] : ''}`
  }
  return String(n)
}

export const PLATFORM_PROFILES: Record<ExportPlatform, PlatformProfile> = {
  general: {
    label: '通用',
    fileSuffix: '',
    header: true,
    chapterTitle: (i, t) => `第${i + 1}章 ${t}`,
    separator: '\n'
  },
  tomato: {
    // 番茄按行解析目录：书名页会被当成第一章，章标题必须独占一行
    label: '番茄',
    fileSuffix: '-番茄',
    header: false,
    chapterTitle: (i, t) => `第${i + 1}章 ${t}`,
    separator: '\n'
  },
  qidian: {
    label: '起点',
    fileSuffix: '-起点',
    header: false,
    chapterTitle: (i, t) => `第${cnChapterNumber(i + 1)}章 ${t}`,
    separator: '\n\n'
  },
  jjwxc: {
    // 晋江章号由后台维护，正文里只留标题
    label: '晋江',
    fileSuffix: '-晋江',
    header: false,
    chapterTitle: (_i, t) => t,
    separator: '\n'
  },
  zongheng: {
    label: '纵横',
    fileSuffix: '-纵横',
    header: false,
    chapterTitle: (i, t) => `第${i + 1}章 ${t}`,
    separator: '\n\n'
  }
}

export function formatBookForPlatform(book: ExportBook, platform: ExportPlatform): string {
  const profile = PLATFORM_PROFILES[platform] || PLATFORM_PROFILES.general
  const totalWords = book.chapters.reduce((sum, c) => sum + (c.content?.length || 0), 0)
  const head = profile.header
    ? [`《${book.title}》`, `共 ${book.chapters.length} 章 · ${totalWords} 字`, '']
    : []
  const body = book.chapters.map((c, i) =>
    `${profile.chapterTitle(i, c.title)}\n\n${c.content?.trim() || '（本章无内容）'}\n`
  )
  return [...head, ...body].join(profile.separator)
}
