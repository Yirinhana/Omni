import { describe, expect, it } from 'vitest'
import { isMissingSpikeFileError } from './ipcSpikeFileStorage'

describe('isMissingSpikeFileError', () => {
  it('把 Windows 文件缺失和父路径缺失都视为可初始化状态', () => {
    expect(isMissingSpikeFileError('The system cannot find the file specified. (os error 2)')).toBe(true)
    expect(isMissingSpikeFileError('系统找不到指定的路径。 (os error 3)')).toBe(true)
  })

  it('不吞掉权限和磁盘错误', () => {
    expect(isMissingSpikeFileError('Access is denied. (os error 5)')).toBe(false)
    expect(isMissingSpikeFileError('There is not enough space on the disk. (os error 112)')).toBe(false)
  })
})
