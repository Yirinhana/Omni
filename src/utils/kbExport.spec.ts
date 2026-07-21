// kbExport 纯函数测试：sanitize 边界 + 各 markdown builder 的结构。
import { describe, it, expect } from 'vitest'
import {
  sanitizeDirName,
  bookDirName,
  chapterFileName,
  buildBookMarkdown,
  buildCharterMarkdown,
  buildCanonMarkdown,
  buildOutlineMarkdown,
  buildChapterMarkdown
} from './kbExport'
import type { AutoNovelSeed, AutoNovelState, AutoNovelChapter, AutoOutline, LongVolume } from '@/composables/useAutoNovel'
import { createEmptyCanon, type StoryCanon } from '@/utils/storyCanon'

const seed: AutoNovelSeed = {
  seedSentence: '少年捡到了一把会说话的剑，从此踏上寻母之路',
  title: '会说话的剑',
  genre: '东方玄幻',
  tone: '热血',
  themes: ['无cp', '独狼'],
  targetChapters: 120,
  targetWordsPerChapter: 2500,
  marketStyle: 'tomato'
}

function makeState(overrides: Partial<AutoNovelState> = {}): AutoNovelState {
  return {
    phase: 'writing-chapters',
    progress: 0,
    currentChapter: 2,
    totalChapters: 120,
    startedAt: '2026-07-20',
    seed,
    outline: null,
    chapters: [],
    errors: [],
    lastLogLines: [],
    costEstimate: 0,
    chapterDurationsMs: [],
    autoBuildBible: true,
    retriesPerChapter: 3,
    mode: 'short',
    volumes: [],
    currentVolumeIndex: 0,
    worldState: null,
    canon: null,
    canonStatus: {},
    canonActions: [],
    viewpoints: [],
    reviewCanon: false,
    approvalMode: 'step',
    volumeReview: true,
    chapterReview: false,
    driver: 'agent',
    ...overrides
  } as AutoNovelState
}

describe('sanitizeDirName', () => {
  it('去除 Windows 非法字符并折叠空白', () => {
    expect(sanitizeDirName('冥渊/幽舫:第*二部?')).toBe('冥渊 幽舫 第 二部')
    expect(sanitizeDirName('a<b>c|d')).toBe('a b c d')
  })

  it('去首尾点与空格，空结果回退"未命名"', () => {
    expect(sanitizeDirName('  ..幽灵船..  ')).toBe('幽灵船')
    expect(sanitizeDirName('')).toBe('未命名')
    expect(sanitizeDirName('***')).toBe('未命名')
    expect(sanitizeDirName('   ')).toBe('未命名')
  })

  it('限长 40 字符（按字符数不是字节）', () => {
    const long = '书'.repeat(60)
    expect(sanitizeDirName(long)).toBe('书'.repeat(40))
  })

  it('去除控制字符', () => {
    expect(sanitizeDirName('第三章')).toBe('第 三章')
  })
})

