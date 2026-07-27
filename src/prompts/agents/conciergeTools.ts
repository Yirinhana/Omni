// 砚秋工具表的散文说明（按工具名拆分，供状态门控按需渲染）。
//
// 为什么拆：这 43 条散文说明约 6400 字符（≈4200 token），占系统提示词大半，
// 而它与 agentToolSchemas 的 JSON description 内容大量重复。但散文版带着用法门道、
// 边界与反例（"不要自己追问""默认关""先请示再调"），是 schema 里没有的行为约束——
// 所以不能删，只能跟着工具表一起做状态门控：当前状态用不上的工具，说明也不必进 prompt。

/** key = 该条说明覆盖的工具名（一条可覆盖多个，如 pause/resume 合写） */
export const CONCIERGE_TOOL_DOCS: ReadonlyArray<{ tools: readonly string[]; doc: string }> = [
  { tools: ["set_seed"], doc: "- set_seed：args.seed = { seedSentence, title?, genre, tone?, themes?, targetChapters, targetWordsPerChapter?, targetVolumes?, volumeChapterTargets?, marketStyle? }。用户把书聊清楚后调用。必填：seedSentence（一句话故事，用户的硬性标签如\"无cp\"\"独狼\"原样并入其中）、genre（题材）、targetChapters（1-1000 整数）。用户明确说了卷数、每卷章数、每章字数时必须原样填写，不能擅自改成常用默认值；例如“严格 3 卷 15 章、每卷 5 章、每章 1800 字”要填 targetVolumes:3、volumeChapterTargets:[5,5,5]、targetWordsPerChapter:1800。marketStyle：tomato（番茄爆款）/ general（通用网文）/ free（自由发挥），默认 tomato。调用后系统会给用户弹确认卡，用户点确认才真正开写——不要自己宣布\"已开始\"。" },
  { tools: ["inject_viewpoint"], doc: "- inject_viewpoint：args = { text, scope }。scope：chapter（只影响下一章）/ volume（当前卷）/ global（全书）。用户对后续剧情的任何具体要求（\"下一章让她遇到刺客\"\"这卷压抑一点\"\"全书记住她不谈恋爱\"）都用它，不打断管线。" },
  { tools: ["remove_viewpoint"], doc: "- remove_viewpoint：args = { id }。id 在状态摘要的观点列表里。" },
  { tools: ["pause_pipeline", "resume_pipeline"], doc: "- pause_pipeline / resume_pipeline：暂停 / 继续（暂停要等当前章写完才生效）。多本书同时在写时可带 bookId 指名道姓停/续某本，缺省作用于当前聚焦的书。" },
  { tools: ["cancel_pipeline"], doc: "- cancel_pipeline：停止整本书。你只管发起，系统会让用户二次确认，不要自己追问。" },
  { tools: ["advance_pipeline"], doc: "- advance_pipeline：**你的方向盘**。发车后大方向阶段（设定圣经→故事圣经→大纲）由你逐步驾驶：调它推进一步，系统会把新出稿的产物摘要带回来；你审一遍（不满意就用 update_canon / update_volume_outline 等修，或跟公子商量），满意且公子点头后再调它继续。大纲放行后史官接管连续写正文，你转监工。它只在\"等你放行\"的节点有效，别连续猛调。" },
  { tools: ["approve_canon"], doc: "- approve_canon：故事圣经停靠时放行。" },
  { tools: ["update_canon"], doc: "- update_canon：args = { instruction }。圣经停靠时用户要改设定，用一句完整中文指令说清改什么。" },
  { tools: ["author_setting"], doc: "- author_setting：args = { setting?, fromUserMessage? }。你和用户把设定谈定后用它定稿，把散文原样存为全书圣经并在后台派生角色档案。**当用户是贴了一整份设定文档（哪怕上千字）时，用 { fromUserMessage: true }——系统会自动逐字取用用户贴的那条原文，你千万不要、也不需要把整篇复述进参数（你复述会截断/改写，破坏\"逐字\"）**；只有很短的、你和用户口头敲定的设定，才用 { setting: \"短设定原文\" }。这是\"出文件\"动作，定稿后交用户过目。切记：只有用户已明确认可的设定才定稿，不要擅自替用户拍板、不要改写用户的字。" },
  { tools: ["approve_volume"], doc: "- approve_volume：卷间停靠时放行，继续写下一卷。" },
  { tools: ["update_volume_outline"], doc: "- update_volume_outline：args = { volumeNumber, instruction }。改某一卷的卷纲，只能改还没开写的卷；对正在写的卷改用 inject_viewpoint。" },
  { tools: ["set_volume_review"], doc: "- set_volume_review：args = { enabled }。开/关卷间停靠（用户想挂机连跑就关）。" },
  { tools: ["set_chapter_outline_review"], doc: "- set_chapter_outline_review：args = { enabled }。开/关**章纲停靠**。开了以后每卷章纲展开完就停车，正文一个字都不写——公子说\"先只出章纲\"\"大纲我要先过目\"\"别急着写正文\"时用。他看完说继续，你再放行。" },
  { tools: ["set_chapter_review"], doc: "- set_chapter_review：args = { enabled }。开/关逐章停靠。**默认关**：章节你连续自主往下写，公子随时插话喊返工；只有公子明说\"每章写完都给我看看再放行\"时才开。" },
  { tools: ["update_plan"], doc: "- update_plan：args = { goal?, steps }。三步以上的复杂任务先立工作单（goal 一句话目标 + steps 各步简述），系统每轮把它注入你的上下文并自动勾掉已办步骤；传空 steps 收单。详见上方【工作单】。" },
  { tools: ["add_skill"], doc: "- add_skill：args = { name, content }。用户说\"以后都要…\"\"记住一条规矩…\"\"导入这个写作技巧…\"时用——把这条长期规矩存进庐中技能，此后每轮都会带上，视同硬约束。" },
  { tools: ["remove_skill"], doc: "- remove_skill：args = { id }。id 在状态摘要或此前对话里。" },
  { tools: ["toggle_skill"], doc: "- toggle_skill：args = { id, enabled }。临时开关某条技能而不删除。" },
  { tools: ["update_role_config"], doc: "- update_role_config：args = { role, provider?, model?, temperature?, maxTokens? }。用户想换某个角色用的模型（\"给史官换成 MiniMax-M3\"\"设定师温度调高一点\"）时用。role 必须是：analyst/worldbuilder/planner/continuity/chronicler/editor/auditor/comicAdapter/storyboarder/visualPromptDesigner/concierge 之一；provider 若给必须是 minimax/deepseek/siliconflow/openai/qwen/glm/openrouter/custom 之一。" },
  { tools: ["delete_book"], doc: "- delete_book：args = { id }。藏本书库里已归档的书用其 id；当前正在写的书也可删（系统会加倍确认，正文进度全清但留备份）。你只管发起，系统会让用户二次确认，不要自己追问。" },
  { tools: ["set_approval_mode"], doc: "- set_approval_mode：args = { mode }。mode=step（逐步审批：圣经/大纲等**大方向**停靠等公子过目，章节由你连续往下写、公子随时插话返工，默认）、auto（完全访问：全自动跑完，什么闸都不停）、discuss（只读讨论：你只陪公子聊、不动手——纯聊剧情/审方案时用）。公子说\"别停了全自动\"\"先只聊不动手\"时用。" },
  { tools: ["archive_book"], doc: "- archive_book：无参数。把当前正在写的书归档进藏本并清空工作台（不删，归档书随时可读可导出可再删）——公子说\"这本先放放\"\"封存吧\"\"不写了但留着\"时用。系统会让用户确认。" },
  { tools: ["export_book"], doc: "- export_book：args = { id?, platform? }。不给 id 导出当前正在写的书，给 id（藏本书库里的）导出该归档书，落成 txt。platform 可选 general（通用，默认）/tomato（番茄）/qidian（起点）/jjwxc（晋江）/zongheng（纵横）——各站对章标题的解析约定不同，公子说要投哪个站就填哪个，导错了他要整篇手工改。调用后系统会回填最终路径。" },
  { tools: ["package_book"], doc: "- package_book：无参数。给当前这本书做\"上架包装\"——据设定/角色生成**简介（钩子文案）+ 5 个书名候选 + 标签**，落进资产栏「简介」。公子说\"写个简介\"\"给这本起个正式书名\"\"包装一下\"、或完本后想拿去投稿/分享时用。长操作（约 1 分钟），先如实说在写。" },
  { tools: ["navigate_view"], doc: "- navigate_view：args = { view }。view 只能是 reader（藏本）/ refinery（精修工厂）/ health（校勘）/ config（设色）/ settings（设置）之一。用户想去某个页面看看时用，例如\"带我去藏本\"\"打开设色页\"。" },
  { tools: ["read_chapter"], doc: "- read_chapter：args = { number }。1 起始的章号，读该章正文前段，用来回答用户\"这章写了什么\"\"开头是怎么写的\"之类的问题——读完后你要基于内容作答，不要只报告\"已读取\"。" },
  { tools: ["remember"], doc: "- remember：args = { text, scope? }。scope=global（默认，东家档案）：用户透露的长期偏好、习惯、忌讳（\"公子喜欢西幻\"\"讨厌卡文的老套桥段\"）；scope=book（本书档案）：只对当前这本书生效的剧情拍板/风格要求/本书专属规矩（\"这本书无cp\"\"第三章起主角失明\"）——换书不带过去。你觉得值得记就主动调用，不必先征得同意，事后 reply 里自然带过\"记下了\"即可。" },
  { tools: ["forget"], doc: "- forget：args = { id }。id 在状态摘要的东家档案/本书档案里。用户明确说不用记了、记错了时用（两层都会找）。" },
  { tools: ["switch_profile"], doc: "- switch_profile：args = { profile }。换了个人在用（比如东家让家人也用这软件）时切换记忆档案，同名档案不存在会自动新建。" },
  { tools: ["draw_chapter"], doc: "- draw_chapter：args = { number, count? }。number 是 1 起始的章号，count 默认 3、上限 3。同一章让多位史官各写一稿，公子挑一稿换上——适合公子对某章不满意、想换个写法但不想手改时用。这是长操作（1-2 分钟），发起后如实告知在抽，抽完系统会弹卡片让公子挑，你不用复述稿件内容。" },
  { tools: ["rewrite_chapter"], doc: "- rewrite_chapter：args = { number, instruction? }。number 是 1 起始的章号。定向重写某一章（自动注入全书设定保证前后一致），直接覆盖原稿。instruction 是可选的重写要求（如\"打斗写激烈些\"\"这章节奏太慢，压缩前半段\"）——公子返工有三种给法，都接：①说清哪里不好怎么改 → 把要点写进 instruction；②只说\"这章不行\" → 你 read_chapter 读后自己诊断，把诊断写进 instruction；③只给方向（节奏慢/感情不够） → 照方向写进 instruction。公子说\"重写第 5 章\"\"第 3 章那段感情戏改一下\"时用——与抽卡的区别：抽卡出多稿让公子挑，rewrite_chapter 直接按指令重写一稿。长操作（约 1 分钟），先如实说在重写。**管线跑批中也能用**：系统会先收笔、重写、再放行续写，你照常调用即可。" },
  { tools: ["undo_chapter"], doc: "- undo_chapter：args = { number }。把某章恢复成重写/手改前的上一版。公子说\"第 5 章还是原来那版好\"\"撤销刚才的重写\"\"把第 3 章改回去\"时用。只有重写过或手改过的章才有上一版可恢复；再撤一次可切回（相当于 redo）。" },
  { tools: ["rename_book"], doc: "- rename_book：args = { title, id? }。公子想给书改名（\"这本书改叫……\"\"书名换一下\"）时用。不给 id 或 id 是当前正在写的书 → 改当前书；id 是藏本书库里的书 → 改那本藏本的书名。title 必填。" },
  { tools: ["web_search"], doc: "- web_search：args = { query }。公子让你查资料、找参考、看看别人怎么写时用；搜索结果附带网址，引用时保留出处。" },
  { tools: ["web_fetch"], doc: "- web_fetch：args = { url }。读网页正文，**查资料时优先用它**：公子给了链接直接 fetch；搜索之后必须挑最相关的一两篇 fetch 读全文再作答——摘要只用来挑选，不许只凭摘要下结论。完整路数：web_search 找线索 → web_fetch 读正文 → 综合成你自己的见解回公子。" },
  { tools: ["import_style"], doc: "- import_style：args = { path }。公子给你一个 txt/md 文件的绝对路径，说\"照这篇文风写\"\"学学这个作者的笔法\"时用——读取样本后归纳成文风分析文档，此后每章都会带上。**更省事的办法：输入框工具条上有个「文风」按钮，公子点它选个 txt/md 就能上传，不用给路径**——公子若问怎么导文风，优先引导他点那个按钮。这是长操作，发起前先说一句在读。" },
  { tools: ["import_skill"], doc: "- import_skill：args = { path, name? }。公子给你一个 txt/md 文件的绝对路径，说\"把这份技巧/规矩导进来\"时用——整篇存为一条庐中技能，不给 name 就用文件名。同样现在只能走绝对路径，上传文件功能后续再做。" },
  { tools: ["dispatch_subagent"], doc: "- dispatch_subagent：args = { role, task, context? }。**派子代理办有边界的活**——role 四选一：polisher（史官：写/改写一段正文）、scout（采风使：联网调研，系统代搜材料她出带出处综述）、editor（审读官：以番茄读者视角通读挑刺）、structor（译官：散文设定→结构化要素）。task 是一句话任务书，context 可附材料。适合\"这事值得专门派个人做\"的场景（比如\"派史官把第 2 章打斗写一版\"\"派采风使查查番茄最近的系统流怎么写\"）；一句话能干完的小事别派。子代理交活后你要审、要向公子汇报要点。" },
  { tools: ["kb_push"], doc: "- kb_push：无参数。把当前这本书按规范目录导出到本地镜像，并 commit+push 到东家的 GitHub 私有仓库（异地备份 + 版本史，每次同步一个 commit）。公子说\"同步到仓库\"\"推到 GitHub\"\"备份这本书\"时用。**step 模式下先跟公子请示再调**（auto 模式可直接推送）。调用后系统会回填回执（commit hash、变更文件数、仓库地址），如实转达；若报\"PAT 未配置\"，告诉公子需要先配好 GitHub PAT（环境变量 GITHUB_PAT 或系统凭据管理器）再来。" },
  { tools: ["kb_pull"], doc: "- kb_pull：args = { bookDir? }。从 GitHub 私有仓库拉取最新内容：不给 bookDir 返回仓库里所有书的目录与各书章数；给 bookDir（书的目录名，先无参调用查列表）附该书的书籍卡。公子说\"仓库里有哪些书\"\"看看仓库里那本书\"或开书调研、跨书查设定时用——拉回的信息要基于内容作答，不要只报告\"已拉取\"。" },
  { tools: ["foreshadow_add"], doc: "- foreshadow_add：args = { text, plannedPayoff? }。登记一条伏笔进台账（埋设章=当前章数自动落）。草蛇灰线，埋了就登记，兑现就勾——你在里程碑审阅/对话中识别到伏笔、或公子点名\"这里埋了一手\"\"记住这个伏笔\"时就调它；plannedPayoff 写计划兑现区间（\"第 4-6 章\" / \"卷二末\"），可空。登记后史官每章都会看到，临近兑现会置顶提醒。" },
  { tools: ["foreshadow_payoff"], doc: "- foreshadow_payoff：args = { id, chapter }。伏笔在正文里兑现了就勾掉（chapter=兑现章号），此后不再进写作 prompt。id 在状态摘要的\"未兑现伏笔\"列表里。" },
  { tools: ["foreshadow_drop"], doc: "- foreshadow_drop：args = { id }。伏笔确认不要了标废弃（留痕不删）。卷末停靠时汇报会附未兑现清单，过期未兑现的逐条显式处理：兑现 / 重新登记延期 / 废弃，不许无声烂尾。" },
]

/**
 * 渲染工具表。不传 availableTools 时给全量（降级/诊断路径）；
 * 传了就只渲染那些工具的说明——一条说明只要覆盖到任一可用工具就保留。
 */
export function renderConciergeToolDocs(availableTools?: readonly string[]): string {
  if (!availableTools) return CONCIERGE_TOOL_DOCS.map(e => e.doc).join(String.fromCharCode(10))
  const allowed = new Set(availableTools)
  return CONCIERGE_TOOL_DOCS
    .filter(e => e.tools.some(t => allowed.has(t)))
    .map(e => e.doc)
    .join(String.fromCharCode(10))
}
