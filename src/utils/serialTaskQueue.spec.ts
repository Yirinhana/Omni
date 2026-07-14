import { describe, expect, it } from 'vitest'
import { SerialTaskQueue } from './serialTaskQueue'

describe('SerialTaskQueue', () => {
  it('按入队顺序完成异步写入', async () => {
    const queue = new SerialTaskQueue()
    const completed: number[] = []
    void queue.enqueue(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
      completed.push(1)
    })
    void queue.enqueue(async () => { completed.push(2) })
    await queue.flush()
    expect(completed).toEqual([1, 2])
  })

  it('一次失败不会阻塞下一次写入', async () => {
    const queue = new SerialTaskQueue()
    const errors: string[] = []
    const completed: number[] = []
    void queue.enqueue(async () => { throw new Error('disk full') }, error => errors.push(String(error)))
    void queue.enqueue(async () => { completed.push(2) })
    await queue.flush()
    expect(errors[0]).toContain('disk full')
    expect(completed).toEqual([2])
  })
})
