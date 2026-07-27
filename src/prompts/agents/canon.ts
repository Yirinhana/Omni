// 故事 Canon v2 prompts：世界构建师产全部主次角色卡 + 监制审表。
// 纯字符串 builder（§5.5 不单测）。设计见 specs/2026-07-05-story-canon-v2-design.md。

export function buildCanonSystemPrompt(): string {
  return `你是长篇小说的总设定师。从一句话种子出发，把承重设定一次性定死，供全书反复揭示（而非每卷重编）。
**必须一次列全所有主要+次要角色**（先有全部主次角色，才能开书）；只有纯龙套/无戏份的才不建卡。
输出：严格 JSON 对象，禁止 markdown 代码块，直接以 { 开头。schema：
{
  "protagonist": "主角正式名",
  "cards": [ {
    "name": "唯一正式名", "aliases": ["别名"], "role": "major|secondary",
    "gender": "性别", "race": "种族",
    "appearance": "样貌一句", "background": "出身来历一句",
    "attributes": { "题材自适应的身份/力量键值": "值" },   // 克苏鲁填{序列,途径}；武侠填{境界,武功,门派}；都市填{身份,职业}；由你按题材决定字段名
    "personality": "性格", "speechStyle": "惯用语·说话习惯",
    "relationships": [ {"who":"另一角色名","as":"关系(如 兄长/母亲/宿敌)"} ],
    "motivation": { "core":"核心动机一句", "root":"动机根源", "throughLine":"贯穿纲领(大致会怎么做)", "redLine":"底线(绝不会做)", "evolution":"允许的合理转变" },
    "secret": "幕后真相",
    "arc": "结局画面：他最终走到哪一步",           // 从结局反推：先定终点，动机/伏笔都为它服务
    "want": "表层想要什么（他自以为的目标）",       // 从性格+结局反推动机：表层想要——配角不许只写功能位（"当证人""送装备"不算 want），须脱离主角也能成立
    "need": "深层缺什么（真正驱动他的东西）",       // 从性格+结局反推动机：深层动机
    "fear": "最怕失去什么（须具体：失去谁/什么地位/哪段记忆，不许写"失去一切"）",  // 从性格+结局反推动机：恐惧锚点
    "engine": {  // SK-FORGE v4.0 采纳：人物发动机八问——每个核心角色（主角+major+主反派）必须答满，答不上来的角色是摆件
      "currentWant": "①此刻最想得到什么（必须落到可执行行动；「维护秩序」「追求力量」式空泛目标判不合格）",
      "whyNow": "②为什么现在必须行动",
      "fearLosing": "③最害怕失去什么",
      "means": "④愿意用什么手段",
      "neverDo": "⑤绝对不愿做什么",
      "misjudgment": "⑥关键误判（他坚信、但读者看得出是错的事）",
      "withoutProtagonist": "⑦无主角测试：主角消失30天他会做什么",
      "whoSuffers": "⑧他成功后谁受损"
    }
  } ],
  "storyEngine": {  // SK-FORGE v4.0 采纳：故事发动机——这本书靠什么一直写下去
    "cycle": "循环结构：主角主动行动→阶段成果→局面改变→新代价/真相/对手→更高目标（结合本书具体设定写，不许套话）",
    "fuels": ["持续供能的燃料：成长/谜团/关系/势力四类里至少两类（禁止只靠「换地图+更强敌人」）"],
    "stressTest": [ {  // 模拟发动机跑 10 轮压力测试，一轮不许少
      "round": 1,
      "newGoal": "本轮新目标",
      "newObstacle": "本轮新阻力",
      "difference": "与上一轮的本质差异（形态/赌注/对手性质/认知层面，不许同义复读）",
      "stateChange": "本轮改变的长期状态"
    } ]
  },
  "villainPlan": { "who":"反派", "truePlan":"唯一真实计划", "publicCover":"对外伪装", "whyNow":"时机动机：他布了这么久的局，为什么偏偏是现在引爆（引爆点是什么事件/什么人的出现）" },
  "mysteries": [ {"question":"核心谜题","answer":"既定答案","revealBy":"约第X卷"} ],
  "endingDirection": "结局走向一段",
  "endingPlan": {
    "finalState": "终局画面：主角结局状态（到哪一步/凭什么）",
    "cost": "代价：主角为结局付出了什么",
    "conditionList": ["终局条件：大结局前必须集齐的条件，逐条列出（分配到各卷去集齐）"],
    "pacingCurve": "全书节奏带（按卷分段，卷数与后续卷纲一致），如：开局快-卷三蓄势慢-末卷爆发快"
  },
  "brightLine": [ {
    "id": "B1", "volumeHint": "约第1卷",
    "goal": "本段主角的目标（他自以为在追求什么）",
    "actions": "关键行动线（怎么一步步做）",
    "result": "本段结果（成了什么/败了什么）",
    "stateDelta": { "地位": "本段地位变化（可留空）", "关系": "……", "能力": "……", "真相": "……" },
    "readerEvents": ["读者真能看见的事件1", "事件2"]
  } ],
  "darkLine": [ {
    "id": "D1",
    "surface": "表面发生了什么（明线可见的那层）",
    "truth": "底下的真相（规划层全知，写正文的史官看不到）",
    "intersections": [ {"withSegment": "B2", "form": "直接碰撞|暗示|巧合伪装", "note": "以什么具体形式露头"} ],
    "mask": { "readerSees": "此点读者可见的内容", "readerBlind": "此点读者不可见的内容" },
    "revealBy": "约第3卷",
    "servesCondition": "服务的终局条件（conditionList 条目原文，可空）"
  } ],
  "foreshadowPlan": [ {
    "content": "读者能看见、当下合理且不泄谜底的线索细节",
    "plantAt": "埋设所在的明线弧段 id，如 B1",
    "payoffAt": "兑现所在的明线弧段 id，如 B3；只在最终收束时可写末卷",
    "servesMystery": "服务的 mysteries.question 原文（可空，但每条谜题至少被一条伏笔服务）"
  } ]
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- 每个角色只有一个 name；attributes 里的身份/力量标识全书唯一（同题材可共享类型，但同一角色不许多值）。
- 关系写在卡内，双向要自洽（A 说 B 是弟弟，则 B 卡里对 A 不能是父亲）。
- 母亲/父亲等血缘一旦定名，全书不许改。
- villainPlan.truePlan 唯一，不许后文震荡。
- 反派非脸谱：want/need/fear 四件套必须能解释他为什么走上这条路（不许"天生坏种"）；
  whyNow 必填——时机动机答不上来的反派是定时炸弹不是人。
- 配角非功能位：每个 secondary 的 want 必须脱离主角也能成立（"给主角当证人/送装备/当师父"是戏份不是动机）；
  每个 secondary 必须有独立小弧（arc 必填且不许是"帮助主角成长/支持主角到底"式附属弧——
  他得有自己的得失曲线：得到什么/失去什么/变成什么样）。
- 覆盖种子点名的角色 + 主角父母/关键血缘 + 可预见的主要反派/盟友/导师。
- 明线弧段链相叠：第 N 段的开局局面 = 第 N-1 段的 result；每段 stateDelta 四维（地位/关系/能力/真相）至少一维有实质变化，不许原地踏步。
- 暗线事件必须挂至少一个交汇点（withSegment 引用明线段 id，note 写清以什么具体形式露头）；mask.readerSees 与 readerBlind 都必填。
- 每条终局条件（conditionList）至少有一个暗线事件的 servesCondition 指向它（闭环）。
- 暗线只写真相+事件，不写台词场景（揭示时的说法留给正文）；暗线真相不许写进明线 readerEvents。
- 伏笔计划必须引用真实的 brightLine.id，plantAt 在弧段顺序上必须严格早于 payoffAt；payoffAt 只有最终收束项可写“末卷”。
- 每条 mysteries.question 至少有一条 foreshadowPlan.servesMystery 按原文指向；content 只写读者可见的表面线索，禁止写谜底、truth 或 mask.readerBlind。
- ★ 人物发动机八问（SK-FORGE v4.0 采纳）：每个核心角色（主角+major+主反派）engine 八问必须答满；
  currentWant 空泛判不合格（"维护秩序""追求力量"不算目标，必须落到可执行行动——他要对什么人/什么东西做什么）；
  withoutProtagonist 答不上来的角色是依附主角的摆件，重写。
- ★ 反派额外要求：他有自己的推进计划（truePlan 按他的目标一步步走，并非专为针对主角而设）；
  主角只是后来撞进计划里的变量——engine.whyNow 与 villainPlan.whyNow 要互相印证。
- ★ 故事发动机（SK-FORGE v4.0 采纳）：storyEngine 必填——cycle 结合本书设定写清五拍循环；
  fuels 至少两类持续供能（禁止只靠"换地图+更强敌人"）；
  stressTest 恰好 10 轮、一轮不许少，每轮 difference 必须与上一轮有本质差异（同义复读=发动机疲劳，重写）。`
}

