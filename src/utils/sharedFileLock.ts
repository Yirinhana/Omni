// 共享聚合文件的串行闸。
//
// 2026-07-28 静态审计 P1 第四条：library_index.json / foreshadow.json /
// books/skill_report_index.json 都是"读—改—写"，中间隔着 await。
// 按书分目录只隔离了各书**私有**的状态，这三个是**跨书共享**的：
//
//   甲读到 [A] → 乙读到 [A] → 甲写 [A,甲] → 乙写 [A,乙]
//
// 乙那一写把甲吞了。G8 期3 之后两本书能真并发，这条从理论隐患变成了常规路径；
// 番外落盘也写 library_index，同样在列。
//
// 串行必须按**文件**，不是按书——按书串行挡不住"两本书同时写同一个文件"，
// 而那正是出事的场景。
//
// 约定：不要在锁内再对同一文件加锁（会死锁）。锁只护"读—改—写"这一小段。

const queues = new Map<string, Promise<unknown>>()

export function withSharedFileLock<T>(filename: string, operation: () => Promise<T>): Promise<T> {
  const previous = queues.get(filename) ?? Promise.resolve()
  // 前一个失败也要放行后面的，否则一次写盘失败会锁死整条队
  const next = previous.catch(() => undefined).then(operation)
  // 队尾记的是"已结束"的信号，不带值也不带异常
  queues.set(filename, next.catch(() => undefined))
  return next
}
