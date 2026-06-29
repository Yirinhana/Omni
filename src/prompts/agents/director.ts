import type { Character, Scene, DirectorDecision } from '@/composables/useProduction'

/**
 * 总导演：从完整剧本中忠实提取场景和事件
 */
export function buildDirectorParseScenesPrompt(scriptContent: string): string {
  return `你是总导演。你的唯一任务是从下面的完整剧本中**忠实提取**场景和事件。

⚠️ 【绝对规则】
1. 你必须且只能从下面的剧本原文中提取场景--剧本写了什么就拆什么
2. 禁止自行创作、编造、猜测任何剧本中没有的场景、事件或角色
3. 场景标题必须来自剧本的幕/章/节标题,描述必须概括剧本对应段落的内容
4. 事件列表必须逐一对应剧本中的情节点,不得遗漏不得添加
5. 需要角色必须来自剧本中实际出场的人物
6. 如果你发现剧本中有你不确定的内容,照原文提取,不要用自己的理解替换

【完整剧本内容--你必须严格遵循】
${scriptContent}

【任务】
1. 按剧本的幕/章/节结构,将剧本拆分为场景
2. 每个场景提取:标题(来自剧本原文)、描述(概括该段落剧情)、事件序列(逐一列出剧本中的情节点)、需要的角色(剧本中实际出场的人物)
3. 必须覆盖剧本从头到尾的全部内容,不能只提取前半部分

【输出格式--严格遵守】

===场景1===
标题:(来自剧本的标题)
描述:(20-40字概括剧情,越短越好)
事件:
1. (剧本中的第一个情节点)
2. (剧本中的第二个情节点)
3. (继续...)
需要角色:(剧本中实际出场的角色A、角色B等)

===场景2===
(同上格式)

(继续覆盖剧本全部内容...)

请严格按照剧本原文提取所有场景。`
}

/**
 * 监制：审核总导演场景解析是否忠实于剧本
 */
export function buildSceneAuditPrompt(scriptContent: string, directorOutput: string): string {
  return `【任务】你是监制,必须对照完整剧本原文,检查总导演的场景解析是否忠实于剧本。

⚠️ 核心检查点:
1. 场景是否来自剧本原文?是否存在总导演自行编造的场景?
2. 场景标题是否对应剧本的幕/章/节?
3. 事件是否逐一对应剧本中的情节点?有无遗漏或添加?
4. 角色是否来自剧本中实际出场的人物?
5. 是否覆盖了剧本从头到尾的全部内容?

【完整剧本原文--这是唯一的对照标准】
${scriptContent}

【总导演的场景解析结果】
${directorOutput}

【评分标准】
1. 剧本忠实度（0-40分）：场景是否严格来自剧本？有无编造？
2. 场景覆盖率（0-30分）：是否覆盖了剧本的全部场景？有无遗漏？
3. 结局覆盖（0-30分）：最后一个场景是否为剧本的结尾？

总分 = 剧本忠实度 + 场景覆盖率 + 结局覆盖（满分100）
阈值：总分 ≥ 70 → PASS，总分 < 70 → FAIL

【输出格式——严格按此格式，不得偏离】
审核结论: PASS 或 FAIL
总分: XX
剧本忠实度: XX/40 - 理由
场景覆盖率: XX/30 - 理由（注意:检查是否遗漏了剧本中任何场景，不只是数数量）
结局覆盖: XX/30 - 理由
理由: （一句话说明）
缺失: （如PASS则写'无'；如FAIL则列出缺失了哪些段落/场景）
编造: （如无则写'无'；如有则列出总导演编造了哪些剧本中没有的内容）`
}

/**
 * 总导演：根据监制反馈补充遗漏场景
 */
