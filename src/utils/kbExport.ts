// src/utils/kbExport.ts
// 把"当前这本书"导出成规范 markdown 树，写进共享工作区的 git 镜像目录 kb_repo/。
// 目录规范见 docs/superpowers/specs/2026-07-18-novel-kb-format.md §六（2026-07-18 用户拍板）：
//   kb_repo/style/{profile.md, exemplars.md}        跨书共享文风
//   kb_repo/novel/<书名>/{book,charter,setting,canon,outline}.md + chapters/ch-XXXX.md
//
// 通用化铁律：目录结构是规范，书数据全部来自运行时状态与工作区文件，不写死任何样书内容。
// 纯函数（sanitizeDirName / buildXxxMarkdown / bookDirName）不碰 IO，配 kbExport.spec.ts。

import { readSharedFile, writeSharedFile, loadFactoryConfig } from '@/api/ipc'
import { normalizeStudioBible, formatStudioBibleForPrompt } from '@/utils/novelStudioArchitecture'
import type { StoryCanon } from '@/utils/storyCanon'
import type {
  AutoNovelChapter,
  AutoNovelSeed,
  AutoNovelState,
  AutoOutline,
  LongVolume
} from '@/composables/useAutoNovel'

const BOOK_DIR_MAX_CHARS = 40
const SEED_FALLBACK_CHARS = 12

/** 书名 → 文件系统安全目录名：去非法字符、折叠空白、去首尾点、限长。空结果回退"未命名"。 */
export function sanitizeDirName(title: string): string {
  const cleaned = (title || '')
    // Windows 非法字符 + 控制字符
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // 首尾点与空格（Windows 目录名不允许以点/空格结尾）
    .replace(/^[. ]+|[. ]+$/g, '')
  const clipped = Array.from(cleaned).slice(0, BOOK_DIR_MAX_CHARS).join('').replace(/[. ]+$/g, '')
  return clipped || '未命名'
}

/** 书名未定名时回退种子原句前 12 字。 */
export function bookDirName(state: Pick<AutoNovelState, 'seed' | 'outline'>): string {
  const raw = state.outline?.title?.trim()
    || state.seed?.title?.trim()
    || Array.from(state.seed?.seedSentence || '').slice(0, SEED_FALLBACK_CHARS).join('')
  return sanitizeDirName(raw)
}

/** 章号 → 文件名：ch-0001.md（index 为 0 起始）。 */
export function chapterFileName(chapter: Pick<AutoNovelChapter, 'index'>): string {
  return `ch-${String(chapter.index + 1).padStart(4, '0')}.md`
}

function marketStyleText(style?: string): string {
  switch (style) {
    case 'general': return '通用网文'
    case 'free': return '自由发挥'
    default: return '番茄爆款'
  }
}

function phaseText(state: AutoNovelState): string {
  if (state.phase === 'completed') return '已完成'
  if (state.phase === 'error' || state.phase === 'insufficient-balance') return '出错待处理'
  if (state.phase === 'idle') return '未开写'
  return '连载中'
}

function bookTitle(seed: AutoNovelSeed, state: AutoNovelState): string {
  return state.outline?.title?.trim() || seed.title?.trim() || '未定名'
}

/** book.md：书籍卡（书名/题材/章数目标/每章字数/风格档/状态/当前进度）。 */
export function buildBookMarkdown(seed: AutoNovelSeed, state: AutoNovelState): string {
  const title = bookTitle(seed, state)
  const total = state.totalChapters || seed.targetChapters
  return [
    `# 《${title}》书籍卡`,
    '',
    `- 书名：${title}`,
    `- 题材：${seed.genre}`,
    `- 章数目标：${seed.targetChapters}`,
    `- 每章字数：${seed.targetWordsPerChapter}`,
    `- 风格档：${marketStyleText(seed.marketStyle)}`,
    `- 状态：${phaseText(state)}`,
    `- 当前进度：已写 ${state.chapters.length} / ${total} 章`,
    ''
  ].join('\n')
}

/** charter.md：创作宪章（种子原句 + 硬性标签 + 市场档）。 */
export function buildCharterMarkdown(seed: AutoNovelSeed): string {
  const tags = [seed.tone, ...(seed.themes || [])].map(t => (t || '').trim()).filter(Boolean)
  const lines = [
    '# 创作宪章',
    '',
    '## 种子原句',
    '',
    seed.seedSentence,
    '',
    '## 硬性标签',
    '',
    ...(tags.length ? tags.map(t => `- ${t}`) : ['- （无）']),
    '',
    '## 市场档',
    '',
    marketStyleText(seed.marketStyle),
    ''
  ]
  return lines.join('\n')
}

