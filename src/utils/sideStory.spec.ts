import { describe, it, expect } from 'vitest'
import { coerceSideStoryCandidates } from './sideStory'

describe('coerceSideStoryCandidates', () => {
  const good = {
    candidates: [
      { name: '老铁的工牌', premise: '十年前他从程野父亲尸体上取下工牌', hook: '他选择了沉默', readerFeel: '心疼' },
      { name: '锈姬的三年', premise: '信仰崩塌后她怎么活下来', hook: '她把神像熔了打成工具', readerFeel: '唏嘘' },
      { name: '五年后的机械城', premise: '齿轮停转那一分钟城里人在想什么', hook: '没人记得程野的名字', readerFeel: '怅然' }
    ],
    recommended: 1
  }

  it('三个候选加推荐下标，原样收下', () => {
    const r = coerceSideStoryCandidates(good)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.recommended).toBe(1)
    expect(r?.candidates[0].name).toBe('老铁的工牌')
  })

  it('多给的候选截到 3 个（模型爱多写）', () => {
    const four = { ...good, candidates: [...good.candidates, { name: '四', premise: 'p', hook: 'h', readerFeel: 'f' }] }
    expect(coerceSideStoryCandidates(four)?.candidates).toHaveLength(3)
  })

  it('不足 3 个 → null，让调用方重试而不是凑数', () => {
    expect(coerceSideStoryCandidates({ candidates: good.candidates.slice(0, 2), recommended: 0 })).toBeNull()
  })

  it('缺 name 或 premise 的候选算废，整份判 null', () => {
    const bad = { ...good, candidates: [{ ...good.candidates[0], name: '' }, good.candidates[1], good.candidates[2]] }
    expect(coerceSideStoryCandidates(bad)).toBeNull()
  })

  it('推荐下标越界 → 落回 0，不因为一个数字废掉整份候选', () => {
    expect(coerceSideStoryCandidates({ ...good, recommended: 7 })?.recommended).toBe(0)
    expect(coerceSideStoryCandidates({ ...good, recommended: -1 })?.recommended).toBe(0)
  })

  it('结构完全不对 → null', () => {
    expect(coerceSideStoryCandidates(null)).toBeNull()
    expect(coerceSideStoryCandidates('这不是 JSON')).toBeNull()
    expect(coerceSideStoryCandidates({ candidates: '不是数组' })).toBeNull()
  })

  it('hook / readerFeel 缺失可容忍（它们是锦上添花，不是主键）', () => {
    const thin = {
      candidates: good.candidates.map(c => ({ name: c.name, premise: c.premise })),
      recommended: 0
    }
    const r = coerceSideStoryCandidates(thin)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.candidates[0].hook).toBe('')
  })
})

import { buildSideStoryConstraints } from './sideStory'

describe('buildSideStoryConstraints', () => {
  it('补白：正文全部事实锁死', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).toContain('不得与正文任何既成事实冲突')
    expect(c).toContain('人物生死')
    expect(c).toContain('只能补正文没写的')
  })

  it('if 线：分歧点之前锁死，分歧之后必须付代价', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).toContain('B6')
    expect(c).toContain('一字不改')
    expect(c).toContain('代价')
  })

  it('if 线的约束**不得**包含"全书事实不可动"——那会把分歧本身判成违规', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).not.toContain('不得与正文任何既成事实冲突')
  })

  it('补白的约束不提分歧点（它没有分歧点）', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).not.toContain('分歧')
  })

  it('两种形态都锁死谜底与世界规则（变的是选择与结局，不是世界怎么运转）', () => {
    for (const kind of ['fill', 'ifline'] as const) {
      expect(buildSideStoryConstraints(kind, { divergeSegmentId: 'B6' })).toContain('世界的运行规则')
    }
  })

  it('if 线缺 divergeSegmentId 时用"最后一段"兜底，不产出空洞的 undefined', () => {
    const c = buildSideStoryConstraints('ifline')
    expect(c).not.toContain('undefined')
    expect(c).toContain('最后一段')
  })
})

import {
  clampSideStoryChapters, toSideStoryIndexEntry, upsertSideStoryEntry,
  SIDE_STORY_MIN_CHAPTERS, SIDE_STORY_MAX_CHAPTERS, type SideStory
} from './sideStory'

