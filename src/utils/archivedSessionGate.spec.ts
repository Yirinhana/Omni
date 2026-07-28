import { describe, it, expect } from 'vitest'
import { isArchivedSession, allowedInArchivedSession } from './archivedSessionGate'

/**
 * 归档会话越权写别的书（2026-07-28 静态审计 P1 第三条）。
 *
 * 提示词里声称"归档会话只读"，但执行层没有这道闸——工具门控取的是**当前聚焦管线**，
 * 于是在一本已归档的书的会话里，"重写第 3 章"、记本书记忆、伏笔、派子代理读书，
 * 都可能落到**另一部正在创作的书**上。提示词不是闸，模型不听就没了。
 *
 * 这道闸必须在执行层、在所有工具的必经之路上，而且是确定性的白名单：
 * 归档会话只允许读 / 导出 / 删除 / 改名。
 */
describe('isArchivedSession', () => {
  it('会话绑的书就是当前在写的书 → 不是归档会话', () => {
    expect(isArchivedSession({ sessionBookId: 'book_a', liveBookId: 'book_a', hasLiveSeed: true })).toBe(false)
  })

  it('★ 会话绑的是另一本书 → 归档会话（越权就发生在这里）', () => {
    expect(isArchivedSession({ sessionBookId: 'book_旧', liveBookId: 'book_新', hasLiveSeed: true })).toBe(true)
  })

  it('管线里根本没有在写的书 → 绑了书的会话都算归档会话', () => {
    expect(isArchivedSession({ sessionBookId: 'book_a', liveBookId: null, hasLiveSeed: false })).toBe(true)
  })

  it('没绑书的杂谈会话不算归档会话（它本来就该能开新书）', () => {
    expect(isArchivedSession({ sessionBookId: null, liveBookId: 'book_a', hasLiveSeed: true })).toBe(false)
    expect(isArchivedSession({ sessionBookId: null, liveBookId: null, hasLiveSeed: false })).toBe(false)
  })

  it('有 seed 但 id 对不上，仍算归档会话（别拿"有书在写"糊弄过去）', () => {
    expect(isArchivedSession({ sessionBookId: 'book_旧', liveBookId: null, hasLiveSeed: true })).toBe(true)
  })
})

describe('allowedInArchivedSession', () => {
  it('读 / 导出 / 删除 / 改名 放行', () => {
    for (const tool of ['read_chapter', 'export_book', 'delete_book', 'rename_book']) {
      expect(allowedInArchivedSession(tool)).toBe(true)
    }
  })

  it('★ 一切写作类一律拦下——它们会落到正在写的那本书上', () => {
    for (const tool of ['rewrite_chapter', 'draw_chapter', 'undo_chapter', 'update_canon',
                        'author_setting', 'inject_viewpoint', 'set_seed', 'advance_pipeline',
                        'approve_canon', 'approve_volume', 'update_volume_outline']) {
      expect(allowedInArchivedSession(tool)).toBe(false)
    }
  })

  it('★ 记忆与伏笔也拦——它们同样按"当前书"落账', () => {
    for (const tool of ['remember', 'forget', 'foreshadow_add', 'foreshadow_payoff', 'foreshadow_drop']) {
      expect(allowedInArchivedSession(tool)).toBe(false)
    }
  })

  it('★ 子代理拦下——它会去读"当前书"而不是这个会话的书', () => {
    expect(allowedInArchivedSession('dispatch_subagent')).toBe(false)
  })

  it('管线操控一律拦（暂停/继续/停止的是另一本书）', () => {
    for (const tool of ['pause_pipeline', 'resume_pipeline', 'cancel_pipeline']) {
      expect(allowedInArchivedSession(tool)).toBe(false)
    }
  })

  it('纯查询与聊天不受影响', () => {
    for (const tool of ['list_tasks', 'web_search', 'navigate_view', 'update_plan']) {
      expect(allowedInArchivedSession(tool)).toBe(true)
    }
  })

  it('不认识的工具默认拦下（白名单制，宁可漏放不可漏拦）', () => {
    expect(allowedInArchivedSession('某个以后新加的写工具')).toBe(false)
  })
})
