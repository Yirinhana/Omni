import { capWorldStateLists } from '@/utils/worldStateCap'
// 长篇（100 章 +）自动模式专用 prompt 组。
//
// 拆两级：
//   1. buildVolumeArchitectPrompt  → 只出【卷纲】（5-15 卷，每卷一段话概述）
//   2. buildVolumeChapterExpansionPrompt → 只展开【一卷】的章纲
//   3. buildArchivistPrompt         → 每写完一章，让"档案师"更新世界状态
//
// 目标：让 chronicler 每一章只需要看到"当前卷 + 最近几章 + 世界状态"，
// 不必背下整本书的 400 章大纲，避免上下文爆炸。

// ─── 卷纲阶段 ───────────────────────────────────────────────

export function buildVolumeArchitectSystemPrompt(): string {
  return `你是番茄小说平台的长篇网文总编剧。
输入：一句话故事种子 + 题材 / 基调 / 主题 / 目标章数 / 已有设定圣经。
  输出：严格 JSON 对象，先规划【卷纲】。用户明确指定卷数时严格照办；未指定时按"少卷大卷"默认（见下方切卷准则，通常 3-7 卷）。每卷用一段话概括整卷的开篇、中转、高潮、卷末钩子，不要下钻到章节。

JSON schema（严格遵守，不要 markdown 代码块）：
{
  "title": "作品名",
  "premise": "核心创意（含主角金手指/系统）",
  "power_system": "力量体系说明（可选）",
  "final_convergence": "全书终局画面：核心谜底的答案 + 主角最终状态 + 暗线如何收束（先定它，再倒推每卷）",
  "total_target_chapters": 400,
  "volumes": [
    {
      "number": 1,
      "title": "卷标题",
      "chapters_target": 40,
      "opening": "本卷开篇状态（承接上一卷或首卷起点）",
      "midpoint": "本卷中段转折点",
      "climax": "本卷高潮",
      "hook_to_next": "卷末钩子/引向下一卷的悬念",
      "segments": ["本卷覆盖的明线弧段 id，如 B1,B2"],
      "hiddenBeat": "本卷在暗线上推进什么：埋哪条伏笔、揭哪层谜、为终局铺垫什么（弧状态的暗线维度，明线之下必有暗线）",
      "arcState": "本卷弧状态（明线）：本卷结束时主角走到哪一步——获得/失去/真相进度/关系变化，一句话",
      "pace": "fast|slow|mixed（fast=冲突密推进快；slow=蓄势氛围；mixed=张弛交替）",
      "irreversible": "本卷不可逆变量：地位/关系/能力/真相四选一，写清是什么被永久改变",
      "key_characters": ["本卷登场重要角色名"],
      "key_conflicts": ["本卷核心冲突"]
    }
  ]
}

要求：
- 用户给出【不可改规模约束】、或在种子里明确钉了卷数时，卷数与逐卷 chapters_target 必须逐项完全一致（以用户要求为准）；未给出时按下方"少卷大卷"默认决定卷数
- ★ 切卷准则（SK-FORGE v4.0 采纳）：卷界必须是重大不可逆状态转换——主角身份/核心目标/世界认知/主关系/权力位置/生存环境至少一项发生不可逆变化，才允许切卷；
  普通升级、打完一个副本、换城市、新增一个敌人、单次感情推进都不足以切卷——这些只是卷内阶段的节点
- ★ 默认少卷大卷：全书 60-100 万字 3-4 卷、100-160 万字 3-5 卷、160-220 万字 4-6 卷、220 万字以上 5-7 卷；
  节奏靠卷内"阶段"承载（每卷 2-5 个阶段），不靠多切卷——卷切得越碎，卷终不可逆变化越水
- ★ 每卷最低结构（八件，由 opening/midpoint/climax/hook_to_next/arcState/irreversible 等字段答出来，不许只写事件流水）：
  卷初状态 / 卷内主动目标 / 主要反作用力 / 2-5 个卷内阶段 / 至少一次中段状态变化 / 卷高潮 / 卷终不可逆变化 / 下一卷自然产生的新问题
- 每卷 chapters_target 之和必须等于 total_target_chapters
- ★ 结局反推：先写 final_convergence，再倒推每卷——每卷必须回答"本卷为终局贡献了什么"，
  hiddenBeat 必填；暗线揭示按揭示窗口排布，前期卷只埋不揭（读者只觉"哪里不对"，不给答案）
- ★ 每卷一个不可逆变量（irreversible）：地位/关系/能力/真相四选一，本卷必须有一样东西被永久改变，不许原地踏步
- ★ pace 标注：fast=冲突密推进快 / slow=蓄势氛围 / mixed=张弛交替；连续 fast 卷 ≤2、连续 slow 卷 ≤2（防读者疲劳/拖沓）
- ★ 弧状态相叠：第 N 卷开篇状态 = 第 N-1 卷弧状态（arcState），末卷弧状态 = 终局条件集齐；
  相邻两卷弧状态不许雷同（每卷必须把弧往前推一步）
- ★ 明线书存在时（见【明线书·弧段链】）：每卷 segments 必填，声明本卷覆盖哪些明线弧段 id；
  弧段按序划分卷界、不许跨卷重复（全部弧段恰好被各卷瓜分一遍）；
  本卷 arcState 必须由本卷最后一个弧段的 result 推导（压缩成一句话，不许自由发挥）
- 卷与卷之间必须有明确因果连锁（不是彼此独立的短篇集）
- 每卷都要有金手指相关的成长/突破节点
- 前 1-2 卷要用金手指觉醒 + 首次装逼建立读者黏性
- 中间卷要有一次感情线转折 + 一次重大失去（让主角付代价）
- 末卷指向大终局，但要给读者留想象空间

严禁：
- 输出 markdown ('\`\`\`json' 或 '\`\`\`') 包装
- 输出解释性文字
- volumes 数组为空`
}