describe('clampSideStoryChapters', () => {
  it('硬限 2-3 章：4 章截到 3', () => {
    expect(clampSideStoryChapters(['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c'])
  })
  it('2 章和 3 章都原样放行', () => {
    expect(clampSideStoryChapters(['a', 'b'])).toEqual(['a', 'b'])
    expect(clampSideStoryChapters(['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
  })
  it('只有 1 章 → null（让调用方重出章纲，而不是硬凑一章）', () => {
    expect(clampSideStoryChapters(['a'])).toBeNull()
    expect(clampSideStoryChapters([])).toBeNull()
  })
  it('上下限对外可见，界面与 prompt 用同一组常量', () => {
    expect(SIDE_STORY_MIN_CHAPTERS).toBe(2)
    expect(SIDE_STORY_MAX_CHAPTERS).toBe(3)
  })
})

describe('番外条目', () => {
  const story = (over: Partial<SideStory> = {}): SideStory => ({
    id: 'side_1', kind: 'fill', title: '老铁的工牌', direction: '写他取工牌那夜',
    createdAt: '2026-07-28T00:00:00.000Z',
    chapters: [
      { index: 1, title: '工牌', content: '正文一', summary: '', wordCount: 2100 },
      { index: 2, title: '沉默', content: '正文二', summary: '', wordCount: 2000 }
    ],
    ...over
  })

  it('索引条目带章数与总字数（书架上要显示）', () => {
    const e = toSideStoryIndexEntry(story())
    expect(e).toEqual({
      id: 'side_1', title: '老铁的工牌', kind: 'fill',
      chapterCount: 2, totalWords: 4100, createdAt: '2026-07-28T00:00:00.000Z'
    })
  })

  it('同一本书多个番外并存，互不覆盖', () => {
    const a = toSideStoryIndexEntry(story())
    const b = toSideStoryIndexEntry(story({ id: 'side_2', title: '锈姬的三年', kind: 'ifline' }))
    const list = upsertSideStoryEntry(upsertSideStoryEntry([], a), b)
    expect(list.map(x => x.id)).toEqual(['side_1', 'side_2'])
  })

  it('同 id 重跑覆盖同一条，不追加重复项', () => {
    const a = toSideStoryIndexEntry(story())
    const again = toSideStoryIndexEntry(story({ title: '老铁的工牌（重写）' }))
    const list = upsertSideStoryEntry(upsertSideStoryEntry([], a), again)
    expect(list).toHaveLength(1)
    expect(list[0].title).toBe('老铁的工牌（重写）')
  })

  it('不改原数组（调用方常把它当只读的藏本索引）', () => {
    const original: ReturnType<typeof toSideStoryIndexEntry>[] = []
    upsertSideStoryEntry(original, toSideStoryIndexEntry(story()))
    expect(original).toHaveLength(0)
  })
})

import { buildExportBook } from './sideStory'

describe('buildExportBook', () => {
  const main = {
    title: '齿轮少年',
    chapters: [
      { title: '拾荒少年', content: '正文第一章' },
      { title: '齿轮', content: '正文第二章' }
    ]
  }
  const side: SideStory = {
    id: 'side_1', kind: 'fill', title: '老铁的工牌', direction: 'd',
    createdAt: '2026-07-28T00:00:00.000Z',
    chapters: [
      { index: 1, title: '工牌', content: '番外第一章', summary: '', wordCount: 10 },
      { index: 2, title: '沉默', content: '番外第二章', summary: '', wordCount: 10 }
    ]
  }

  it('只导正文', () => {
    const b = buildExportBook(main, [side], 'main')
    expect(b.chapters.map(c => c.title)).toEqual(['拾荒少年', '齿轮'])
  })

  it('只导番外，章标题带「番外·<番外名>」前缀', () => {
    const b = buildExportBook(main, [side], 'side')
    expect(b.chapters.map(c => c.title)).toEqual(['番外·老铁的工牌 工牌', '番外·老铁的工牌 沉默'])
  })

  it('正文＋番外：番外接在正文之后，章序不乱', () => {
    const b = buildExportBook(main, [side], 'both')
    expect(b.chapters.map(c => c.content)).toEqual(['正文第一章', '正文第二章', '番外第一章', '番外第二章'])
  })

  it('多个番外按给定顺序依次追加', () => {
    const second: SideStory = {
      ...side, id: 'side_2', title: '锈姬的三年', kind: 'ifline',
      chapters: [{ index: 1, title: '熔炉', content: '第二篇番外', summary: '', wordCount: 10 }]
    }
    const b = buildExportBook(main, [side, second], 'both')
    expect(b.chapters).toHaveLength(5)
    expect(b.chapters[4].title).toBe('番外·锈姬的三年 熔炉')
  })

  it('书名始终用母书名（番外是同一本书的更新，不是新书）', () => {
    expect(buildExportBook(main, [side], 'side').title).toBe('齿轮少年')
  })

  it('没有番外时 side 范围返回空章列表，不炸也不冒充正文', () => {
    const b = buildExportBook(main, [], 'side')
    expect(b.chapters).toEqual([])
    expect(b.title).toBe('齿轮少年')
  })
})
