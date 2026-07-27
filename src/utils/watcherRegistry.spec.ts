import { describe, it, expect } from 'vitest'
import { createWatcherRegistry } from './watcherRegistry'

/**
 * v54 双书并发实测：每条系统播报都发了两遍（4 种播报全部 ×2）。
 *
 * 根因是 G8 期3 我自己引入的——播报器有两个安装点：
 *   ① 开机 loadChatState() 时给"当前实例"装一套（那时还没开书，没有 bookId）
 *   ② 发车后按 bookId 再给新书装一套
 * 而**开机那个匿名实例发车后就变成了这本书**（openNewBook 会复用空实例），
 * 于是同一个实例被装了两套 watcher，每条播报说两遍。
 *
 * 只按 bookId 去重挡不住：第一次装的时候它还没有 id。
 * 要按**实例身份**去重——它是不是同一个对象，与它当时有没有名字无关。
 */
describe('createWatcherRegistry', () => {
  it('同一实例只装一次（哪怕第一次装时还没有书 id）', () => {
    const reg = createWatcherRegistry()
    const pipeline = { name: '甲' }
    expect(reg.claim(pipeline, null)).toBe(true)      // 开机：还没开书
    expect(reg.claim(pipeline, 'book_a')).toBe(false) // 发车后：同一个实例，不再装
  })

  it('不同实例各装各的（并发的第二本书必须有播报）', () => {
    const reg = createWatcherRegistry()
    expect(reg.claim({ name: '甲' }, 'book_a')).toBe(true)
    expect(reg.claim({ name: '乙' }, 'book_b')).toBe(true)
  })

  it('同一本书换了实例也只装一次（切书/重建实例时别叠加）', () => {
    const reg = createWatcherRegistry()
    expect(reg.claim({ name: '甲' }, 'book_a')).toBe(true)
    expect(reg.claim({ name: '甲的另一个实例' }, 'book_a')).toBe(false)
  })

  it('重复调用不会越装越多', () => {
    const reg = createWatcherRegistry()
    const p = { name: '甲' }
    reg.claim(p, 'book_a')
    for (let i = 0; i < 5; i++) expect(reg.claim(p, 'book_a')).toBe(false)
  })

  it('都没有 id 的两个匿名实例互不影响', () => {
    const reg = createWatcherRegistry()
    expect(reg.claim({ name: '甲' }, null)).toBe(true)
    expect(reg.claim({ name: '乙' }, null)).toBe(true)
  })
})
