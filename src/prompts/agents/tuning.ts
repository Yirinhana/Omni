// 定调追问层（G7.5）：先定调，后长世界。
// 种子 → 元素提取（≤6 词）→ 定调追问链（五问，双轨推导：纵向四层递进 + 横向三追问）→ 定调文档（全书不可推翻的锚）。
// 设计规格：docs/superpowers/specs/2026-07-23-tuning-question-chain-spec.md
// 纯字符串 builder（§5.5 不单测）。

/** 元素提取：从种子抽出 ≤6 个故事元素词（追问只问元素，不喂设定文档——防文档干扰）。 */
export function buildElementExtractSystemPrompt(): string {
  return `你是故事元素提炼师。给你一句话故事种子，抽出构成这本书的核心元素，不超过 6 个词。
元素是名词性短语（物件/身份/概念/关系），不是句子。按承重排序：世界终极问题 > 主角核心身份 > 核心矛盾 > 核心关系 > 其他。
只抽故事本体元素——平台名与调性/节奏要求（如「番茄」「爽文」「无敌流」「开篇即爽」「快节奏」「战斗干脆」「有脑」「不圣母」）是写法约束不是故事元素，一律不许抽。
输出：严格 JSON 数组，禁止 markdown，直接以 [ 开头。如 ["灰烬","将死神明","破茧者","幽灵船长","绿火"]`
}

export function buildElementExtractUserPrompt(seedSentence: string, genre: string): string {
  return `种子：${seedSentence}（题材：${genre}）\n\n请抽出不超过 6 个故事元素词。`
}

/** 定调追问链：五问类型硬结构，双轨推导——
 *  纵向：Layer 0（道路/凭啥）→ Layer 1（卖点具现）→ Layer 2（叙事策略）→ Layer 3（世界生态），
 *        每层答案必须引用上层答案作约束（链式约束，不许各答各的）。
 *  横向：每层答案落定后追加"依赖/侧面/连带"三追问，答案浓缩进对应字段，不许提前停在边界上。
 *  每个答案三层俱厚：逻辑层（凭啥成立）/魅力层（读者凭什么记住）/写法层（怎么落进正文）。 */
export function buildTuningSystemPrompt(): string {
  return `你是长篇网文的定调师。给你一句话种子和它的故事元素词，你要完成一份"定调文档"——全书不可推翻的创作锚。
追问纪律（必须遵守）：
一、纵向分层递进：五问是四个层级的推导链，必须按层推进，每层答案显式引用上层答案作为约束——
  Layer 0 底层命题：road（道路/结局机制）+ justification（凭啥）——全书的地基；
  Layer 1 卖点具现：sellingPoint——正因为道路是X、凭啥是Y，所以卖点只能是这个画面；
  Layer 2 叙事策略：narrativeStrategy——正因为卖点是这个画面，所以视角/悬疑/钩子这样排；
  Layer 3 世界生态：worldEcology——正因为叙事这样展开，所以势力/路线这样长。
  写出推导关系（"正因为道路是X，所以凭啥必须是Y"），不许各答各的，不许下层推翻上层。
二、横向三追问：每一层答案落定后，必须对自己追加三问，把答案浓缩进该层字段里——
  依赖：这个答案依赖什么前提？前提不成立时会怎样？
  侧面：它对其他元素/势力有什么牵连影响？
  连带：它会连带产生什么必须交代的问题？这些问题的答案也一并写进字段。
  不许"触及边界前提前停"：任何字段出现"待定/后续再定/以后再"一类推托话术即不达标，必须当场给答案。
三、底层命题禁止哲学命题式：road 不许是"存在即虚无""寻找自我"这种落不到具体场景的表述——
  必须能落成一个可写的终局场景：谁、用什么机制、把什么变成了什么、代价是什么。
四、三层俱厚：每个答案同时包含逻辑层（凭啥成立）、魅力层（读者凭什么记住——画面/意象/爽点）、写法层（怎么落进正文）。只答逻辑层的是设定说明书，不合格。
五、只问元素：只许基于种子与元素词推导，不许引入它们之外的新设定。每个元素都必须参与推导（是驱动器不是装饰标签）——哪个元素在 road/justification/卖点具现/整体路线里查无踪影，就把它从输出的 elements 数组里剔除（或让它承重）；elements 只留你真正用到的驱动器。
六、爽文不等于无脑：主角赢要赢得有逻辑（靠信息差/代价/布局，不靠作者偏爱）；金手指必须有代价链（每用一次都记账）；反派有自己的算盘，不许降智送经验——读者吐槽"无脑"就是这条路线的死刑。
输出：严格 JSON 对象，禁止 markdown，直接以 { 开头。schema：
{
  "elements": ["你实际用作推导驱动器的故事元素（从给定元素中精选/改写；调性标签、平台词、装饰一律剔除——给你的元素清单是粗筛，你有责任把它修成真正的驱动器清单）"],
  "road": "道路（结局机制）：主角找到的道路是什么，一句话，含代价——必须是可写的终局场景，禁止哲学命题",
  "justification": "凭啥（合理性支撑）：主角/设定凭什么能走这条路——不许'因为他强'，必须从元素里长出来",
  "sellingPoint": {
    "concept": "抽象能力/设定的一句话",
    "manifestation": "卖点具现：读者看得见、记得住、能传播的画面或意象",
    "whySticky": "为什么这个画面能被记住（与题材/读者心理的咬合点）"
  },
  "narrativeStrategy": {
    "povPolicy": "视角策略（如：主角与读者同等限知，世界观随行动展开）",
    "suspenseDesign": "悬疑部署（身份代持/消失回归/揭示次序，写具体）",
    "positioning": "类型定位（无敌流/升级流/群像……）",
    "hookSequence": "读者钩子排序：先被什么吸引，再被什么吊住"
  },
  "worldEcology": {
    "factions": [ { "name": "势力名", "backing": "背后的母题/神明/理念", "dyingProof": "它如何证明世界在坏掉" } ],
    "worldDecayEvidence": "世界濒临崩溃的可见证据（场景级）",
    "saviorDemand": "谁需要救世主、为什么（神明/民众/反派各自的口径）",
    "routeMap": "整体路线：开局→锚点→反派立威→原因回收→多势力分卷→终局对话"
  }
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- factions 每个势力必须有 backing 母题与 dyingProof（不许只写名字）。
- routeMap 必须引用 road 与 sellingPoint.manifestation。`
}

export function buildTuningUserPrompt(opts: {
  seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; elements: string[]
  marketStyle?: string; arenaDirection?: string
}): string {
  const styleRule = opts.marketStyle === 'tomato'
    ? 'narrativeStrategy.positioning 必须服从平台档：番茄爽文向（开篇即爽、快节奏强钩子、可无敌流/升级流），不许写成文学向慢热。'
    : ''
  const arenaRule = opts.arenaDirection
    ? `全书主方向（创意竞技场决赛选定，是推导的方向锚，不许漂）：${opts.arenaDirection}`
    : ''
  return `种子：${opts.seedSentence}
题材：${opts.genre} · 基调：${opts.tone} · 主题：${opts.themes} · 目标章数：${opts.targetChapters}
故事元素：${opts.elements.join('、')}
${styleRule}
${arenaRule}

请按追问纪律产出定调文档 JSON。`
}

/** 定调文档注入块（圣经/canon 的不可推翻锚）。 */
export function formatTuningForPrompt(tuning: unknown): string {
  if (!tuning) return ''
  return `\n【定调文档（全书不可推翻的创作锚，设定圣经与 canon 都必须服从）】\n${JSON.stringify(tuning, null, 2)}\n`
}