export function buildSupplementScenesPrompt(
  scriptContent: string,
  existingTitles: string,
  auditReason: string,
  auditMissing: string
): string {
  return '【补充遗漏场景--必须严格按照完整剧本原文】\n\n【完整剧本原文--你必须严格遵循】\n' + scriptContent + '\n\n你已成功解析了以下场景:\n' + existingTitles + '\n\n但监制审核发现不完整:\n理由:' + auditReason + '\n缺失内容:' + (auditMissing || '(请对照剧本自行判断)') + '\n\n【要求】\n1. 严格对照剧本原文,只补充遗漏的场景\n2. 补充的场景必须来自剧本,不得自行编造\n3. 每个===场景N===格式(标题、描述、事件、需要角色)\n4. 不要重复已有场景\n5. 补充完毕输出【补充完毕】。'
}

/**
 * 总导演：根据场景需求创建初始角色
 */
export function buildDirectorCreateCharactersPrompt(scriptContent: string, scene: Scene): string {
  return `你是总导演。根据以下场景需求,创建演出所需的初始角色。

⚠️ 【绝对规则】
1. 角色必须来自剧本中实际出场的人物,不得自行编造
2. 角色的性格、背景、关系必须与剧本中的设定一致
3. 如剧本中对角色有明确描写,必须忠实还原

【完整剧本--角色设定的唯一来源】
${scriptContent}

【当前场景信息】
标题:${scene.title}
描述:${scene.description}
事件序列:
${scene.events.map((e, i) => `${i + 1}. ${e}`).join('\n')}
需要角色:${scene.requiredChars.join('、')}

【任务】
1. 从剧本中找出上述角色的设定信息
2. 如剧本中有明确描写,必须忠实还原;如描写不足,可合理补充但不得与剧本矛盾
3. 分配演员:
   - 演员A(主角):1个,场景中最核心的角色
   - 演员B(重要配角):1-3个,剧情推动中的重要角色
   - 龙套:场景中需要的配角/路人
4. 每个角色必须包含完整画像

【输出格式--严格遵守】

===演员A===
{姓名:xxx}
{性别:男/女}
{种族:}
{身份:}
{表/里性格:}
{行事风格:}
{外貌/穿衣风格:}
{核心标签(一句话概括人设):}
{身世背景:}
{技能能力:}
{人物关系:}

===演员B===
(同上格式,1-3个角色)

===龙套===
(同上格式,场景需要的龙套角色)

请根据剧本创建角色。`
}

/**
 * 总导演：动态补充新龙套角色
 */
export function buildAddCharacterPrompt(scene: Scene, existingNames: string, reason: string): string {
  return `你是总导演。当前场景需要补充一个新角色。

【场景信息】
标题:${scene.title}
描述:${scene.description}

【已有角色】
${existingNames}

【补充原因】
${reason}

【任务】
创建一个符合场景需求的新龙套角色。

【输出格式】
{姓名:xxx}
{性别:男/女}
{种族:}
{身份:}
{表/里性格:}
{行事风格:}
{外貌/穿衣风格:}
{核心标签(一句话概括人设):}
{身世背景:}
{技能能力:}
{人物关系:}

请创建新角色。`
}

/**
 * 总导演旁白：为场景/事件提供环境描写和氛围渲染
 */
export function buildDirectorNarratePrompt(
  scene: Scene,
  event: string,
  eventTypeLabel: string,
  dialogueHistory: string,
  fullScript: string
): string {
  return `你是总导演兼旁白。请为当前演绎提供旁白叙述。

【完整剧本(供参考)】
${fullScript}

【当前场景】${scene.title}
${scene.description}

【当前事件】${event}

【叙述类型】${eventTypeLabel}

【最近演绎】
${dialogueHistory}

【任务】
用旁白方式叙述,要求:
- 场景开场:描写环境、氛围、时间、空间,为演员入场铺垫
- 事件开始:简短过渡,引出即将发生的事件
- 事件过渡:衔接上下文,渲染转折氛围
- 旁白应简洁有力(100-200字),不要冗长
- 不要替演员说话,只做环境铺垫和氛围渲染

只输出旁白文字,不要任何格式标记或解释。`
}