export function buildVolumeArchitectUserPrompt(opts: {
  seedSentence: string
  genre: string
  tone: string
  themes: string
  targetChapters: number
  targetVolumes?: number
  volumeChapterTargets?: readonly number[]
  projectProfile: string
  bible: string
}): string {
  const profileBlock = opts.projectProfile.trim()
    ? `\n${opts.projectProfile.trim()}\n`
    : ''
  const bibleBlock = opts.bible.trim()
    ? `\n【已有设定圣经（须严格一致，不可推翻）】\n${opts.bible.trim()}\n`
    : ''
  const exactVolumeBlock = opts.volumeChapterTargets?.length
    ? `- 不可改规模约束：严格 ${opts.volumeChapterTargets.length} 卷，逐卷章数依次为 [${opts.volumeChapterTargets.join(', ')}]；不得重分配`
    : opts.targetVolumes
      ? `- 不可改规模约束：严格 ${opts.targetVolumes} 卷；逐卷可自行分配，但总和必须等于 ${opts.targetChapters}`
      : `- 卷数建议：遵循系统提示的"少卷大卷"切卷准则（按总字数档位，通常 3-7 卷；卷内用 2-5 个阶段承载节奏）`
  return `一句话故事种子：${opts.seedSentence}

项目元数据：
- 题材：${opts.genre}
- 基调：${opts.tone}
- 主题：${opts.themes}
- 目标总章数：${opts.targetChapters}
${exactVolumeBlock}
- 各卷 chapters_target 之和必须严格等于 ${opts.targetChapters}。卷是节奏单元不是章节别名——${opts.targetChapters} 章的书绝不许拆成 ${opts.targetChapters} 卷，也不许给每卷虚报章数把总章数乘上去。
- ★ 若用户消息附了【定调文档】：分卷路线必须执行它的 narrativeStrategy（首卷锚点、反派立威位置、揭示次序、钩子排序），每卷 arcState 沿它的 road 反推台阶。
${profileBlock}${bibleBlock}

请直接输出符合 schema 的卷纲 JSON。`
}

// ─── 单卷章节展开 ──────────────────────────────────────────

