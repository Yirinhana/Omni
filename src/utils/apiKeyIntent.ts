// API Key 的保存/删除意图判定。
//
// 2026-07-28 静态审计 P1 第一条：设置页会误删已存的 API Key。
// 原判断是 `if (输入框有内容 || 已存过 key)` 就调 storeApiKey(输入框内容)，
// 而 Rust 侧 write_keychain 把空字符串解释为**删除**。用户只改预算、密钥框空着
// 点一下保存，条件因"已存过"为真，传了空串，凭据就没了。
//
// 当时的注释写着「空字符串等于删除，也走」——把"输入框没填"和"用户想删"
// 当成了同一件事。这两件事必须分开：
// **保存只负责写入，删除是独立且需要明确确认的动作。**
//
// 判定抽成纯函数，四种情形（未改/新增/替换/删除）都能单测钉死。

export type ApiKeyIntent = 'save' | 'delete'

export interface ApiKeyChangePlan {
  action: 'write' | 'delete' | 'skip'
  /** action==='write' 时要写入的值（已剪掉两端空白） */
  value?: string
  /** action==='skip' 时的人话原因，供界面提示 */
  reason?: string
}

export function planApiKeyChange(input: {
  input: string
  hasStored: boolean
  intent: ApiKeyIntent
}): ApiKeyChangePlan {
  const value = (input.input || '').trim()

  if (input.intent === 'delete') {
    return input.hasStored
      ? { action: 'delete' }
      : { action: 'skip', reason: '凭据管理器里没有这个 key，无事可删' }
  }

  // 保存意图下**永远不会**产出删除：空输入只意味着"这次没改它"
  if (!value) {
    return {
      action: 'skip',
      reason: input.hasStored ? '密钥框留空＝这次不改它，已存的凭据保留' : '没有填写，未保存'
    }
  }
  return { action: 'write', value }
}