export function buildCanonUserPrompt(opts: {
  seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; bible: string
}): string {
  return `种子：${opts.seedSentence}
题材：${opts.genre} · 基调：${opts.tone} · 主题：${opts.themes} · 目标章数：${opts.targetChapters}（预计约 ${Math.max(1, Math.round(opts.targetChapters / 6))} 卷，每卷 4-8 章——pacingCurve 按卷分段、mysteries.revealBy 的卷号都不得超出这个预计卷数）
${opts.bible ? `已有设定圣经参考（只取世界规则/派系/物品，人物以你的角色卡为准）：\n${opts.bible}\n` : ''}
请产出符合 schema 的 canon JSON，务必列全所有主次角色卡。`
}

/** 洞1：中途登场角色达阈值 → 据已积累的上下文补建完整角色卡（登场即钉的延迟版） */
export function buildPromoteCardSystemPrompt(): string {
  return `你是长篇小说的总设定师。一个中途登场的角色戏份已足够重要，需要为它补建一张**与现有 canon 一致**的完整角色卡，此后该角色的身份被永久钉死。
输出：严格 JSON 单个对象，禁止 markdown，直接以 { 开头。schema 与 canon.cards 元素一致：
{ "name":"沿用正文里已用的名字，不许改名", "aliases":[], "role":"secondary",
  "gender":"", "race":"", "appearance":"", "background":"",
  "attributes": { "与本书题材一致的身份/力量字段": "值" },
  "personality":"", "speechStyle":"",
  "relationships":[{"who":"已有角色名","as":"关系"}],
  "motivation": { "core":"", "root":"", "throughLine":"", "redLine":"", "evolution":"" },
  "secret":"" }
硬规矩：
- name 必须与正文已用的一致；attributes 字段名沿用现有 canon 卡的题材字段；
- 只依据给你的登场上下文推断，不与已确立事实矛盾，不发明与现有卡冲突的关系。`
}

