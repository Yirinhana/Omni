// 证据匹配统一层（真机 v39/v42 实证）：审计员引证时标点/空白常与正文不一致，
// 严格 includes 大面积误杀（情绪核销 13/15、动机审计 6/16 失败）。
// 比较前剥掉全部空白与标点（全半角、引号、破折号一视同仁），只留文字骨架做子串匹配。
// 防伪造的底线不变：文字骨架仍必须是正文连续子串，编造的人名/事件照样抓得到。

/** 剥掉空白与标点，只留文字骨架。 */
export function evidenceSkeleton(text: string): string {
  // 连斜杠也剥：审计员爱用「/」拼接相邻两句（真机 v42「装备。/一把匕首…」）
  return (text || '').replace(/[\s，。！？；：（）【】「」『』、—…·“”‘’'",.!?;:()\[\]{}"\-/\|]/g, '')
}

/** 证据是否落在正文里（骨架子串匹配）。 */
export function evidenceInText(evidence: string, chapterText: string): boolean {
  const needle = evidenceSkeleton(evidence)
  if (!needle) return false
  return evidenceSkeleton(chapterText).includes(needle)
}
