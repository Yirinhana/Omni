import { describe, it, expect } from 'vitest'
import { selectAvailableToolNames, type ToolAvailabilityState } from './toolAvailability'

/**
 * A2-3：每轮把 52 个工具 schema 全量传出去，实测固定开销 17.1k token/轮。
 * 这里做**状态门控**而不是意图猜测——在当前状态下根本调不通的工具就不该出现在工具表里。
 * 比按关键词猜意图安全：不会因为她换个说法就丢掉真正需要的工具，
 * 而且顺带减少了她去调注定失败的工具。
 */

const base: ToolAvailabilityState = {
  hasBook: false,
  canStart: true,
  phase: 'idle',
  chapterCount: 0,
  libraryCount: 0,
  pipelineTaskCount: 0,
  hasSchedules: false
}
const sel = (s: Partial<ToolAvailabilityState>) => selectAvailableToolNames({ ...base, ...s })

describe('selectAvailableToolNames', () => {
  it('闲聊态（没书、藏本为空）显著少于全量', () => {
    const names = sel({})
    expect(names.length).toBeLessThan(35)
  })

  it('核心工具在任何状态都在', () => {
    for (const state of [{}, { hasBook: true, phase: 'writing-chapters' }, { libraryCount: 3 }]) {
      const names = sel(state as Partial<ToolAvailabilityState>)
      for (const must of ['present_options', 'update_plan', 'remember', 'navigate_view', 'web_search', 'set_approval_mode']) {
        expect(names, `${must} 在 ${JSON.stringify(state)} 下缺失`).toContain(must)
      }
    }
  })

  it('没书时不给管线操控与章节操作', () => {
    const names = sel({})
    for (const gone of ['pause_pipeline', 'resume_pipeline', 'cancel_pipeline', 'approve_canon',
      'approve_volume', 'inject_viewpoint', 'rewrite_chapter', 'undo_chapter', 'draw_chapter',
      'read_chapter', 'foreshadow_add', 'archive_book', 'package_book']) {
      expect(names).not.toContain(gone)
    }
  })

  it('没书时给 set_seed，有书在写时不给（防误开新书顶掉当前书）', () => {
    expect(sel({})).toContain('set_seed')
    expect(sel({ hasBook: true, canStart: false, phase: 'writing-chapters' })).not.toContain('set_seed')
  })

  it('有书在写时管线操控与伏笔台账都在', () => {
    const names = sel({ hasBook: true, canStart: false, phase: 'writing-chapters', chapterCount: 8 })
    for (const must of ['pause_pipeline', 'resume_pipeline', 'cancel_pipeline', 'inject_viewpoint',
      'foreshadow_add', 'foreshadow_payoff', 'read_chapter', 'rewrite_chapter', 'archive_book']) {
      expect(names).toContain(must)
    }
  })

  it('章节尚未产出时不给逐章操作', () => {
    const names = sel({ hasBook: true, canStart: false, phase: 'building-canon', chapterCount: 0 })
    for (const gone of ['read_chapter', 'rewrite_chapter', 'undo_chapter', 'draw_chapter']) {
      expect(names).not.toContain(gone)
    }
  })

  it('停靠相位才给对应的放行工具', () => {
    expect(sel({ hasBook: true, phase: 'awaiting-canon-review' })).toContain('approve_canon')
    expect(sel({ hasBook: true, phase: 'writing-chapters' })).not.toContain('approve_canon')

    expect(sel({ hasBook: true, phase: 'awaiting-arena-choice' })).toContain('choose_arena_direction')
    expect(sel({ hasBook: true, phase: 'writing-chapters' })).not.toContain('choose_arena_direction')

    expect(sel({ hasBook: true, phase: 'awaiting-agent-step' })).toContain('advance_pipeline')
  })

  it('藏本为空时不给删除/导出/改名/切书', () => {
    const names = sel({})
    for (const gone of ['delete_book', 'export_book', 'rename_book', 'switch_book']) {
      expect(names).not.toContain(gone)
    }
  })

  it('藏本非空时这些工具回来', () => {
    const names = sel({ libraryCount: 3 })
    for (const must of ['delete_book', 'export_book', 'rename_book']) {
      expect(names).toContain(must)
    }
    // switch_book 已移出藏本门控（审计 P2-3）：它要的是"有第二本书可切"，
    // 与"归档过几本"无关——见下面「工具门控的状态源」那组测试
    expect(names).not.toContain('switch_book')
  })

  it('没有定时任务时不给取消定时', () => {
    expect(sel({})).not.toContain('cancel_schedule')
    expect(sel({ hasSchedules: true })).toContain('cancel_schedule')
  })

  it('返回的名字互不重复', () => {
    const names = sel({ hasBook: true, canStart: false, phase: 'writing-chapters', chapterCount: 5, libraryCount: 2, hasSchedules: true })
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('工具门控的状态源（审计 P2-3）', () => {
  it('★ 切任务看的是在写的书数，不是藏本条目数', () => {
    // 两本都在写、一本都没归档时藏本是空的，但恰恰最需要切
    expect(sel({ libraryCount: 0, pipelineTaskCount: 2 })).toContain('switch_book')
    expect(sel({ libraryCount: 5, pipelineTaskCount: 1 })).not.toContain('switch_book')
  })

  it('只有一本书时不给切任务（切了也没处切）', () => {
    expect(sel({ pipelineTaskCount: 1 })).not.toContain('switch_book')
  })

  it('★ 有定时任务就该能取消（hasSchedules 曾被写死 false，工具永远不出现）', () => {
    expect(sel({ hasSchedules: true })).toContain('cancel_schedule')
    expect(sel({ hasSchedules: false })).not.toContain('cancel_schedule')
  })
})