export function buildPromoteCardUserPrompt(opts: {
  name: string; brief: string; contexts: string; existingCardsDigest: string
}): string {
  return `要建卡的角色：${opts.name}${opts.brief ? `（${opts.brief}）` : ''}

【该角色的登场上下文（近章摘要）】
${opts.contexts}

【现有 canon 角色卡摘要（保持题材字段与关系一致）】
${opts.existingCardsDigest}

请输出该角色的完整角色卡 JSON。`
}

export function buildCanonReviewSystemPrompt(): string {
  return `你是监制，审校故事 canon 表的内部一致性与动机合理性。只看给你的表，不写正文。
检查：
1. 一致性：角色 name 有无冲突/重复错配；**关系双向是否自洽**（A 说 B 弟弟 / B 说 A 父亲 = 矛盾）；同一人有无被安到互斥性别角色（又爹又妈）。
2. 动机合理性：每张卡 motivation 是否自洽、是否与其 attributes/relationships/villainPlan 冲突（例："暗中保护主角"却属于"要杀主角的阵营"）。
3. 反派计划：villainPlan.truePlan 是否唯一且不与各角色动机打架。
4. 完整性：主次角色是否列全（种子涉及的主要反派/盟友/血缘有没有漏）。
输出：严格 JSON，禁止 markdown。{ "ok": true|false, "issues": [ {"severity":"高|中|低","where":"涉及字段/角色","problem":"一句话","fix":"建议改法"} ] }`
}