export function buildVolumeChapterExpansionSystemPrompt(): string {
  return `你是番茄小说平台的资深细纲师。
输入：全书卷纲 + 目标卷的位置 / 章数 / 关键节点，以及已有设定圣经。
输出：严格 JSON 数组，把目标卷展开成完整的章节细纲。每章都有 title / summary / hook / cool_point。

JSON schema：
[
  {
    "number": 1,
    "title": "章节标题（网文风，忌文艺）",
    "summary": "本章核心剧情（80-150字）",
    "hook": "章末钩子/悬念",
    "cool_point": "本章爽点/装逼点",
    "conflictSides": { "a": "本章冲突甲方想要什么（一句）", "b": "本章冲突乙方想要什么（一句）" },
    "pace": "fast|slow|breath（fast=快章；slow=慢章；breath=换气章）",
    "beats": [
      { "emotion": "读者此刻该感到什么（压抑|愤怒|期待|爽|震惊|心疼|好奇）", "function": "本拍功能（铺垫|冲突|反转|爽点|沉淀|钩子）", "estWords": 预估字数（数字）, "satisfactionType": "爽点类型（信息差反转|实力碾压|社交胜利|情感冲击，仅爽点拍填）" }
    ]
  }
]

要求：
- 章数必须严格等于本次要求输出的章数（分批展开时只输出本批区间的章，多写少写都算失败）
- 本卷首章必须承接上一卷卷末钩子（若有）；本卷末章必须导向本卷 hook_to_next；分批展开时这两条只对首批/末批生效
- 中段章要覆盖 midpoint（转折）和 climax（高潮）
- 每章标题 3-8 字，冲突/悬念/爽点导向，忌文艺
- 每章 hook 和 cool_point 都不能空
- ★ 双边冲突卡必填：每章 conflictSides 写明冲突双方各想要什么——没有双边卡的章不许排进来
  （纯过渡/单人章就把"主角想要什么 vs 阻碍他的力量想要什么"填上）
- ★ beats 节拍表必填：每章 3-5 拍，每拍标 emotion/function/estWords；各拍 estWords 之和≈本章目标字数；每章至少 1 拍是爽点（satisfactionType 必填，连续两章不许同类型）；- ★ pace 标注：fast=快章（冲突密、推进快）/ slow=慢章（蓄势、氛围、关系）/ breath=换气章（大战后沉淀过渡）；
  连续 fast ≤3 章、连续 slow ≤2 章；大战/高潮之后排一章 breath 沉淀
- ★ 明线之下必有暗线：每章 summary 里只写明线事件，但排章时要让 hiddenBeat 在暗处推进——
  前期只埋（读者觉得"哪里不对"）、到揭示窗口才揭；未到期谜底一个都不许在章纲里点破
- 尊重 key_characters 名单，不要凭空引入新的关键角色（次要 NPC 可以）

严禁：
- 输出 markdown 包装
- 输出解释性文字
- 章数与本次要求输出的章数不符`
}

