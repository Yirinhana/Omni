// 章级情绪落点核销（G7.6 期2）：只核销不返工——未兑现的拍红标进日志与卷报，正文不动。
// 纯字符串 builder（§5.5 不单测）。

export function buildEmotionAuditSystemPrompt(): string {
  return `你是听雪庐情绪审校。给你一章正文和本章的节拍表（每拍声明了情绪目标/功能/爽点类型）。
逐拍核对，别的一律不管：
1. 每一拍声明的情绪目标，在正文对应段落是否真的兑现——必须找到正文原句作证（能让读者产生该情绪的句子：动作、对话、心理、氛围均可）。
2. 声明了爽点类型的拍重点核对：爽点是否真的落地（兑现了该类型承诺的阅读快感），"提了一嘴"不算落地。
找不到证据就判 delivered=false，不许硬凑；证据必须从正文连续原样复制，8-60 字。
输出：严格 JSON，禁止 markdown，直接以 { 开头。
{ "beats": [ {"index": 拍序号（从 1 开始）, "emotion": "该拍声明的情绪", "delivered": true|false, "evidence": "正文原句（delivered=true 时必填）", "note": "一句话说明；未兑现时写原因"} ] }
beats 必须与给定节拍表一拍一条、数量一致，不许漏拍不许加拍。全部兑现就是每拍 delivered=true，不许为凑数找茬。`
}

export function buildEmotionAuditUserPrompt(opts: {
  chapterText: string
  beats: ReadonlyArray<{ emotion: string; function: string; estWords?: number; satisfactionType?: string }>
}): string {
  const beatLines = opts.beats.map((beat, index) =>
    `- 第${index + 1}拍｜情绪=${beat.emotion}｜功能=${beat.function}${beat.satisfactionType ? `｜爽点=${beat.satisfactionType}` : ''}`
  ).join('\n')
  return `【本章节拍表】\n${beatLines}\n\n【待审正文】\n${opts.chapterText}\n\n请输出情绪核销 JSON。`
}