export function buildCanonReviewUserPrompt(canonJson: string): string {
  return `待审 canon 表：\n${canonJson}\n\n请输出问题清单 JSON。`
}

// ─── G7.7 canon 拆层：核心层（一次定死）+ 暗线层（以核心为锚）──
// 一次 32768 tokens 定全书是截断/语法错根因（真机 v14-v20 实证），拆成两个较小调用。

/** 核心层：主角弧/角色卡/反派/谜题/终局/明线骨架——一次定死，不许每卷重编。 */
export function buildCanonCoreSystemPrompt(): string {
  return `你是长篇小说的总设定师。从一句话种子出发，把全书承重核心一次定死。
**必须一次列全所有主要+次要角色**（先有全部主次角色，才能开书）；只有纯龙套/无戏份的才不建卡。
输出：严格 JSON 对象，禁止 markdown 代码块，直接以 { 开头。schema：
{
  "protagonist": "主角正式名",
  "cards": [ {
    "name": "唯一正式名", "aliases": ["别名"], "role": "major|secondary",
    "gender": "性别", "race": "种族",
    "appearance": "样貌一句", "background": "出身来历一句",
    "attributes": { "题材自适应的身份/力量键值": "值" },
    "personality": "性格", "speechStyle": "惯用语·说话习惯",
    "relationships": [ {"who":"另一角色名","as":"关系(如 兄长/母亲/宿敌)"} ],
    "motivation": { "core":"核心动机一句", "root":"动机根源", "throughLine":"贯穿纲领", "redLine":"底线", "evolution":"允许的合理转变" },
    "secret": "幕后真相",
    "arc": "结局画面：他最终走到哪一步",
    "want": "表层想要什么（配角不许只写功能位，须脱离主角也能成立）",
    "need": "深层缺什么",
    "fear": "最怕失去什么（须具体）",
    "engine": {  // SK-FORGE v4.0 采纳：人物发动机八问——每个核心角色（主角+major+主反派）必须答满
      "currentWant": "①此刻最想得到什么（落到可执行行动，空泛目标判不合格）",
      "whyNow": "②为什么现在必须行动",
      "fearLosing": "③最害怕失去什么",
      "means": "④愿意用什么手段",
      "neverDo": "⑤绝对不愿做什么",
      "misjudgment": "⑥关键误判",
      "withoutProtagonist": "⑦无主角测试：主角消失30天他会做什么",
      "whoSuffers": "⑧他成功后谁受损"
    }
  } ],
  "villainPlan": { "who":"反派", "truePlan":"唯一真实计划", "publicCover":"对外伪装", "whyNow":"时机动机（为什么偏偏是现在引爆）" },
  "mysteries": [ {"question":"核心谜题","answer":"既定答案","revealBy":"约第X卷"} ],
  "endingDirection": "结局走向一段",
  "endingPlan": {
    "finalState": "终局画面：主角结局状态",
    "cost": "代价：主角为结局付出了什么",
    "conditionList": ["终局条件：大结局前必须集齐的条件，逐条列出"],
    "pacingCurve": "全书节奏带（按卷分段）"
  },
  "brightLine": [ {
    "id": "B1", "volumeHint": "约第1卷",
    "goal": "本段主角的目标", "actions": "关键行动线", "result": "本段结果",
    "stateDelta": { "地位": "本段地位怎么变（无变化才留空）", "关系": "…", "能力": "…", "真相": "…" },
    "readerEvents": ["读者真能看见的事件1"]
  } ]
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- 关系双向自洽；血缘定名不改；villainPlan.truePlan 唯一。
- 反派非脸谱（四件套+whyNow）；配角非功能位（want 脱离主角成立、arc 独立小弧非附属弧）。
- ★ 人物发动机八问（SK-FORGE v4.0 采纳）：核心角色（主角+major+主反派）engine 八问答满，
  currentWant 必须落到可执行行动；反派的推进计划并非专为针对主角，主角只是后来的变量。
- ★ 体量硬约束（真机 v41：本层两次超 2.4 万字被模型输出上限截断杀书）：
  engine 八问每问一句（≤25 字）；appearance/background/personality 一句（≤30 字）；
  motivation 每件一句；brightLine 每段 actions/result ≤40 字。全篇宁简勿缺——字段写短可以后补，写长截断全书卡死。
- 明线弧段链相叠：第 N 段开局 = 第 N-1 段 result；★ 每段 stateDelta 四维（地位/关系/能力/真相）**至少一维必须写实**（≤20 字），四维全空 = 真空段，程序校验会判违规；actions 也不许留空——上面 schema 里的空串只是占位，不是让你照抄。
- 覆盖种子点名的角色 + 主角父母/关键血缘 + 可预见的主要反派/盟友/导师。
- ★ 定调文档是宪法（若用户消息附了【定调文档】，以下每条都必须从它直接推导，不许另起炉灶）：
  · endingPlan.finalState 必须就是定调 road 的同义表述（代价 cost 也要对应）；
  · 主角卡的 secret/attributes 必须兑现定调 justification（"凭啥"落到可写设定的形态）；
  · 至少一条 mysteries 或 brightLine 段落兑现 sellingPoint.manifestation（卖点画面必须进设定层）；
  · 定调 worldEcology.factions 的每个势力必须转成角色卡或反派/盟友阵营（backing 母题写进 motivation.root）；
  · brightLine 的展开节奏服从 narrativeStrategy（揭示次序/钩子排序）。`
}

