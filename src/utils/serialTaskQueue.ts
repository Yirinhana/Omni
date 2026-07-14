/** 将异步任务严格按入队顺序执行；单次失败不会阻塞后续任务。 */
export class SerialTaskQueue {
  private tail: Promise<void> = Promise.resolve()

  enqueue(work: () => Promise<void>, onError?: (error: unknown) => void): Promise<void> {
    const run = this.tail.then(() => work())
    this.tail = run.catch((error) => {
      onError?.(error)
    })
    return this.tail
  }

  async flush(): Promise<void> {
    await this.tail
  }
}