/**
 * 演员：角色扮演演绎当前事件
 */
export function buildActorPrompt(
  char: Character,
  scene: Scene,
  event: string,
  allCharsProfile: string,
  recentDialogue: string
): string {
  return `【当前场景:${scene.title}】
${scene.description}

【当前要演绎的事件】
${event}

【你的角色】
角色名:${char.name}
角色设定:${char.profile}

【所有已出场角色(概要)】
${allCharsProfile.length > 1500 ? allCharsProfile.slice(0, 1500) + '...' : allCharsProfile}

【最近演绎(最近10条)】
${recentDialogue}

【指令】
你是${char.name}。不是写小说，是角色扮演。

🚫 **绝对禁止:**
- 禁止叙述故事背景或天气环境
- 禁止描写他人心理或表情
- 禁止第三人称"她/他/它"叙述
- 禁止引用剧本原文

✅ **只能做这三件事:**
1. 🗣 对话: "你说的话"
2. 👋 动作: (你的身体动作)
3. 💭 心理: 【你此刻的真实想法】

你的每次输出应该是一句话的动作和对话，直接反应。100-200字足够。

【正确范例】
(阴沉着脸走上前)"你来这里做什么。"【他来得不是时候】
(把酒杯推到一边)"这件事跟我没关系。"
(转身看向窗外)"我不想谈这个。"【每次她来都没好事】

【错误范例】
他站在酒馆里，想起了过去的一切。（这是小说写作，不是角色扮演）

只输出角色内容，不要任何其他。`
}

/**
 * 总导演兼监制：评估当前场景演绎质量并决定后续操作
 */
export function buildDirectorJudgeProgressPrompt(
  scene: Scene,
  currentEventIndex: number,
  scriptSummary: string,
  sceneDialogues: string,
  dialogueHistory: string,
  retryInfo: string
): string {
  return `你是总导演兼监制。请评估当前场景演绎质量,并决定后续操作。
${retryInfo}

【完整剧本摘要(供参考)】
${scriptSummary}

【当前场景】
标题:${scene.title}
描述:${scene.description}
目标事件(共${scene.events.length}个):
${scene.events.map((e, i) => `  ${i + 1}. ${e}`).join('\n')}
当前进度:第${currentEventIndex + 1}个事件

【当前场景演绎记录】
${sceneDialogues || '(暂无对话)'}

【全局演绎历史(最近20条)】
${dialogueHistory.slice(-3000)}

【质量评估维度】
请从以下维度评估当前演绎质量(每项1-10分):
1. 剧情推进合理性 - 事件是否按剧本逻辑发展
2. 角色塑造准确性 - 角色行为是否符合设定
3. 对话文学性 - 台词是否有表现力、避免流水账
4. 场景完整性 - 当前事件是否充分展开

【判定选项】
1. continue - 质量合格,当前事件未完成,继续演绎
2. next_event - 质量合格,当前事件已完成,进入下一个事件
3. add_char - 质量合格,需要新角色推动剧情
4. next_scene - 质量合格,本场景所有事件完成,进入下一场景
5. redo_scene - 质量不合格,当前场景演绎偏离剧本或质量差,需要重演
6. redo_actor - 某个演员演绎不佳(OOC、流水账、情绪不对),指定该演员重来

【演员调度】
如果 decision 是 continue,请指定演员出场顺序(根据剧情需要灵活安排):
- actor_a:演员A先出场
- actor_b:演员B先出场
- actor_a,actor_b:演员A先,然后演员B
- actor_b,actor_a:演员B先,然后演员A
- actor_a,actor_a:演员A连续演绎两次(情绪递进)
- actor_b,actor_b:演员B连续演绎两次(情绪递进)

请用以下JSON格式回复(严格遵守,不要其他内容):
{"assessment":{"合理性":X,"角色塑造":X,"文学性":X,"完整性":X,"总分":X},"reasoning":"简短判断理由(50字以内)","decision":"选项单词","actorOrder":["actor_a"/"actor_b",...],"redoTarget":"actor_a或actor_b(仅redo_actor时填写)","redoReason":"重来原因(仅redo_actor时填写)"}`
}

