// 相对时间：会话列表用（"5分钟前"/"3小时前"），超 30 天回落成日期字符串。
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MAX_DAYS = 30

export function relativeTime(iso: string, now: Date = new Date()): string {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diff = now.getTime() - then
  if (diff < MINUTE) return '刚刚'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}分钟前`
  if (diff < DAY) return `${Math.floor(diff / HOUR)}小时前`
  const days = Math.floor(diff / DAY)
  if (days < MAX_DAYS) return `${days}天前`
  return new Date(then).toISOString().slice(0, 10)
}
