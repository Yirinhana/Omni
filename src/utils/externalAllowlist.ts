// 外部资料链的 URL 白名单演进规则。
//
// v47 冒烟实录的真实 bug：web_fetch 读第一篇失败后，第 2、3 篇被「外部不可信内容无权发起该操作」
// 拦下——因为白名单每轮都被"最新那条观察里的 URL"整体覆盖，而失败的 fetch 观察里没有 URL。
// 结果是：搜索找到 5 条，第 1 条读不通，剩下 4 条也一并读不了。
//
// 修法顺带收紧一处安全面：**只有搜索结果的 URL 进白名单，网页正文里的 URL 不进**。
// 旧实现对 fetch 回来的页面正文同样抽 URL——等于让不可信页面自己往白名单里塞地址。

/** 白名单上限：反复搜索不该把它撑到无界；超出时丢最早的。 */
const MAX_ALLOWED_URLS = 32

/** 从工具观察结果中提取 URL 列表。 */
export function extractUrlsFromObservation(obs: string): string[] {
  const urls: string[] = []
  const urlRe = /https?:\/\/[^\s，。！？）》\]）]+/g
  let m: RegExpExecArray | null
  while ((m = urlRe.exec(obs)) !== null) {
    urls.push(m[0].replace(/[.,;:!?)]+$/, ''))
  }
  return [...new Set(urls)]
}

/** 只有搜索会扩充白名单；其余工具（含 web_fetch）原样保留当前白名单。 */
export function nextExternalAllowlist(opts: {
  current: readonly string[]
  toolName: string
  observation: string
}): string[] {
  if (opts.toolName !== 'web_search') return [...opts.current]
  const merged = [...new Set([...opts.current, ...extractUrlsFromObservation(opts.observation)])]
  return merged.length > MAX_ALLOWED_URLS ? merged.slice(merged.length - MAX_ALLOWED_URLS) : merged
}
