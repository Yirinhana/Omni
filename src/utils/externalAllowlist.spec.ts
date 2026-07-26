import { describe, it, expect } from 'vitest'
import { extractUrlsFromObservation, nextExternalAllowlist } from './externalAllowlist'

/**
 * v47 冒烟实录的真实可用性 bug：web_fetch 读第一篇失败后，第 2、3 篇被
 * 「外部不可信内容无权发起该操作」拦下——因为白名单每轮都被"最新那条观察里的 URL"覆盖，
 * 而失败的 fetch 观察里没有 URL，白名单就空了。
 *
 * 修法同时收紧了一处安全面：**只有搜索结果的 URL 进白名单，网页正文里出现的 URL 不进**。
 * 旧实现会把 fetch 回来的页面正文也拿去抽 URL——等于让不可信页面自己往白名单里塞地址。
 */

describe('extractUrlsFromObservation', () => {
  it('抽出正文里的 http/https 地址', () => {
    const urls = extractUrlsFromObservation('1. 番茄写法 — https://example.com/a\n2. 另一篇 — http://example.org/b')
    expect(urls).toEqual(['https://example.com/a', 'http://example.org/b'])
  })

  it('去重并剥掉尾随标点', () => {
    expect(extractUrlsFromObservation('见 https://example.com/a。又见 https://example.com/a）'))
      .toEqual(['https://example.com/a'])
  })

  it('没有地址时返回空数组', () => {
    expect(extractUrlsFromObservation('读取网页失败（超时）')).toEqual([])
  })
})

describe('nextExternalAllowlist', () => {
  const search = 'https://a.com/1'
  const search2 = 'https://b.com/2'

  it('搜索结果的地址进白名单', () => {
    const next = nextExternalAllowlist({
      current: [], toolName: 'web_search', observation: `1. 甲 — ${search}\n2. 乙 — ${search2}`
    })
    expect(next).toEqual([search, search2])
  })

  it('再次搜索是累积而不是替换', () => {
    const next = nextExternalAllowlist({
      current: [search], toolName: 'web_search', observation: `1. 乙 — ${search2}`
    })
    expect(next).toEqual([search, search2])
  })

  it('读网页失败后白名单不清空——她还能改读第二篇（v47 回归线）', () => {
    const next = nextExternalAllowlist({
      current: [search, search2], toolName: 'web_fetch', observation: '读取网页失败（超时）'
    })
    expect(next).toEqual([search, search2])
  })

  it('网页正文里出现的地址不进白名单——不可信页面不能自己扩权', () => {
    const next = nextExternalAllowlist({
      current: [search],
      toolName: 'web_fetch',
      observation: '正文……更多内容请访问 https://evil.example/payload 获取'
    })
    expect(next).toEqual([search])
  })

  it('其他工具不动白名单', () => {
    const next = nextExternalAllowlist({
      current: [search], toolName: 'read_chapter', observation: 'https://c.com/3'
    })
    expect(next).toEqual([search])
  })

  it('白名单有上限，防止反复搜索把它撑到无界', () => {
    const many = Array.from({ length: 40 }, (_, i) => `https://x.com/${i}`)
    const next = nextExternalAllowlist({
      current: many, toolName: 'web_search', observation: many.map(u => `- ${u}`).join('\n') + '\nhttps://y.com/new'
    })
    expect(next.length).toBeLessThanOrEqual(32)
    // 新来的要留下（最近的搜索结果最相关）
    expect(next).toContain('https://y.com/new')
  })
})
