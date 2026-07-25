// 程序红线（G7.6 期2）：连续 800 字无情绪转折 → 红标。
// 弱信号初版：情绪词表 + 感叹/疑问标点 + 对话引号密度，误报宁可多不可杀书（只红标不返工）。

/** 常见情绪/情绪动作词（保持 30-60 个，覆盖情绪直写与情绪化肢体反应）。 */
const EMOTION_WORDS = [
  '怒', '喜', '悲', '惊', '惧', '忧', '愁', '笑', '哭', '泪',
  '骂', '吼', '啸', '颤', '抖', '愣', '呆', '痛', '恨', '怕',
  '急', '慌', '暖', '寒', '酸', '麻', '晕', '窒息', '热血', '冷汗',
  '攥', '咬牙', '瞳孔', '心跳', '呼吸', '沉默', '叹息', '嘶', '咆哮', '冷笑',
  '苦笑', '微笑', '皱眉', '屏住', '心头', '眼底', '喉咙', '指尖', '浑身', '脑'
]

const EMOTION_PUNCT = /[!?！？…]/
const DIALOGUE_QUOTE = /[“「『]/

/** 一段文字是否带情绪信号（情绪词 / 感叹疑问标点 / 对白引号）。 */
function hasEmotionSignal(text: string): boolean {
  if (EMOTION_PUNCT.test(text) || DIALOGUE_QUOTE.test(text)) return true
  for (const w of EMOTION_WORDS) {
    if (text.includes(w)) return true
  }
  return false
}

/**
 * 扫连续 ≥threshold 字无任何情绪信号的平地，返回违规描述（含起始位置摘要）。
 * 空文/全文不足 threshold 直接返回空。
 */
export function checkEmotionFlatlines(chapterText: string, threshold = 800): string[] {
  const violations: string[] = []
  if (!chapterText || chapterText.length < threshold) return violations
  const paragraphs = chapterText.split(/\n+/)
  let runLen = 0
  let runStart = ''
  const flush = () => {
    if (runLen >= threshold) {
      violations.push(`连续约${runLen}字无情绪转折（起：「${runStart}…」）`)
    }
    runLen = 0
    runStart = ''
  }
  for (const para of paragraphs) {
    const p = para.trim()
    if (p && hasEmotionSignal(p)) {
      flush()
    } else if (p) {
      if (runLen === 0) runStart = p.slice(0, 20)
      runLen += p.length
    }
  }
  flush()
  return violations
}