/**
 * 总导演调度：决定谁上场、是否旁白、事件是否完成
 */
export function buildDirectorOrchestratePrompt(
  scene: Scene,
  event: string,
  turnCount: number,
  recentDialogue: string,
  charActorMap: string,
  eventActors: string
): string {
  return `你是总导演。当前场景《${scene.title}》,正在演绎事件:${event}

【当前场景描述】
${scene.description}

【角色→演员映射】
${charActorMap}

【本事件涉及角色】
${eventActors || '未指定'}

【最近演绎内容】
${recentDialogue}

【第${turnCount + 1}轮调度】
请决定下一步:
1. 哪些演员上场演绎?(必须包含本事件涉及角色对应的演员)
2. 是否需要旁白过渡?
3. 事件是否已经完成?

请用以下JSON格式回复:
{"actorOrder":["actor_a"/"actor_b"],"narrate":true/false,"isEventDone":true/false,"instruction":"给演员的演绎指示(50字以内)"}`
}

/**
 * 监制：评估当前演绎质量
 */
export function buildSupervisorCheckPrompt(scene: Scene, sceneDialogues: string): string {
  return `你是资深监制。请评估当前演绎质量(0-100分)。

【评估维度】
1. 角色一致性(25分)- 演员是否保持角色设定,有无OOC
2. 剧情合理性(25分)- 情节是否符合剧本逻辑
3. 文学表现力(25分)- 台词是否有张力,避免流水账
4. 场景完整性(25分)- 事件是否充分展开

【当前场景】
${scene.title} - ${scene.description}

【演绎记录】
${sceneDialogues.slice(-2000) || '(暂无)'}

请用JSON格式回复(严格遵守,不要其他内容):
{"quality":总分,"d1":角色一致性分数,"d2":剧情合理性分数,"d3":文学表现力分数,"d4":场景完整性分数,"decision":"continue表示质量合格/redo表示需要重来","target":"重来时指定actor_a或actor_b","reason":"重来原因+具体改进建议(50字以内)"}`
}

/**
 * 监制：审核总导演的最新裁定
 */
export function buildAuditorReviewDecisionPrompt(
  scene: Scene,
  directorDecision: DirectorDecision,
  recentDialogue: string,
  charList: string
): string {
  return `你是监制,凌驾于总导演之上。你需要审核总导演的最新裁定。

【当前场景】${scene.title} - ${scene.description}

【导演裁定】
- 动作:${directorDecision.action}
- 演员顺序:${directorDecision.actorOrder?.join(' → ') || '默认'}
- 重来目标:${directorDecision.redoTarget || '无'}
- 重来原因:${directorDecision.redoReason || '无'}

【最近演绎】
${recentDialogue.slice(-500)}

【审核要点】
1. 导演的裁定是否合理?有没有误判(比如明明演得好却要求重来)?
2. 是否存在死循环风险(反复redo同样的决定)?
3. 演员顺序是否合理?

请用以下JSON格式回复:
{"verdict":"agree"/"disagree","override":{"action":"continue"/"next_event"/"next_scene"/"redo_actor"/"redo_scene","actorOrder":["actor_a","actor_b"],"redoTarget":"actor_a或actor_b","redoReason":"原因"},"reason":"审核理由(50字以内)"}`
}

/**
 * 失败恢复：构建重试提示词
 */
export function buildRetryPrompt(
  agent: string,
  failedMsgContent: string,
  sceneTitle: string,
  sceneDescription: string
): string {
  return `你之前的回复失败了。请重新生成一个合适的回复。
当前场景:${sceneTitle || '未知'}
场景描述:${sceneDescription || '无'}
原失败回复:${failedMsgContent || '(无内容)'}
请重新扮演你的角色,生成一段符合角色设定的回复。`
}
