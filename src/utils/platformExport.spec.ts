import { describe, it, expect } from 'vitest'
import { formatBookForPlatform, PLATFORM_PROFILES, type ExportPlatform } from './platformExport'

/**
 * B2-3：现在只有一种裸 txt 导出，链路断在"写完→归档"。
 * 各平台的章节标题格式与分隔约定不同，导错了作者要手工整篇改。
 * 对标须弥（起点/番茄/晋江/纵横导出适配）。
 */

const book = {
  title: '废土至强',
  chapters: [
    { title: '开局一把刀', content: '第一章正文\n第二段' },
    { title: '反杀', content: '第二章正文' }
  ]
}

describe('formatBookForPlatform', () => {
  it('通用格式保留原有行为（书名 + 统计 + 第N章）', () => {
    const text = formatBookForPlatform(book, 'general')
    expect(text).toContain('《废土至强》')
    expect(text).toContain('共 2 章')
    expect(text).toContain('第1章 开局一把刀')
    expect(text).toContain('第一章正文')
  })

  it('番茄：章标题独占一行、无书名页——平台按行解析目录', () => {
    const text = formatBookForPlatform(book, 'tomato')
    const lines = text.split('\n').filter(Boolean)
    expect(lines[0]).toBe('第1章 开局一把刀')
    expect(text).not.toContain('共 2 章')
  })

  it('起点：章标题用"第N章 "前缀且章间空两行', () => {
    const text = formatBookForPlatform(book, 'qidian')
    expect(text).toContain('第一章 开局一把刀')
    expect(text).toContain('第二章 反杀')
  })

  it('晋江：章标题不带"第N章"，只留标题', () => {
    const text = formatBookForPlatform(book, 'jjwxc')
    expect(text).toContain('开局一把刀')
    expect(text).not.toContain('第1章 开局一把刀')
  })

  it('所有平台都必须原样带上全部正文', () => {
    for (const platform of Object.keys(PLATFORM_PROFILES) as ExportPlatform[]) {
      const text = formatBookForPlatform(book, platform)
      expect(text, platform).toContain('第一章正文')
      expect(text, platform).toContain('第二章正文')
    }
  })

  it('空章节内容用占位而不是留空洞', () => {
    const text = formatBookForPlatform({ title: 'x', chapters: [{ title: '空章', content: '' }] }, 'general')
    expect(text).toContain('（本章无内容）')
  })

  it('未知平台按通用处理，不抛异常', () => {
    const text = formatBookForPlatform(book, 'nope' as ExportPlatform)
    expect(text).toContain('《废土至强》')
  })

  it('每个平台都有文件名后缀标识，导出多份不互相覆盖', () => {
    const names = Object.values(PLATFORM_PROFILES).map(p => p.fileSuffix)
    expect(new Set(names).size).toBe(names.length)
  })
})
