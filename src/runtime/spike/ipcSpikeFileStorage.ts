import { readSharedFile, writeSharedFile } from '@/api/ipc'
import type { SpikeFileStorage } from './spikeBookCommitStore'

export function createIpcSpikeFileStorage(): SpikeFileStorage {
  return {
    async read(path) {
      try {
        return await readSharedFile(path)
      } catch (error) {
        const message = String(error)
        if (isMissingSpikeFileError(message)) return null
        throw error
      }
    },
    async write(path, content) {
      await writeSharedFile(path, content)
    }
  }
}

export function isMissingSpikeFileError(message: string): boolean {
  return /not found|cannot find|找不到指定的(?:文件|路径)|os error (?:2|3)\b/i.test(message)
}
