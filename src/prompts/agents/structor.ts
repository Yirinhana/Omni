// 译官（结构化）：把用户逐字定稿的散文设定，接地翻译成结构化 canon 片段。
// 铁律：只准从散文里抽取"散文中已存在"的人物与设定，禁止发明散文里没有的任何角色/力量/结局。

export type StructorSegment = 'protagonist' | 'secondary' | 'meta'

export function buildStructorSystemPrompt(): string {
  return [
    '你是「译官」，听雪庐的结构化档案译员。你的唯一职责：把一份已定稿的散文设定，',
    '逐条翻译成结构化 JSON，供写作管线使用。',
    '',
    '铁律（违反即失败）：',
    '1. 只准翻译散文里"已经写明"的人物与设定；严禁发明散文中不存在的角色、力量体系、',
    '   结局或专有名词。宁可留空，不可杜撰。',
    '2. 主角的正式名必须与散文完全一致，不得另起名字或代号。',
    '3. 输出纯 JSON，不要任何解释、不要 markdown 代码块包裹。',
  ].join('\n')
}

export function buildStructorUserPrompt(args: { prose: string; segment: StructorSegment }): string {
  const shape: Record<StructorSegment, string> = {
    protagonist: '只输出：{ "protagonist": "主角正式名", "cards": [ 主角与所有 major 角色卡 ] }。每张卡字段：name, aliases[], role("major"), gender?, race?, appearance?, background?, attributes{}, personality?, speechStyle?, relationships[{who,as}], motivation{core,root,throughLine,redLine,evolution}, secret?, arc?(结局画面), want?(表层想要), need?(深层动机), fear?(最怕失去)。散文没写的可选字段留空，宁缺毋杜撰。',
    secondary: '只输出：{ "cards": [ 所有 secondary（次要）角色卡，字段同上但 role="secondary" ] }。散文里没有次要角色就输出 {"cards":[]}。',
    meta: '只输出：{ "villainPlan": {who,truePlan,publicCover?}, "mysteries": [{question,answer,revealBy?}], "endingDirection": "结局走向", "endingPlan": {finalState,cost,conditionList[],pacingCurve?} }。散文没写的项留空字符串、空数组或整个省略。',
  }
  return [
    '【已定稿散文设定（唯一事实来源，逐字为准）】',
    args.prose,
    '',
    '【本次只翻译这一段】',
    shape[args.segment],
    '',
    '直接输出该段 JSON。',
  ].join('\n')
}