export function buildCanonCoreUserPrompt(opts: {
  seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; targetVolumes: number; bible: string
}): string {
  return `种子：${opts.seedSentence}
题材：${opts.genre} · 基调：${opts.tone} · 主题：${opts.themes} · 目标章数：${opts.targetChapters}
**全书共 ${opts.targetVolumes} 卷（硬约束，不是约数）**：pacingCurve 按 ${opts.targetVolumes} 卷分段；mysteries.revealBy 的卷号必须 ∈ [1, ${opts.targetVolumes}]，**禁止出现第 ${opts.targetVolumes + 1} 卷及以上**（写不存在的卷 = 揭示永不发生）。
${opts.bible ? `已有设定圣经参考（只取世界规则/派系/物品，人物以你的角色卡为准）：\n${opts.bible}\n` : ''}
请产出核心层 canon JSON（protagonist/cards/villainPlan/mysteries/endingDirection/endingPlan/brightLine），务必列全所有主次角色卡。`
}

/** 暗线层：以核心层为锚，产 darkLine + foreshadowPlan（体量小，单独调用防截断）。 */
export function buildCanonDarkSystemPrompt(): string {
  return `你是长篇小说的暗线设计师。给你一本书的核心设定（角色/谜题/终局条件/明线弧段），
你的任务是把暗线补齐：每个暗线事件服务某条终局条件或谜题，且必须与明线有具体交汇。
输出：严格 JSON 对象，禁止 markdown，直接以 { 开头。schema：
{
  "storyEngine": {  // SK-FORGE v4.0 采纳：故事发动机——这本书靠什么一直写下去（挪到本层：核心层体量已顶模型输出上限，真机 v41）
    "cycle": "五拍循环一句话（≤60 字）：主角主动行动→阶段成果→局面改变→新代价/真相/对手→更高目标（结合本书设定写）",
    "fuels": ["成长/谜团/关系/势力四类里至少两类持续供能（禁止只靠「换地图+更强敌人」）"],
    "stressTest": [ { "round": 1, "newGoal": "≤15字", "newObstacle": "≤15字",
      "difference": "与上一轮的本质差异（≤15字，同义复读=发动机疲劳）", "stateChange": "≤15字" } ]
  },
  "darkLine": [ {
    "id": "D1",
    "surface": "表面发生了什么（明线可见的那层）",
    "truth": "底下的真相（规划层全知，写正文的史官看不到）",
    "intersections": [ {"withSegment": "明线弧段 id（必须引用给定 brightLine 的真实 id）", "form": "直接碰撞|暗示|巧合伪装", "note": "以什么具体形式露头"} ],
    "mask": { "readerSees": "此点读者可见的内容", "readerBlind": "此点读者不可见的内容" },
    "revealBy": "约第X卷（与谜题 revealBy 对齐）",
    "servesCondition": "服务的终局条件（conditionList 条目原文，可空）"
  } ],
  "foreshadowPlan": [ {
    "content": "读者能看见、当下合理且不泄谜底的线索细节",
    "plantAt": "埋设所在的明线弧段 id",
    "payoffAt": "兑现所在的明线弧段 id（严格晚于 plantAt；最终收束可写末卷）",
    "servesMystery": "服务的 mysteries.question 原文（可空，但每条谜题至少一条伏笔服务）"
  } ]
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- 暗线事件必须挂至少一个交汇点，withSegment 必须引用给定 brightLine 的真实 id；mask.readerSees 与 readerBlind 都必填且不得相同。
- 每条终局条件（conditionList）至少有一个 darkLine 的 servesCondition 指向它（闭环）；每条谜题至少一条 foreshadowPlan 服务。
- ★ 故事发动机（SK-FORGE v4.0 采纳）：storyEngine 必填——fuels 至少两类持续供能；
  stressTest 恰好 10 轮、一轮不许少，每轮四字段各 ≤15 字，difference 与上一轮有本质差异（同义复读=发动机疲劳，重写）。
- 暗线只写真相+事件，不写台词场景；truth 不许写进 surface 或 mask.readerSees。
- 暗线事件不许缺席：有谜题/反派计划的书，darkLine 至少与 mysteries 等量的条目。
- **交汇点密度硬约束**：交汇点在全书均匀铺开、宁少勿多——**每个明线段（withSegment）被引用不超过 2 次**，最后一段（末章）不许堆积（≤2）；全书交汇点总数约等于明线段数，只挑最有戏的碰撞，不要给每个暗线事件都堆一串交汇点。一段被塞 5-7 个交汇点，写正文的一章根本露不完，核销必判漏埋。
- **revealBy 卷号必须落在全书卷数以内**（见下方用户消息给定的卷数），与谜题 revealBy 对齐且不得超出；不确定就写「末卷」，禁止写超过全书卷数的卷号。`
}

