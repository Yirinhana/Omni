// 「否定—肯定」对比句式的机械清除（LLM 返修失败后的最后兜底）。
// 收敛律：这类句式是用户明令禁止的，模型摁不住时由代码确定性切除——
// 拆段形删「不是X。」段与下段段首系词；同段形删"不是X，而是/那是/只是"，保留后半句事实。

export interface StripResult {
  text: string
  count: number
}

/** prompt 返修与机械兜底共用同一检测口径，覆盖逗号、拆句和破折号变体。 */
const CONTRAST_FRAME_RE = /(?:不是|并非)[^。！？\n，]{1,30}[。！？\n]\s*(?:而?是|那是|只是)[^。！？\n]{1,30}|(?:不是|并非)[^。！？\n]{1,30}(?:，|,|；|;|——|—|-)\s*(?:而是|而只是|那是|只是|是)[^。！？\n]{1,30}|(?:不是|并非)[^。！？\n]{1,30}，也不是[^。！？\n]{1,30}/g

export function findContrastFrames(text: string): string[] {
  return text.match(CONTRAST_FRAME_RE) || []
}

/**
 * 清除正文中的对比句式，返回新文本与清除条数。
 * 只处理可安全切除的形态（拆段形/同段形）；「不是A，也不是B」连排否定的改写风险高，
 * 此函数不动它（由 prompt 禁令与 LLM 返修负责）。
 */
export function stripContrastFrames(text: string): StripResult {
  let count = 0
  let out = text
  // 拆段形：「（那）不是X。↵↵（而）是Y」→ 删「不是X。」段与段首系词，Y 留下
  out = out.replace(/[^\n]*(?:不是|并非)[^\n]{0,40}[。！？]\s*\n+\s*(?:而是|那是|只是|是)/g, () => { count++; return '' })
  // 同段形：「不是X，而是/那是/只是/是Y」→ 删否定铺垫与转折系词，留 Y
  out = out.replace(/(?:不是|并非)[^。！？\n]{1,30}(?:，|,|；|;|——|—|-)\s*(?:而是|而只是|那是|只是|是)/g, () => { count++; return '' })
  // 同段拆句形：「不是A。而是B。」→ 删前半与系词
  out = out.replace(/(?:不是|并非)[^。！？\n]{1,30}[。！？](?=\s*(?:而是|那是|只是))/g, () => { count++; return '' })
  out = out.replace(/\n{3,}/g, '\n\n')
  return { text: out, count }
}
