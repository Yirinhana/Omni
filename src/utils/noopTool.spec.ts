import { describe, it, expect } from 'vitest'
import { describeNoopModeSwitch } from './noopTool'

/**
 * v54 双书并发实测挖出的真 bug（与"重复落种"同源）：
 *
 *   14:55:27 切换为完全访问
 *   14:55:29 切换为完全访问     ← 模式本来就是 auto，这是一次无操作
 *   14:55:31 「小女子在同一件事上打转了三次，先停笔」← 自旋熔断
 *
 * 她连调三次 set_approval_mode，熔断在她落种之前就把她停了，整条开书链断在这里。
 *
 * 根因不在熔断（熔断做得对），在于**无操作的工具返回了成功**：
 * "已切换为完全访问"读起来像有进展，她就以为这一步没生效、再调一次。
 * 无操作必须如实说"本来就是"，并把她推回正事。
 */
describe('describeNoopModeSwitch', () => {
  it('模式没变时明说"本来就是"，不冒充切换成功', () => {
    const msg = describeNoopModeSwitch('auto')
    expect(msg).toContain('本来就是')
    expect(msg).not.toContain('已切换')
  })

  it('提醒她别再切、去办正事（不然她还会重来一次）', () => {
    expect(describeNoopModeSwitch('auto')).toMatch(/不必再切|无需再切|接着办|继续办/)
  })

  it('三种模式都有对应说法', () => {
    for (const mode of ['auto', 'step', 'discuss'] as const) {
      const msg = describeNoopModeSwitch(mode)
      expect(msg.length).toBeGreaterThan(8)
      expect(msg).toContain('本来就是')
    }
  })

  it('模式名说人话，不吐英文字段（公子明令不许说英文字段名）', () => {
    expect(describeNoopModeSwitch('auto')).toContain('完全访问')
    expect(describeNoopModeSwitch('step')).toContain('逐步审批')
    expect(describeNoopModeSwitch('discuss')).toContain('只读讨论')
    for (const mode of ['auto', 'step', 'discuss'] as const) {
      expect(describeNoopModeSwitch(mode)).not.toMatch(/auto|step|discuss/)
    }
  })
})
