// 调度循环：每分钟查一次到点条目并执行。应用在前台即生效，不开不跑（本地优先）。
import { loadSchedules, saveSchedules, isDue, markFired, type ScheduleEntry } from '@/utils/scheduler'

export interface ScheduleHooks {
  continueWriting: () => Promise<string>
  kbPush: () => Promise<string>
  log: (text: string) => void
}

let timer: ReturnType<typeof setInterval> | null = null
let running = false

async function fire(entry: ScheduleEntry, hooks: ScheduleHooks): Promise<void> {
  if (entry.action === 'continue-writing') {
    hooks.log(`定时任务触发：${entry.note || '继续写作'}（${entry.timeOfDay}）`)
    const result = await hooks.continueWriting()
    hooks.log(`定时写作：${result}`)
  } else if (entry.action === 'kb-push') {
    hooks.log(`定时任务触发：同步 GitHub 私库（${entry.timeOfDay}）`)
    const result = await hooks.kbPush()
    hooks.log(`定时同步：${result}`)
  }
}

export function startScheduler(hooks: ScheduleHooks, intervalMs = 60_000): void {
  if (timer) return
  timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      const list = await loadSchedules()
      let changed = false
      for (const entry of list) {
        if (!isDue(entry)) continue
        try { await fire(entry, hooks) } catch (e: any) {
          hooks.log(`定时任务失败（${entry.note || entry.action}）：${(e?.message || e).slice(0, 80)}`)
        }
        Object.assign(entry, markFired(entry))
        changed = true
      }
      if (changed) await saveSchedules(list)
    } finally {
      running = false
    }
  }, intervalMs)
}

export function stopScheduler(): void {
  if (timer) { clearInterval(timer); timer = null }
}
