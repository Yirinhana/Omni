import { readSharedFile, writeSharedFile } from '@/api/ipc'
import type { SpikeFileStorage } from './spikeBookCommitStore'

export function createIpcSpikeFileStorage(): SpikeFileStorage {
  return {
    async read(path) {
      try {
        return await readSharedFile(path)
      } catch (error) {
        const message = String(error)
        if (/not found|cannot find|os error 2/i.test(message)) return null
        throw error
      }
    },
    async write(path, content) {
      await writeSharedFile(path, content)
    }
  }
}
