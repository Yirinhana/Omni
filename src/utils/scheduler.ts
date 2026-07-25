// 定时写作自动化（G11·OpenWorker 采纳期1）：每晚 N 章/定时续写/完本自动 push。
// 调度条目落盘 schedules.json，调度循环挂在 AgentStudio 生命周期上（应用在前台即生效；
// 应用没开就跳过——本地优先，不搞后台守护进程）。
import { readSharedFile, writeSharedFile } from '@/api/ipc'

export type ScheduleAction = 'continue-writing' | 'kb-push'

export interface ScheduleEntry {
  id: string
  enabled: boolean
  /** 每天触发时间（本地时区 HH:mm） */
  timeOfDay: string
  action: ScheduleAction
  note?: string
  /** 上次触发的日期（YYYY-MM-DD），防空转同日重复触发 */
  lastFiredOn?: string
  createdAt: string
}

const SCHEDULE_FILE = 'schedules.json'

export async function loadSchedules(): Promise<ScheduleEntry[]> {
  try {
    const raw = await readSharedFile(SCHEDULE_FILE)
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

export async function saveSchedules(list: ScheduleEntry[]): Promise<void> {
  await writeSharedFile(SCHEDULE_FILE, JSON.stringify(list, null, 2))
}

export function makeSchedule(timeOfDay: string, action: ScheduleAction, note?: string): ScheduleEntry {
  return { id: 'sch_' + Date.now().toString(36), enabled: true, timeOfDay, action, note, createdAt: new Date().toISOString() }
}

function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 到点判定：今天还没触发过且当前时间已过 timeOfDay。 */
export function isDue(entry: ScheduleEntry, now = new Date()): boolean {
  if (!entry.enabled) return false
  if (entry.lastFiredOn === todayStr(now)) return false
  const [h, m] = (entry.timeOfDay || '00:00').split(':').map(Number)
  return now.getHours() * 60 + now.getMinutes() >= (h || 0) * 60 + (m || 0)
}

export function markFired(entry: ScheduleEntry, now = new Date()): ScheduleEntry {
  return { ...entry, lastFiredOn: todayStr(now) }
}