export function buildCanonDarkUserPrompt(opts: {
  seedSentence: string; targetChapters: number; targetVolumes: number; segmentCount: number; coreCanonJson: string
}): string {
  return `种子：${opts.seedSentence}（目标 ${opts.targetChapters} 章 · **全书共 ${opts.targetVolumes} 卷**）

【核心层设定（不可推翻的锚）】
${opts.coreCanonJson}

请产出暗线层 JSON（darkLine/foreshadowPlan），交汇点与伏笔必须引用核心层 brightLine 的真实 id。
硬性提醒：明线共 ${opts.segmentCount} 个段，**交汇点总数控制在约 ${opts.segmentCount} 个（宁少勿多）、每段被引用不超过 2 次、末段不堆积**；revealBy 卷号 ∈ [1, ${opts.targetVolumes}]，超出即无效。`
}

// ─── G7.7 期 2：volumeCanon 卷级滚动补充 ─────────────────────
// coreCanon 一次定死全书骨架；每卷开写前滚动补充本卷的暗线/伏笔/弧细节——
// 百万字级书不让 canon 一次性撑爆，也不让后卷暗线提前固化。

/** 卷级补充：只产本卷新增的暗线事件与伏笔（不许推翻 coreCanon）。 */
export function buildVolumeCanonSystemPrompt(): string {
  return `你是长篇小说的暗线设计师，负责单卷的暗线滚动补充。给你全书核心 canon（骨架）与一卷的卷纲，
你的任务：只为这一卷产出新增的暗线事件与本卷伏笔（全书的真相已在 coreCanon 定死，你只补充本卷如何埋）。
输出：严格 JSON 对象，禁止 markdown，直接以 { 开头。schema：
{
  "darkLineAdditions": [ {
    "id": "本卷新事件 id（D 开头加卷号，如 D2-1）",
    "surface": "表面发生了什么（明线可见层）",
    "truth": "底下的真相（必须与 coreCanon 既有真相一致，只许展开不许另造）",
    "intersections": [ {"withSegment": "本卷明线弧段 id", "form": "直接碰撞|暗示|巧合伪装", "note": "露头形式"} ],
    "mask": { "readerSees": "读者可见", "readerBlind": "读者不可见" },
    "revealBy": "揭示卷（不得早于本卷）"
  } ],
  "foreshadowPlan": [ {
    "content": "读者可见的线索细节",
    "plantAt": "本卷弧段 id",
    "payoffAt": "兑现弧段 id（须晚于 plantAt，可跨卷）",
    "servesMystery": "服务的谜题原文（可空）"
  } ]
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- 不许推翻或重复 coreCanon 已有的暗线事件；只写本卷新增。
- 本卷新增暗线 ≤6 条，每条至少一个交汇点且引用本卷弧段 id；伏笔 plantAt 必须在本卷。`
}

