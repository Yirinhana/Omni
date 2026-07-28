import { describe, it, expect } from 'vitest'
import { withSharedFileLock } from './sharedFileLock'

/**
 * 共享聚合文件的跨书串行（2026-07-28 静态审计 P1 第四条）。
 *
 * library_index.json / foreshadow.json / books/skill_report_index.json
 * 都是"读—改—写"，中间隔着 await。按书分目录只隔离了**各书私有**的状态，
 * 这三个是**跨书共享**的：两本书同时归档时
 *   甲读到 [A]  →  乙读到 [A]  →  甲写 [A,甲]  →  乙写 [A,乙]
 * 乙那一写把甲吞了。番外落盘也写 library_index，同样在列。
 *
 * 串行必须按**文件**，不是按书——按书串行挡不住"两本书同时写同一个文件"，
 * 那正是出事的场景。
 */
describe('withSharedFileLock', () => {
  it('同一文件的操作串行执行，不交错', async () => {
    const order: string[] = []
    const slow = async (tag: string, ms: number) => {
      order.push(`${tag}-进`)
      await new Promise(r => setTimeout(r, ms))
      order.push(`${tag}-出`)
    }
    await Promise.all([
      withSharedFileLock('library_index.json', () => slow('甲', 20)),
      withSharedFileLock('library_index.json', () => slow('乙', 1))
    ])
    // 乙必须等甲整个做完，不能在甲的 await 缝里插进去
    expect(order).toEqual(['甲-进', '甲-出', '乙-进', '乙-出'])
  })

  it('★ 读-改-写交错时两本书的记录都要在（这就是会丢数据的那条路）', async () => {
    let disk: string[] = ['已有的书']
    const archive = async (name: string) => {
      const read = [...disk]
      await new Promise(r => setTimeout(r, 5))   // 模拟 IPC 往返
      disk = [...read, name]
    }
    await Promise.all([
      withSharedFileLock('library_index.json', () => archive('甲书')),
      withSharedFileLock('library_index.json', () => archive('乙书'))
    ])
    expect(disk).toEqual(['已有的书', '甲书', '乙书'])
  })

  it('不同文件之间互不阻塞（别把无关的写也排成一队）', async () => {
    const order: string[] = []
    await Promise.all([
      withSharedFileLock('a.json', async () => {
        order.push('a-进'); await new Promise(r => setTimeout(r, 20)); order.push('a-出')
      }),
      withSharedFileLock('b.json', async () => {
        order.push('b-进'); await new Promise(r => setTimeout(r, 1)); order.push('b-出')
      })
    ])
    expect(order).toEqual(['a-进', 'b-进', 'b-出', 'a-出'])
  })

  it('抛错不会卡住后面排队的（否则一次失败锁死整条队）', async () => {
    await expect(
      withSharedFileLock('x.json', async () => { throw new Error('写盘炸了') })
    ).rejects.toThrow('写盘炸了')

    const after = await withSharedFileLock('x.json', async () => '后面这个还能跑')
    expect(after).toBe('后面这个还能跑')
  })

  it('原样返回操作的结果', async () => {
    expect(await withSharedFileLock('y.json', async () => 42)).toBe(42)
  })

  it('嵌套同一文件会死锁，所以要能看出来——文档约定不嵌套，这里只验单层正常', async () => {
    const r = await withSharedFileLock('z.json', async () => 'ok')
    expect(r).toBe('ok')
  })
})
