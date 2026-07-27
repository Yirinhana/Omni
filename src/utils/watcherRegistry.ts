// 播报器安装去重。
//
// v54 双书并发实测：每条系统播报都发了两遍（4 种播报全部 ×2）。
//
// 根因是 G8 期3 引入的——播报器有两个安装点：
//   ① 开机 loadChatState() 给"当前实例"装一套（那时还没开书，没有 bookId）
//   ② 发车后按 bookId 再给新书装一套
// 而**开机那个匿名实例发车后就变成了这本书**（openNewBook 会复用空实例），
// 于是同一个实例被装了两套 watcher。
//
// 只按 bookId 去重挡不住：第一次装的时候它还没有名字。
// 要按**实例身份**去重——它是不是同一个对象，与它当时有没有名字无关；
// bookId 只作补充（同一本书换了实例时也不该叠加）。

export interface WatcherRegistry {
  /** 认领一个实例的播报权：首次返回 true（该装），已装过返回 false。 */
  claim(pipeline: object, bookId: string | null): boolean
}

export function createWatcherRegistry(): WatcherRegistry {
  const byInstance = new WeakSet<object>()
  const byBook = new Set<string>()

  return {
    claim(pipeline, bookId) {
      if (byInstance.has(pipeline)) return false
      if (bookId && byBook.has(bookId)) return false
      byInstance.add(pipeline)
      if (bookId) byBook.add(bookId)
      return true
    }
  }
}