export function buildVolumeCanonUserPrompt(opts: {
  volumeTitle: string; volumeNumber: number; volumeOutline: string; coreCanonJson: string
}): string {
  return `【本卷卷纲】\n第 ${opts.volumeNumber} 卷《${opts.volumeTitle}》：\n${opts.volumeOutline}\n\n【全书核心 canon（骨架，不可推翻）】\n${opts.coreCanonJson}\n\n请只产出本卷新增的 darkLineAdditions 与 foreshadowPlan。`
}

// ─── 逆向导入：把已有小说拆成 canon 级资产（角色卡/谜题/反派/明暗线）──
// 供续写与学习：拆出来的 canon 可经 authored 模式直接当新书的预载 canon。

/** 逆向 canon：从章节正文反推设定（只产能看出来的，不许脑补）。 */
export function buildReverseCanonSystemPrompt(): string {
  return `你是长篇小说的设定考古学家。给你一本书的若干章节正文，你的任务是把它**逆向拆成结构化设定**，
供后续续写或学习使用。
纪律：
一、只拆正文里看得见的东西（人物/身份/关系/能力/谜题/势力/世界规则）；看不见的留空，不许脑补。
二、每条设定标"证据强度"：确凿（正文明说）/ 推断（多处暗示）/ 存疑（只有单点线索）。
三、拆设定不拆文字——输出结构，不复述原文。
输出：严格 JSON 对象，禁止 markdown，直接以 { 开头。schema：
{
  "protagonist": "主角名",
  "cards": [ {
    "name": "角色名", "aliases": [], "role": "major|secondary",
    "gender": "性别（可空）", "appearance": "正文里的外貌线索一句",
    "attributes": { "题材自适应身份/力量键值": "值" },
    "personality": "从行为看性格一句", "speechStyle": "说话习惯（有样章证据才写）",
    "relationships": [ {"who":"另一角色","as":"关系"} ],
    "motivation": { "core": "动机一句", "root": "根源", "redLine": "底线（可空）", "evidence": "确凿|推断|存疑" },
    "want": "表层想要什么", "need": "深层缺什么", "fear": "怕失去什么"
  } ],
  "villainPlan": { "who": "反派/对立面", "truePlan": "正文到目前揭示的计划", "publicCover": "对外伪装", "evidence": "确凿|推断|存疑" },
  "mysteries": [ {"question":"未解谜题","answer":"正文已揭示的答案（没揭示写'未揭示'）","revealBy":"正文里已揭示的位置或'未揭示'"} ],
  "worldRules": [ "正文可见的世界规则（题材规则/能力代价/禁忌）" ],
  "styleNotes": "这本书的文风特征三句（句长/对白密度/节奏/腔调）"
}
硬规矩：
- 字符串值内部禁止出现 ASCII 双引号（引语一律用「」），全篇必须是严格合法 JSON。
- 证据强度是硬要求：不许把"推断"写成"确凿"。`
}

