// canon 内部交叉引用的键匹配。
//
// canon 里有几处"引用必须与原文一致"的闭环校验：
//   foreshadowPlan.servesMystery → mysteries.question
//   darkLine.servesCondition     → endingPlan.conditionList
// 原来用的是逐字相等。v54 双书实测：plotLineClean 两本都是 0，
// 15 项违规里 **14 项是误报**——模型会自行增删括号注释，两个方向都出现过：
//
//   伏笔 servesMystery：「…为何而死？（锚定者暗示沈砚本身就是被选定的稳定锚点）」
//   谜题 question：      「…为何而死？」                        ← 多加了注释
//
//   终局条件：           「林砚必须将义肢核心进化至完整形态（第1-5章逐步铺垫）」
//   暗线 servesCondition：「林砚必须将义肢核心进化至完整形态」   ← 删了注释
//
// 一个书写习惯放大成 14 项违规，闸恒为 0 就等于失效——真缺陷和噪音分不开。
// 与章末钩闸 15/15 全触发是同一条教训：**每次都响的闸是噪音，不是信号**。
//
// 只抹"注释性括号与标点空白"，**不做前缀或模糊匹配**——
// 宁可漏报也不能把两个不同的条件判成同一条（误合会让真断裂被掩盖）。

/** 抹掉括号注释与标点空白，留下实词 */
export function normalizeCanonKey(text: string): string {
  return (text || '')
    // 括号注释：全角/半角，句中句尾都抹（模型爱在中间插注）
    .replace(/[（(][^（）()]*[）)]/g, '')
    .replace(/[\s　]/g, '')
    .replace(/[，。、；：！？「」『』《》〈〉[\]【】…—\-·~,.;:!?'"`]/g, '')
    .toLowerCase()
}

/** 两处引用是不是指同一条。空串不冒充命中。 */
export function matchesCanonKey(a: string, b: string): boolean {
  const left = normalizeCanonKey(a)
  const right = normalizeCanonKey(b)
  if (!left || !right) return false
  return left === right
}