export function buildVolumeChapterExpansionUserPrompt(opts: {
  bookTitle: string
  volumeAllOutlines: string    // 所有卷纲摘要
  volumeIndex: number          // 0-based
  volumeChaptersTarget: number
  volumeOpening: string
  volumeMidpoint: string
  volumeClimax: string
  volumeHookToNext: string
  volumeHiddenBeat?: string
  keyCharacters: string
  keyConflicts: string
  previousVolumeEnding?: string  // 上一卷末章摘要 + 结尾原文
  usedTitles?: string            // 全书已用章节标题（顿号分隔）
  bible: string
  /** 分批展开：本次只输出卷内 [from, to] 区间的章（1 起始）。不给则整卷一次出。 */
  batch?: { from: number; to: number; priorSummaries?: string }
}): string {
  const isFirstBatch = !opts.batch || opts.batch.from <= 1
  const isLastBatch = !opts.batch || opts.batch.to >= opts.volumeChaptersTarget
  const outputCount = opts.batch ? opts.batch.to - opts.batch.from + 1 : opts.volumeChaptersTarget
  const batchBlock = opts.batch
    ? `
【本次任务：分批展开（本卷共 ${opts.volumeChaptersTarget} 章）】
- 本次只输出本卷第 ${opts.batch.from}~${opts.batch.to} 章，共 ${outputCount} 章；多写少写都算失败
- 本批覆盖本卷进度区间：${Math.round((opts.batch.from - 1) / opts.volumeChaptersTarget * 100)}%~${Math.round(opts.batch.to / opts.volumeChaptersTarget * 100)}%
- ${isFirstBatch ? '本批含本卷首章：必须承接上一卷卷末钩子' : '本批不是首批：第一章紧接上一批末章往下写，不要重开场、不要复述已发生的剧情'}
- ${isLastBatch ? '本批含本卷末章：必须导向本卷 hook_to_next' : '本批不是末批：不要收束本卷，把 climax 与卷末钩子留给后续批次'}
- number 字段按本批内序号 1 起编即可，系统会统一重排
${opts.batch.priorSummaries?.trim() ? `
【本卷已展开章节（承接用，禁止与之重复剧情）】
${opts.batch.priorSummaries.trim()}
` : ''}`
    : ''
  // 上一卷承接只对首批有意义：后续批次要承接的是本卷上一批的末章
  const previousBlock = isFirstBatch && opts.previousVolumeEnding?.trim()
    ? `\n【上一卷末章（本卷首章必须显式承接——把末章钩子的场景写出来或明确交代其结果，严禁用时间跳跃静默略过）】\n${opts.previousVolumeEnding.trim()}\n`
    : ''
  const usedTitlesBlock = opts.usedTitles?.trim()
    ? `\n【全书已用章节标题（本卷所有标题禁止与之重复，卷内也禁止互相重复）】\n${opts.usedTitles.trim()}\n`
    : ''
  const bibleBlock = opts.bible.trim()
    ? `\n【设定圣经（严格遵守）】\n${opts.bible.trim()}\n`
    : ''
  return `作品：《${opts.bookTitle}》

【全书卷纲摘要】
${opts.volumeAllOutlines}

【目标卷：第 ${opts.volumeIndex + 1} 卷】
- 章数：${opts.volumeChaptersTarget}
- 开篇：${opts.volumeOpening}
- 中转：${opts.volumeMidpoint}
- 高潮：${opts.volumeClimax}
- 卷末钩子：${opts.volumeHookToNext}
- 关键角色：${opts.keyCharacters}
- 核心冲突：${opts.keyConflicts}${opts.volumeHiddenBeat ? `\n- 本卷暗线任务（hiddenBeat，排章时在暗处推进，前期只埋不揭）：${opts.volumeHiddenBeat}` : ''}
${batchBlock}${previousBlock}${usedTitlesBlock}${bibleBlock}

请直接输出符合 schema 的 ${outputCount} 章细纲 JSON 数组。`
}

// ─── 档案师（世界状态更新） ────────────────────────────────