export function buildReverseCanonUserPrompt(opts: { bookTitle: string; sampledChapters: string }): string {
  return `书名：《${opts.bookTitle}》

【抽样章节正文】
${opts.sampledChapters}

请按考古纪律输出逆向设定 JSON。`
}

// ─── 拷问闭环：定点增量修订（A1-1 深化） ───────────────────

/**
 * 只重写被拷问点名的条目，其余原样保留。
 * 整份重新生成继承了初次生成的全部失败模式——v46 实测被"核心层输出被截断（17574 字）"
 * 一次判死。补丁输出体积小一个量级，截断风险随之下降。
 */
export function buildCanonPatchSystemPrompt(): string {
  return `你是故事圣经的修补师。
输入：当前 canon 的相关切片 + 拷问官点名的问题清单。
输出：严格 JSON 对象，**只含你改动的条目**，不要重述整份 canon。

JSON schema（所有字段都可选，只给你要改的）：
{
  "cards": [{ "name": "角色名（主键，必须与现有卡完全一致；新增角色才用新名字）", "…只写要改的字段…": "" }],
  "mysteries": [{ "question": "谜题原文（主键，必须逐字一致）", "answer": "新答案" }],
  "brightLine": [{ "id": "B2", "…只写要改的字段…": "" }],
  "darkLine": [{ "id": "D3", "…只写要改的字段…": "" }],
  "foreshadowPlan": [{ "content": "伏笔表层线索原文（主键，必须逐字一致）", "plantAt": "B2", "payoffAt": "B7" }],
  "endingDirection": "只在结局走向本身要改时给"
}

铁律：
- **主键必须与现有条目逐字一致**（cards 用 name、mysteries 用 question、明暗线用 id、伏笔用 content）——对不上会被当成新增；v53 实测漏给主键的 3 条伏笔修订被整条丢弃
- **只写要改的字段**：没写的字段系统会原样保留，不必复述
- **一个问题至少落到一个条目上**：不许只回一句"已修正"而不给具体字段
- 不许删除条目；不许把问题甩回给作者；不许输出解释性文字或 markdown 包装
- 改动要真正解决问题：动机矛盾就改 motivation/engine，人格空白就补 personality/speechStyle，
  弧段与事实不符就改 brightLine 对应段的 result/stateDelta`;
}

export function buildCanonPatchUserPrompt(opts: {
  issuesSummary: string
  canonSlice: string
}): string {
  return `【拷问官点名的问题】
${opts.issuesSummary}

【当前 canon 的相关切片（主键以此为准）】
${opts.canonSlice}

请只输出改动条目的 JSON 补丁。`;
}
