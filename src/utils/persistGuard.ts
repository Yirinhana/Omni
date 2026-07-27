// 状态落盘去重（A2-1 的零风险那一半）。
//
// 实测（15 章书）：状态文件里缩进占 23.2%，章节正文只占 35%——
// 65% 是 canon/卷纲/beatSheet/各类台账。所以"把正文移出主状态"没有想象中值钱，
// 真正的杠杆是**写入体积 × 频率**：全仓 72 处 persistState，每次全量写。
//
// 这里只做零风险的一半：内容没变就不写。
// **刻意不做写入合并（debounce）**——那会牺牲"kill exe 后最多丢一章"的既有保证，
// 而那条是用户明确要求过的（memory: feedback_persistence_required）。
// 省磁盘不该拿数据安全去换。

/** 便宜的字符串指纹（FNV-1a 32 位）：避免为比对而在内存里留一份 10MB 副本。 */
function fingerprint(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  // 长度一并入账：指纹碰撞时长度不同仍能分辨
  return `${(h >>> 0).toString(36)}:${text.length}`
}

export interface PersistGuard {
  /** 内容与最后一次成功落盘不同才返回 true */
  shouldWrite: (serialized: string) => boolean
  /** 落盘失败时调用：作废记录，下次同样内容仍会重写 */
  invalidate: () => void
  readonly skipped: number
}

export function createPersistGuard(): PersistGuard {
  let last: string | null = null
  let skipped = 0
  return {
    shouldWrite(serialized: string): boolean {
      const fp = fingerprint(serialized)
      if (last === fp) {
        skipped++
        return false
      }
      last = fp
      return true
    },
    invalidate() {
      last = null
    },
    get skipped() {
      return skipped
    }
  }
}