export function buildArchivistSystemPrompt(): string {
  return `你是长篇小说的档案师。
输入：当前世界状态摘要（可能为空）+ 刚写完的一章正文 + 章号。
输出：严格 JSON 对象。**人物的身份/性格由角色卡管理，你不维护人物小传**；
你负责：①世界剧情摘要 ②本章人物状态变化 ③本章出场人物名单 ④首次登场的新人物。

JSON schema：
{
  "world": {
    "plot_state": "当前主线走到哪一步（一句话）",
    "unresolved_foreshadowing": ["伏笔条目（章号+内容）"],
    "resolved_foreshadowing": ["已收的伏笔（章号）"],
    "key_items": { "宝物/道具名": "持有者 + 状态" },
    "timeline_advance": "距离上次摘要，时间推进了多久（一句话）"
  },
  "characters_in_chapter": ["本章实际出场的人物名（有名有姓的都列）"],
  "new_characters": [ { "name": "首次登场的新人物名", "brief": "一句话（身份+与主角关系）" } ],
  "status_updates": {
    "人物名": { "location": "当前位置", "aliveState": "活|死|囚|失踪", "situation": "当前处境一句", "knows": "新获知的关键信息（无则空）" }
  },
  "actions": [ { "who": "人物名", "action": "做了什么（推动剧情的重要行动才记）", "immediateMotive": "这一下为什么", "condition": "靠什么促成", "servesCore": "服务它的哪条核心动机" } ],
  "motivation_conflicts": [ { "who": "人物名", "action": "违规行动", "conflictsWith": "违反了动机主线的哪一条（core/底线）", "why": "一句话说明矛盾" } ]
}

要求：
- status_updates 只写**本章发生了变化**的人物；死亡/被囚/失踪必须记（aliveState）
- actions 只记**推动剧情的重要行动**（打斗/决定/交易/背叛/揭示），闲聊走路不记
- motivation_conflicts：对照下方给你的【角色动机主线】判断——本章有角色的行动
  **与其核心动机矛盾或踩了底线**（且不在"允许的演进"范围内）才记；正常的成长/
  合理转变不算冲突。宁缺毋滥，没有就给空数组
- world 摘要【硬上限】800 中文字，快超就压缩：已了结事件只留一句结论
- 保留旧摘要里未失效的伏笔条目
- 严禁编造章中没提到的事
- 严禁输出 markdown 包装，直接以 { 开头输出 JSON
★ 输出纪律：**先出 JSON，推演从简**。你的分析过程不要写出来，直接给结果——真机实测推演写到一万多字会把输出预算吃光，JSON 根本吐不出来，整次调用作废。`
}

export function buildArchivistUserPrompt(opts: {
  chapterNumber: number
  chapterTitle: string
  chapterContent: string
  previousWorldState: string
  motivationsDigest?: string   // 相关角色的动机主线（core/底线/演进），供 motivation_conflicts 判定
}): string {
  const prevBlock = opts.previousWorldState.trim()
    ? `\n【上一份世界状态摘要】\n${opts.previousWorldState.trim()}\n`
    : '\n【上一份世界状态摘要】\n(本章是首章，尚无摘要)\n'
  const motiveBlock = opts.motivationsDigest?.trim()
    ? `\n【角色动机主线（判定 motivation_conflicts 用）】\n${opts.motivationsDigest.trim()}\n`
    : ''
  return `刚写完的章节：第 ${opts.chapterNumber} 章 《${opts.chapterTitle}》
${prevBlock}${motiveBlock}
【本章正文】
${opts.chapterContent}

请输出更新后的完整 JSON（world/characters_in_chapter/new_characters/status_updates/actions/motivation_conflicts）。`
}

// ─── 世界状态 JSON → 给 chronicler 用的文本块 ──────────────

export function formatWorldStateForPrompt(state: unknown): string {
  if (!state || typeof state !== 'object') return ''
  // 注入侧确定性上限（百万字体检 C）：伏笔与关键物品由档案师逐章追加、本无上限，
  // 写到 300 章会变成几百行灌进每一章。截断只作用于这个只读视图，档案师的存档不动。
  const capped = capWorldStateLists(state)
  const s = capped.state as any
  const parts: string[] = []
  if (s.plot_state) parts.push(`主线：${s.plot_state}`)
  // 人物/势力段有意不再输出（即使旧文件里有）：人物唯一权威是角色卡+状态表（canon），
  // 双份人物信息会互相打架——见 v2 设计洞5/洞8
  const omittedNote = capped.omittedForeshadow > 0
    ? `（另有 ${capped.omittedForeshadow} 条更早的未收伏笔未列出，别当它们不存在）`
    : ''
  if (Array.isArray(s.unresolved_foreshadowing) && s.unresolved_foreshadowing.length > 0) {
    parts.push('未收伏笔：' + omittedNote + '\n' + s.unresolved_foreshadowing.map((x: any) => `- ${x}`).join('\n'))
  }
  if (s.key_items && typeof s.key_items === 'object') {
    const rows = Object.entries(s.key_items).map(([k, v]) => `- ${k}：${v}`)
    if (rows.length > 0) parts.push('关键物品：\n' + rows.join('\n'))
  }
  if (s.timeline_advance) parts.push(`时间：${s.timeline_advance}`)
  return parts.join('\n\n')
}
