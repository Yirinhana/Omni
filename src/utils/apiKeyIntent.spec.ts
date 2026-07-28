import { describe, it, expect } from 'vitest'
import { planApiKeyChange } from './apiKeyIntent'

/**
 * 设置页会误删已存的 API Key（2026-07-28 静态审计 P1 第一条）。
 *
 * 原来的判断是 `if (输入框有内容 || 已存过 key)` 就调 storeApiKey(输入框内容)，
 * 而 Rust 侧 `write_keychain` 把空字符串解释为**删除**。于是：
 * 用户只改了预算、密钥框空着点保存 → 条件因"已存过"而为真 → 传空串 → 凭据被删。
 *
 * 代码注释当时写的是「空字符串等于删除，也走」——把"输入框没填"和"用户想删"
 * 当成了同一件事。这两件事必须分开：
 * **保存只负责写入，删除是独立且需要明确确认的动作。**
 */
describe('planApiKeyChange', () => {
  describe('保存意图', () => {
    it('★ 没填 + 已存过 → 什么都不做（这就是误删的那条路）', () => {
      const r = planApiKeyChange({ input: '', hasStored: true, intent: 'save' })
      expect(r.action).toBe('skip')
      expect(r.reason).toContain('保留')
    })

    it('没填 + 没存过 → 什么都不做', () => {
      expect(planApiKeyChange({ input: '', hasStored: false, intent: 'save' }).action).toBe('skip')
    })

    it('填了 + 没存过 → 新增', () => {
      const r = planApiKeyChange({ input: 'sk-新钥匙', hasStored: false, intent: 'save' })
      expect(r).toMatchObject({ action: 'write', value: 'sk-新钥匙' })
    })

    it('填了 + 已存过 → 替换', () => {
      const r = planApiKeyChange({ input: 'sk-换一把', hasStored: true, intent: 'save' })
      expect(r).toMatchObject({ action: 'write', value: 'sk-换一把' })
    })

    it('只敲了空格不算填（手滑不该触发任何写入）', () => {
      expect(planApiKeyChange({ input: '   ', hasStored: true, intent: 'save' }).action).toBe('skip')
    })

    it('写入时两端空白要剪掉（粘贴常带换行）', () => {
      const r = planApiKeyChange({ input: '  sk-带空白\n', hasStored: false, intent: 'save' })
      expect(r).toMatchObject({ action: 'write', value: 'sk-带空白' })
    })

    it('保存意图永远不会产出 delete —— 删除只能由删除意图发起', () => {
      for (const input of ['', '   ', 'sk-有值']) {
        for (const hasStored of [true, false]) {
          expect(planApiKeyChange({ input, hasStored, intent: 'save' }).action).not.toBe('delete')
        }
      }
    })
  })

  describe('删除意图', () => {
    it('已存过 → 删除', () => {
      expect(planApiKeyChange({ input: '', hasStored: true, intent: 'delete' }).action).toBe('delete')
    })

    it('没存过 → 无事可删', () => {
      expect(planApiKeyChange({ input: '', hasStored: false, intent: 'delete' }).action).toBe('skip')
    })

    it('删除不理会输入框里剩的内容', () => {
      expect(planApiKeyChange({ input: 'sk-还没保存的', hasStored: true, intent: 'delete' }).action).toBe('delete')
    })
  })
})
