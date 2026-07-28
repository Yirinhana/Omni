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

import {
  buildChapterDigest, selectRelevantChapters, buildAuditSourceText,
  deriveSideStoryTitle, summarizeSideStoryAudits, SIDE_STORY_TITLE_MAX_CHARS,
  type SideStorySourceChapter, type SideStoryChapterAudit
} from './sideStory'

describe('buildChapterDigest', () => {
  const chapter = (i: number, summary = `第${i}章发生的事`): SideStorySourceChapter =>
    ({ index: i, title: `标题${i}`, content: `正文${i}`.repeat(20), summary })

  it('没超上限时全给，一章一行', () => {
    const d = buildChapterDigest([chapter(1), chapter(2)], 6000)
    expect(d.split('\n')).toHaveLength(2)
    expect(d).toContain('第1章 标题1：第1章发生的事')
  })

  it('没有摘要时用正文开头顶上，不留空行', () => {
    const d = buildChapterDigest([{ index: 1, title: 'T', content: '甲乙丙丁', summary: '' }], 6000)
    expect(d).toBe('第1章 T：甲乙丙丁')
  })

  it('超上限：保头尾、略中段，且如实写出略掉多少章', () => {
    const many = Array.from({ length: 800 }, (_, i) => chapter(i + 1))
    const d = buildChapterDigest(many, 1000)
    expect(d.length).toBeLessThanOrEqual(1000)
    expect(d).toContain('第1章')
    expect(d).toContain('第800章')
    expect(d).toMatch(/中间 \d+ 章梗概从略/)
  })

  it('百万字长篇的梗概不会撑爆上下文（默认上限生效）', () => {
    const many = Array.from({ length: 800 }, (_, i) => chapter(i + 1, '这一章讲了很多事情'.repeat(6)))
    expect(buildChapterDigest(many).length).toBeLessThanOrEqual(6000)
  })

  it('空章列表返回空串，不炸', () => {
    expect(buildChapterDigest([], 100)).toBe('')
  })
})

describe('selectRelevantChapters / buildAuditSourceText', () => {
  const filler = (i: number): SideStorySourceChapter => ({
    index: i, title: `寻常一章${i}`, content: `街道上人来人往，日子照旧过着，没有什么特别的事情发生。`.repeat(12), summary: ''
  })
  const target: SideStorySourceChapter = {
    index: 7, title: '档案室', content: '老莫说那页纸已经烧掉了，灰都扬进了风里，再没人见过它。'.repeat(12), summary: ''
  }
  const chapters = [...Array.from({ length: 12 }, (_, i) => filler(i + 1)).filter(c => c.index !== 7), target]

  it('总量装得下时全给（不裁剪）', () => {
    const picked = selectRelevantChapters([filler(1), filler(2)], '老莫 那页纸', 100_000)
    expect(picked.map(c => c.index)).toEqual([1, 2])
  })

  it('装不下时按相关性挑：番外提到的人物/物件出现在哪章就挑哪章', () => {
    const picked = selectRelevantChapters(chapters, '老莫说那页纸已经烧掉了', 2000)
    expect(picked.map(c => c.index)).toContain(7)
  })

  it('挑出来的章按章号排序（喂给审计员的原文不能乱序）', () => {
    const picked = selectRelevantChapters(chapters, '老莫 那页纸 街道', 4000)
    expect(picked.map(c => c.index)).toEqual([...picked.map(c => c.index)].sort((a, b) => a - b))
  })

  it('总长受上限约束，且带章号章名', () => {
    const text = buildAuditSourceText(chapters, '老莫说那页纸已经烧掉了', 2000)
    expect(text.length).toBeLessThanOrEqual(2000)
    expect(text).toContain('第7章 档案室')
  })

  it('番外用词与正文毫不重合时也要给出原文，不返回空（宁可粗一点也别退化成没证据）', () => {
    const text = buildAuditSourceText(chapters, 'ABCDEFG', 2000)
    expect(text.length).toBeGreaterThan(0)
  })

  it('空正文返回空串', () => {
    expect(selectRelevantChapters([], '任意', 100)).toEqual([])
    expect(buildAuditSourceText([], '任意', 100)).toBe('')
  })
})

describe('deriveSideStoryTitle', () => {
  it('短方向原样当番外名', () => {
    expect(deriveSideStoryTitle('老铁的工牌')).toBe('老铁的工牌')
  })
  it('长方向截到上限加省略号（书架与导出前缀显示得下）', () => {
    const long = '老铁的工牌：十年前他从程野父亲的尸体上取下那块工牌，然后选择了沉默'
    const t = deriveSideStoryTitle(long)
    expect(t.length).toBe(SIDE_STORY_TITLE_MAX_CHARS + 1)
    expect(t.endsWith('…')).toBe(true)
  })
  it('空方向有兜底名，不产出空标题', () => {
    expect(deriveSideStoryTitle('   ')).toBe('未命名番外')
  })
})

describe('summarizeSideStoryAudits', () => {
  const audit = (over: Partial<SideStoryChapterAudit>): SideStoryChapterAudit =>
    ({ chapterIndex: 1, status: 'verified', issues: [], ...over })
  const issue = (severity: 'high' | 'medium' | 'low') =>
    ({ severity, problem: 'p', quoteA: '番外原句甲甲甲甲', quoteB: '正文原句乙乙乙乙' })

  it('数清高危/中/低与未能核验章数', () => {
    const s = summarizeSideStoryAudits([
      audit({ chapterIndex: 1, issues: [issue('high'), issue('low')] }),
      audit({ chapterIndex: 2, status: 'unverified', note: '引证对不上' }),
      audit({ chapterIndex: 3, issues: [issue('medium')] })
    ])
    expect(s).toEqual({ chapters: 3, verified: 2, unverified: 1, high: 1, medium: 1, low: 1 })
  })

  it('未能核验不算核验通过（两者必须分得开）', () => {
    const s = summarizeSideStoryAudits([audit({ status: 'unverified' })])
    expect(s.verified).toBe(0)
    expect(s.unverified).toBe(1)
  })

  it('没有留档时全零，不炸', () => {
    expect(summarizeSideStoryAudits()).toEqual({ chapters: 0, verified: 0, unverified: 0, high: 0, medium: 0, low: 0 })
  })
})

describe('番外条目带校雠读数', () => {
  const story = (audits?: SideStoryChapterAudit[]): SideStory => ({
    id: 'side_1', kind: 'fill', title: '老铁的工牌', direction: 'd', createdAt: 'T',
    chapters: [{ index: 1, title: 'c', content: 'x', summary: '', wordCount: 100 }],
    ...(audits ? { consistencyAudits: audits } : {})
  })

  it('有留档时把高危条数与未核验章数写进索引（列表要能一眼看见）', () => {
    const e = toSideStoryIndexEntry(story([
      { chapterIndex: 1, status: 'verified', issues: [{ severity: 'high', problem: 'p', quoteA: '甲甲甲甲甲甲甲甲', quoteB: '乙乙乙乙乙乙乙乙' }] },
      { chapterIndex: 2, status: 'unverified', issues: [] }
    ]))
    expect(e.highIssueCount).toBe(1)
    expect(e.unverifiedChapters).toBe(1)
  })

  it('没跑过校雠的旧番外不写这两个字段（不把"没记录"显示成"零问题"）', () => {
    const e = toSideStoryIndexEntry(story())
    expect(e.highIssueCount).toBeUndefined()
    expect(e.unverifiedChapters).toBeUndefined()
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
