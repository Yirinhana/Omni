// G8 期3 并发闸（设计稿 §3.2）。
//
// 多本书可以同时活着，但**同时调模型写正文的**要有上限。这不是保守：
// DeepSeek/MiniMax 是账号级限流，v50 实测定调层一次 529 就够杀掉整本书；
// 并发翻倍等于把限流概率也翻倍，还会让 token 账单同步翻倍。
//
// 规划相位（定调/canon/卷纲）不取令牌——它们是一次性大调用、彼此隔得远；
// 真正会打满配额的是逐章写作那条连续长流。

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
  const holders: string[] = []
  const queue: Array<{ bookId: string; resolve: (token: ConcurrencyToken) => void }> = []

  function tokenFor(bookId: string): ConcurrencyToken {
    let released = false
    return {
      release() {
        if (released) return          // 重复 release 不多还令牌，否则上限会被悄悄突破
        released = true
        const at = holders.indexOf(bookId)
        if (at >= 0) holders.splice(at, 1)
        const next = queue.shift()
        if (next) {
          holders.push(next.bookId)
          next.resolve(tokenFor(next.bookId))
        }
      }
    }
  }

  return {
    acquire(bookId: string) {
      // 同一本书重复取只占一个：续跑/返工不该自己挤自己
      if (holders.includes(bookId)) return Promise.resolve(tokenFor(bookId))
      if (holders.length < limit) {
        holders.push(bookId)
        return Promise.resolve(tokenFor(bookId))
      }
      return new Promise<ConcurrencyToken>(resolve => queue.push({ bookId, resolve }))
    },
    active: () => [...holders],
    waiting: () => queue.map(q => q.bookId)
  }
}