/** canon.md：story_canon 的角色卡 / 动机 / 结局走向 转 markdown。 */
export function buildCanonMarkdown(canon: StoryCanon): string {
  const out: string[] = ['# 故事圣经', '']
  if (canon.protagonist) out.push(`主角：${canon.protagonist}`, '')

  if (canon.cards.length) {
    out.push('## 角色卡', '')
    for (const card of canon.cards) {
      const alias = card.aliases?.length ? `（别名：${card.aliases.join('、')}）` : ''
      out.push(`### ${card.name}${alias}`, '')
      out.push(`- 定位：${card.role === 'major' ? '主要角色' : '次要角色'}`)
      if (card.gender) out.push(`- 性别：${card.gender}`)
      if (card.race) out.push(`- 种族：${card.race}`)
      if (card.appearance) out.push(`- 外貌：${card.appearance}`)
      if (card.background) out.push(`- 背景：${card.background}`)
      if (card.personality) out.push(`- 性格：${card.personality}`)
      if (card.speechStyle) out.push(`- 声口：${card.speechStyle}`)
      for (const [k, v] of Object.entries(card.attributes || {})) {
        if (v) out.push(`- ${k}：${v}`)
      }
      if (card.relationships?.length) {
        out.push('- 关系：')
        for (const r of card.relationships) out.push(`  - ${r.who}：${r.as}`)
      }
      const m = card.motivation
      if (m && (m.core || m.root || m.throughLine || m.redLine || m.evolution)) {
        out.push('- 动机：')
        if (m.core) out.push(`  - 核心：${m.core}`)
        if (m.root) out.push(`  - 根源：${m.root}`)
        if (m.throughLine) out.push(`  - 贯穿：${m.throughLine}`)
        if (m.redLine) out.push(`  - 底线：${m.redLine}`)
        if (m.evolution) out.push(`  - 可转变：${m.evolution}`)
      }
      if (card.secret) out.push(`- 秘密：${card.secret}`)
      out.push('')
    }
  }

  if (canon.villainPlan && (canon.villainPlan.who || canon.villainPlan.truePlan)) {
    out.push('## 反派计划', '')
    if (canon.villainPlan.who) out.push(`- 反派：${canon.villainPlan.who}`)
    if (canon.villainPlan.truePlan) out.push(`- 真实图谋：${canon.villainPlan.truePlan}`)
    if (canon.villainPlan.publicCover) out.push(`- 表面幌子：${canon.villainPlan.publicCover}`)
    out.push('')
  }

  if (canon.mysteries?.length) {
    out.push('## 核心谜底', '')
    for (const mys of canon.mysteries) {
      const reveal = mys.revealBy ? `（揭示：${mys.revealBy}）` : ''
      out.push(`- ${mys.question} → ${mys.answer}${reveal}`)
    }
    out.push('')
  }

  if (canon.endingDirection) {
    out.push('## 结局走向', '', canon.endingDirection, '')
  }
  return out.join('\n')
}

/** outline.md：长篇卷纲（volumes 非空优先）或短篇大纲（acts）转 markdown。 */
export function buildOutlineMarkdown(outline: AutoOutline | null, volumes: LongVolume[]): string {
  const out: string[] = []
  if (volumes.length) {
    out.push(`# 《${outline?.title || '未定名'}》卷纲`, '')
    if (outline?.premise) out.push(outline.premise, '')
    for (const v of volumes) {
      out.push(`## 第 ${v.number} 卷《${v.title}》（${v.chapters_target} 章）`, '')
      if (v.opening) out.push(`- 开局：${v.opening}`)
      if (v.midpoint) out.push(`- 中段：${v.midpoint}`)
      if (v.climax) out.push(`- 高潮：${v.climax}`)
      if (v.hook_to_next) out.push(`- 卷尾钩子：${v.hook_to_next}`)
      if (v.key_characters?.length) out.push(`- 关键人物：${v.key_characters.join('、')}`)
      if (v.key_conflicts?.length) out.push(`- 关键冲突：${v.key_conflicts.join('、')}`)
      out.push('')
    }
    return out.join('\n')
  }
  out.push(`# 《${outline?.title || '未定名'}》大纲`, '')
  if (outline?.premise) out.push(outline.premise, '')
  if (outline?.power_system) out.push(`力量体系：${outline.power_system}`, '')
  for (const act of outline?.acts || []) {
    out.push(`## ${act.title}`, '')
    if (act.summary) out.push(act.summary, '')
    for (const ch of act.chapters || []) {
      const parts = [`第 ${ch.number} 章《${ch.title}》`]
      if (ch.summary) parts.push(ch.summary)
      if (ch.cool_point) parts.push(`爽点：${ch.cool_point}`)
      if (ch.hook) parts.push(`钩子：${ch.hook}`)
      out.push(`- ${parts.join(' — ')}`)
    }
    out.push('')
  }
  return out.join('\n')
}

function yamlSafe(value: string): string {
  return (value || '').replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim()
}

