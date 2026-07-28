// 工具表的状态门控（A2-3）。
//
// 每轮把 52 个工具 schema 全量传出去，实测固定开销 17.1k token/轮，砚秋每一轮都在烧。
// 这里按**当前状态**筛，而不是按关键词猜意图：在当前状态下根本调不通的工具
// （没书时的暂停管线、没章时的重写第 N 章、藏本为空时的删书）本来就不该出现在工具表里。
//
// 为什么不猜意图：猜错会让她"想调的工具不在表里"，是能力回退；
// 状态门控是确定性的，且顺带减少她去调注定失败的工具。

export interface ToolAvailabilityState {
  /** 当前工作台有书（seed 已定） */
  hasBook: boolean
  /** 可以开新书 */
  canStart: boolean
  phase: string
  /** 已成稿章数 */
  chapterCount: number
  /** 藏本书库条目数 */
  libraryCount: number
  /** books/ 下有管线状态的书数（不是藏本条目数）——切任务据此放行 */
  pipelineTaskCount: number
  /** 有已登记的定时任务 */
  hasSchedules: boolean
}

/** 任何状态都要在的：说话、立单、记忆、导航、查资料、切权限、派子代理、庐务配置。 */
const ALWAYS: readonly string[] = [
  'present_options', 'update_plan', 'remember', 'forget', 'switch_profile',
  'navigate_view', 'web_search', 'web_fetch', 'set_approval_mode',
  'add_skill', 'remove_skill', 'toggle_skill', 'propose_skill_revision',
  'import_style', 'import_skill', 'update_role_config',
  'dispatch_subagent', 'list_tasks', 'list_schedules', 'schedule_task',
  'kb_pull', 'reverse_import'
]

/** 有书才有意义的（管线操控 + 本书资产）。 */
const NEEDS_BOOK: readonly string[] = [
  'pause_pipeline', 'resume_pipeline', 'cancel_pipeline',
  'inject_viewpoint', 'remove_viewpoint',
  'update_canon', 'update_volume_outline', 'set_volume_review', 'set_chapter_review', 'set_chapter_outline_review',
  'foreshadow_add', 'foreshadow_payoff', 'foreshadow_drop',
  'archive_book', 'package_book', 'kb_push', 'author_setting'
]

/** 有成稿章节才有意义的逐章操作。 */
const NEEDS_CHAPTERS: readonly string[] = ['read_chapter', 'rewrite_chapter', 'undo_chapter', 'draw_chapter']

/** 藏本非空才有意义的。 */
const NEEDS_LIBRARY: readonly string[] = ['delete_book', 'export_book', 'rename_book']

/** 切任务要的是"有第二本书可切"，与藏本（已归档）条目数无关——
 *  两本都在写、一本都没归档时，藏本是空的，但恰恰最需要切。 */
const NEEDS_MULTIPLE_TASKS: readonly string[] = ['switch_book']

/** 停靠相位专用的放行工具：相位不对时调了也是错。 */
const PHASE_GATED: Record<string, readonly string[]> = {
  approve_canon: ['awaiting-canon-review'],
  approve_volume: ['awaiting-volume-review'],
  choose_arena_direction: ['awaiting-arena-choice'],
  advance_pipeline: ['awaiting-agent-step']
}

export function selectAvailableToolNames(state: ToolAvailabilityState): string[] {
  const names = new Set<string>(ALWAYS)

  // 开新书：只在真能开的时候给——有书在写时给它，等于给一把顶掉当前书的枪
  if (state.canStart) names.add('set_seed')

  if (state.hasBook) {
    for (const n of NEEDS_BOOK) names.add(n)
    if (state.chapterCount > 0) for (const n of NEEDS_CHAPTERS) names.add(n)
    for (const [tool, phases] of Object.entries(PHASE_GATED)) {
      if (phases.includes(state.phase)) names.add(tool)
    }
  }

  if (state.libraryCount > 0) for (const n of NEEDS_LIBRARY) names.add(n)
  if (state.pipelineTaskCount >= 2) for (const n of NEEDS_MULTIPLE_TASKS) names.add(n)
  if (state.hasSchedules) names.add('cancel_schedule')

  return [...names]
}
