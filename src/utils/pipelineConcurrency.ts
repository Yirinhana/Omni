// G8 期3 并发闸（设计稿 §3.2）。
//
// 多本书可以同时活着，但**同时调模型写正文的**要有上限。这不是保守：
// DeepSeek/MiniMax 是账号级限流，v50 实测定调层一次 529 就够杀掉整本书；
// 并发翻倍等于把限流概率也翻倍，还会让 token 账单同步翻倍。
//
// 规划相位（定调/canon/卷纲）不取令牌——它们是一次性大调用、彼此隔得远；
// 真正会打满配额的是逐章写作那条连续长流。
//
// 同一本书可能重复取令牌（正文在写、返工又取一次）。这时必须**引用计数**：
// 早期实现给每次 acquire 发独立令牌，而 release 直接把 holder 移掉——
// 任一令牌放手就让出闸位，书还在写别的书已经挤进来，上限形同虚设
// （2026-07-28 审计 P3 抓到，原测试只看 active() 没验交错 release）。

/** 同时写正文的书数上限 */
export const MAX_CONCURRENT_WRITERS = 2

export interface ConcurrencyToken {
  release(): void
}

export interface ConcurrencyGate {
  acquire(bookId: string): Promise<ConcurrencyToken>
  /** 正在占用令牌的书（按取得顺序） */
  active(): string[]
  /** 排队等令牌的书（FIFO） */
  waiting(): string[]
}

export function createConcurrencyGate(limit = MAX_CONCURRENT_WRITERS): ConcurrencyGate {
  /** 占位的书与它当前的持有数：数归零才真正让出闸位 */
  const holders: Array<{ bookId: string; refs: number }> = []
  const queue: Array<{ bookId: string; resolve: (token: ConcurrencyToken) => void }> = []

  function holderOf(bookId: string) {
    return holders.find(h => h.bookId === bookId)
  }

  function tokenFor(bookId: string): ConcurrencyToken {
    let released = false
    return {
      release() {
        if (released) return          // 同一令牌重复 release 不多减引用计数
        released = true
        const holder = holderOf(bookId)
        if (!holder) return
        holder.refs--
        if (holder.refs > 0) return   // 这本书还持有别的令牌，闸位不能让
        holders.splice(holders.indexOf(holder), 1)
        const next = queue.shift()
        if (next) {
          holders.push({ bookId: next.bookId, refs: 1 })
          next.resolve(tokenFor(next.bookId))
        }
      }
    }
  }

  return {
    acquire(bookId: string) {
      // 同一本书重复取只占一个闸位，但要记住取了几次
      const holder = holderOf(bookId)
      if (holder) {
        holder.refs++
        return Promise.resolve(tokenFor(bookId))
      }
      if (holders.length < limit) {
        holders.push({ bookId, refs: 1 })
        return Promise.resolve(tokenFor(bookId))
      }
      return new Promise<ConcurrencyToken>(resolve => queue.push({ bookId, resolve }))
    },
    active: () => holders.map(h => h.bookId),
    waiting: () => queue.map(q => q.bookId)
  }
}