/** 单章 markdown：frontmatter（章节号/标题/字数/成稿时间）+ 正文。 */
export function buildChapterMarkdown(chapter: AutoNovelChapter): string {
  const wordCount = chapter.wordCount || (chapter.content || '').length
  return [
    '---',
    `chapter: ${chapter.index + 1}`,
    `title: "${yamlSafe(chapter.title)}"`,
    `wordCount: ${wordCount}`,
    `writtenAt: "${yamlSafe(chapter.writtenAt)}"`,
    '---',
    '',
    chapter.content || '',
    ''
  ].join('\n')
}

export interface KbExportResult {
  /** 镜像内书本目录（kb_repo/ 前缀），如 kb_repo/novel/某书名 */
  bookDir: string
  /** 本次写入的全部文件（kb_repo/ 前缀） */
  files: string[]
}

/**
 * 非纯函数：把当前书组装成整棵 markdown 树写进 kb_repo/。
 * 数据源：useAutoNovel 运行时 state + 工作区文件（authored_setting.md / studio_bible.json /
 * factory_config.json 的 styleTemplate / knowledge-base/novel-samples.md），写盘一律走 writeSharedFile。
 * useAutoNovel 动态导入：其模块顶层依赖浏览器环境（localStorage），静态导入会让纯函数测试在 node 环境炸掉。
 */
export async function exportCurrentBookToKbMirror(): Promise<KbExportResult> {
  const { useAutoNovel } = await import('@/composables/useAutoNovel')
  // ref 暴露的是 DeepReadonly 视图；这里只读不写，断言回可变类型喂给各 builder
  const state = useAutoNovel().state.value as AutoNovelState
  if (!state.seed) throw new Error('当前没有在写的书，无物可导出')
  const seed = state.seed
  const bookDir = `kb_repo/novel/${bookDirName(state)}`
  const pending: Array<{ path: string; content: string }> = []
  const push = (path: string, content: string) => pending.push({ path, content })

  // ── style/（跨书共享）：文风画像 + 用户范本 ──
  let styleTemplate = ''
  try {
    const cfg = JSON.parse(await loadFactoryConfig()) as { styleTemplate?: unknown }
    if (typeof cfg.styleTemplate === 'string') styleTemplate = cfg.styleTemplate
  } catch { /* 配置读不到就跳过文风画像 */ }
  if (styleTemplate.trim()) push('kb_repo/style/profile.md', styleTemplate)
  let exemplars = ''
  try { exemplars = await readSharedFile('knowledge-base/novel-samples.md') } catch { /* 无范本 */ }
  if (exemplars.trim()) push('kb_repo/style/exemplars.md', exemplars)

  // ── style/skills/（G11 期1.5）：庐中技能按技能包格式导出分发（SKILL.md 风格 frontmatter）──
  try {
    const skillsRaw = await readSharedFile('agent_skills.json')
    const skillList = JSON.parse(skillsRaw) as Array<{ name?: string; content?: string; enabled?: boolean }>
    if (Array.isArray(skillList)) {
      const { formatSkillPackage } = await import('./skillPackage')
      const { sanitizeDirName } = await import('./kbExport')
      for (const sk of skillList) {
        if (!sk?.name || !sk?.content || sk.enabled === false) continue
        push(`kb_repo/style/skills/${sanitizeDirName(sk.name)}.md`, formatSkillPackage(
          { name: sk.name, description: '庐中技能（NovGen 导出）', version: '1' },
          String(sk.content)
        ))
      }
    }
  } catch { /* 无技能库，正常跳过 */ }

  // ── novel/<书名>/ ──
  push(`${bookDir}/book.md`, buildBookMarkdown(seed, state))
  push(`${bookDir}/charter.md`, buildCharterMarkdown(seed))

  // setting.md：authored_setting.md（用户逐字定稿）优先，空则用 studio_bible 格式化文本
  let setting = ''
  try {
    const authored = await readSharedFile('authored_setting.md')
    if (authored.trim()) setting = authored
  } catch { /* 无 authored setting */ }
  if (!setting) {
    try {
      const raw = await readSharedFile('studio_bible.json')
      const formatted = formatStudioBibleForPrompt(normalizeStudioBible(JSON.parse(raw)))
      if (formatted.trim()) setting = `# 设定圣经\n\n${formatted}\n`
    } catch { /* 无 studio bible */ }
  }
  if (setting.trim()) push(`${bookDir}/setting.md`, setting)

  if (state.canon) push(`${bookDir}/canon.md`, buildCanonMarkdown(state.canon))
  if (state.outline || state.volumes.length) push(`${bookDir}/outline.md`, buildOutlineMarkdown(state.outline, state.volumes))
  for (const chapter of state.chapters) {
    push(`${bookDir}/chapters/${chapterFileName(chapter)}`, buildChapterMarkdown(chapter))
  }

  for (const f of pending) {
    await writeSharedFile(f.path, f.content)
  }
  return { bookDir, files: pending.map(f => f.path) }
}