describe('bookDirName', () => {
  it('优先大纲书名，其次种子书名', () => {
    expect(bookDirName(makeState({ outline: { title: '正式书名' } as AutoOutline }))).toBe('正式书名')
    expect(bookDirName(makeState())).toBe('会说话的剑')
  })

  it('书名未定名时回退种子原句前 12 字', () => {
    const noTitle: AutoNovelSeed = { ...seed, title: undefined }
    expect(bookDirName(makeState({ seed: noTitle }))).toBe('少年捡到了一把会说话的剑')
  })

  it('回退结果同样过 sanitize', () => {
    const weird: AutoNovelSeed = { ...seed, title: undefined, seedSentence: 'a/b:c?d e f g h i j k l m n o' }
    const dir = bookDirName(makeState({ seed: weird }))
    expect(dir).not.toMatch(/[<>:"/\\|?*]/)
  })
})

describe('chapterFileName', () => {
  it('0 起始 index → 4 位章号', () => {
    expect(chapterFileName({ index: 0 })).toBe('ch-0001.md')
    expect(chapterFileName({ index: 41 })).toBe('ch-0042.md')
    expect(chapterFileName({ index: 1234 })).toBe('ch-1235.md')
  })
})

describe('buildBookMarkdown', () => {
  it('包含书籍卡全部字段与当前进度', () => {
    const state = makeState({ chapters: [{}, {}] as AutoNovelChapter[] })
    const md = buildBookMarkdown(seed, state)
    expect(md).toContain('# 《会说话的剑》书籍卡')
    expect(md).toContain('- 题材：东方玄幻')
    expect(md).toContain('- 章数目标：120')
    expect(md).toContain('- 每章字数：2500')
    expect(md).toContain('- 风格档：番茄爆款')
    expect(md).toContain('- 状态：连载中')
    expect(md).toContain('- 当前进度：已写 2 / 120 章')
  })

  it('完本书状态为已完成', () => {
    const md = buildBookMarkdown(seed, makeState({ phase: 'completed' }))
    expect(md).toContain('- 状态：已完成')
  })
})

describe('buildCharterMarkdown', () => {
  it('种子原句 + 硬性标签 + 市场档', () => {
    const md = buildCharterMarkdown(seed)
    expect(md).toContain('# 创作宪章')
    expect(md).toContain('少年捡到了一把会说话的剑，从此踏上寻母之路')
    expect(md).toContain('- 热血')
    expect(md).toContain('- 无cp')
    expect(md).toContain('- 独狼')
    expect(md).toContain('番茄爆款')
  })

  it('无标签时占位（无）', () => {
    const md = buildCharterMarkdown({ ...seed, tone: '', themes: [] })
    expect(md).toContain('- （无）')
  })
})

describe('buildCanonMarkdown', () => {
  it('角色卡/动机/谜底/结局走向齐全', () => {
    const canon: StoryCanon = {
      ...createEmptyCanon(),
      protagonist: '林砚',
      endingDirection: '他放下剑，成为守墓人',
      mysteries: [{ question: '剑从何而来', answer: '母亲所铸', revealBy: '第 90 章' }],
      villainPlan: { who: '国师', truePlan: '血祭全城', publicCover: '祈雨大典' },
      cards: [{
        name: '林砚',
        aliases: ['阿砚'],
        role: 'major',
        gender: '男',
        race: undefined,
        appearance: '独臂',
        background: '铸剑村遗孤',
        attributes: { 境界: '炼气三层' },
        personality: '沉默',
        speechStyle: '短句',
        relationships: [{ who: '剑灵', as: '亦师亦友' }],
        motivation: { core: '寻母', root: '幼年失散', throughLine: '追查旧案', redLine: '不杀无辜', evolution: '学会信任' },
        secret: '剑中有母亲残魂'
      }]
    }
    const md = buildCanonMarkdown(canon)
    expect(md).toContain('# 故事圣经')
    expect(md).toContain('主角：林砚')
    expect(md).toContain('### 林砚（别名：阿砚）')
    expect(md).toContain('- 定位：主要角色')
    expect(md).toContain('- 境界：炼气三层')
    expect(md).toContain('- 剑灵：亦师亦友')
    expect(md).toContain('- 核心：寻母')
    expect(md).toContain('- 底线：不杀无辜')
    expect(md).toContain('- 秘密：剑中有母亲残魂')
    expect(md).toContain('## 反派计划')
    expect(md).toContain('- 真实图谋：血祭全城')
    expect(md).toContain('## 核心谜底')
    expect(md).toContain('- 剑从何而来 → 母亲所铸（揭示：第 90 章）')
    expect(md).toContain('## 结局走向')
    expect(md).toContain('他放下剑，成为守墓人')
  })

  it('空 canon 只有标题，不出空节', () => {
    const md = buildCanonMarkdown(createEmptyCanon())
    expect(md.trim()).toBe('# 故事圣经')
    expect(md).not.toContain('## 角色卡')
    expect(md).not.toContain('## 结局走向')
  })
})

describe('buildOutlineMarkdown', () => {
  const acts: AutoOutline = {
    title: '会说话的剑',
    premise: '少年与剑寻母',
    power_system: '剑修九境',
    acts: [{
      title: '第一幕 出山',
      summary: '少年离乡',
      chapters: [{ number: 1, title: '剑鸣', summary: '捡剑', hook: '剑说话了', cool_point: '一剑断江' }]
    }]
  }

  it('短篇：acts 结构', () => {
    const md = buildOutlineMarkdown(acts, [])
    expect(md).toContain('# 《会说话的剑》大纲')
    expect(md).toContain('少年与剑寻母')
    expect(md).toContain('力量体系：剑修九境')
    expect(md).toContain('## 第一幕 出山')
    expect(md).toContain('第 1 章《剑鸣》')
    expect(md).toContain('爽点：一剑断江')
    expect(md).toContain('钩子：剑说话了')
  })

  it('长篇：volumes 优先于 acts', () => {
    const volumes: LongVolume[] = [{
      number: 1,
      title: '焚书者之秘',
      chapters_target: 40,
      opening: '开局',
      midpoint: '中段',
      climax: '高潮',
      hook_to_next: '卷尾钩子',
      key_characters: ['林砚'],
      key_conflicts: ['正邪之争']
    }]
    const md = buildOutlineMarkdown(acts, volumes)
    expect(md).toContain('# 《会说话的剑》卷纲')
    expect(md).toContain('## 第 1 卷《焚书者之秘》（40 章）')
    expect(md).toContain('- 开局：开局')
    expect(md).toContain('- 卷尾钩子：卷尾钩子')
    expect(md).toContain('- 关键人物：林砚')
    expect(md).not.toContain('## 第一幕 出山')
  })
})

describe('buildChapterMarkdown', () => {
  it('frontmatter（章节号/标题/字数/成稿时间）+ 正文', () => {
    const ch: AutoNovelChapter = {
      index: 0,
      title: '剑鸣之夜',
      content: '夜色如墨。\n\n剑在鞘中低鸣。',
      summary: '',
      wordCount: 2345,
      writtenAt: '2026-07-20T10:00:00.000Z'
    }
    const md = buildChapterMarkdown(ch)
    expect(md.startsWith('---\n')).toBe(true)
    expect(md).toContain('chapter: 1')
    expect(md).toContain('title: "剑鸣之夜"')
    expect(md).toContain('wordCount: 2345')
    expect(md).toContain('writtenAt: "2026-07-20T10:00:00.000Z"')
    expect(md).toContain('---\n\n夜色如墨。\n\n剑在鞘中低鸣。')
  })

  it('wordCount 缺省按正文长度计；标题引号转义防 YAML 断裂', () => {
    const ch: AutoNovelChapter = {
      index: 4,
      title: '他说"不住"',
      content: '正文内容',
      summary: '',
      wordCount: 0,
      writtenAt: ''
    }
    const md = buildChapterMarkdown(ch)
    expect(md).toContain('wordCount: 4')
    expect(md).toContain("title: \"他说'不住'\"")
  })
})
