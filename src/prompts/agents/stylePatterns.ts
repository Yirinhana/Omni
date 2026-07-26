// G7.8 文风模式层：从 132 万字作者语料程序化提取的模式库（统计层→模式层）。
// 提取脚本：scratchpad/extract-style-patterns.py（可重跑更新），原始数据 scratchpad/style-patterns-raw.json。
// 统计指纹（段长/句长中位）只防 AI 腔；模式层回答"这个作者具体怎么写"——句式骨架/转场手法/情绪词偏好。
// 纯常量+字符串 builder（§5.5 不单测）。

/** 句长节奏模板（实测 35268 段的两句/三句序列 top 模式）。 */
export const SENTENCE_RHYTHMS = [
  { pattern: '长+短', share: '实测第一（1809 段）', usage: '长句把画面/信息铺完，短句砸实落点——「他看着那张脸，看着那张脸上每一道被海风刻出来的纹路。是他。」' },
  { pattern: '短+短', share: '1623 段', usage: '紧张/对峙/动作段用双短句急促推进——「他退了半步。刀已经到了手里。」' },
  { pattern: '中+短', share: '1568 段', usage: '常规叙事节奏，中句交代、短句收束' },
  { pattern: '短+中', share: '576 段', usage: '先甩结论再补解释——「失败了。他们最终还是没能把灯点起来。」' },
  { pattern: '短+短+短', share: '453 段', usage: '爆发点三连短句，一章最多一两处，用多即碎' }
]

/** 转场手法库（实测段首跳转词频次）。 */
export const TRANSITION_PATTERNS = [
  { anchor: '与此同时 / 另一边', count: 119, usage: '切视角人物的首选（占转场大头）——切到另一拨人此刻在干什么' },
  { anchor: '就在这时 / 突然', count: 69, usage: '同场景内打断/突变——新信息砸进来' },
  { anchor: '片刻后 / 转眼 / 须臾', count: 36, usage: '同场景小时间跳' },
  { anchor: '隔天 / 两天后 / 等他再睁眼', count: 27, usage: '大时间跳——一句话锚定，不许用分隔符行' },
  { anchor: '回到…… / 这时', count: 14, usage: '切回主视角' }
]

/** 情绪词频率表（每万字实测值，±50% 为正常带）。 */
export const EMOTION_WORD_RATES = [
  { word: '怕/惧', per10k: 7.1 }, { word: '惊', per10k: 3.2 }, { word: '笑', per10k: 3.0 },
  { word: '痛', per10k: 2.8 }, { word: '急', per10k: 1.8 }, { word: '寒', per10k: 1.5 },
  { word: '吼/嘶', per10k: 2.4 }, { word: '怒', per10k: 1.2 }, { word: '颤/抖', per10k: 1.9 },
  { word: '愣/呆', per10k: 1.9 }, { word: '泪/哭', per10k: 1.4 }
]

/** 句式骨架（从模式反推的惯用句型）。 */
export const SENTENCE_TEMPLATES = [
  '长短砸点：长句铺信息、短句砸落点（最常用，见句长节奏）',
  '反问+自答：「就这？就这就想留住他。」——每万字约 48 个问号，反问是常态语气，但一段最多一个问号',
  '否定直陈：「没有……，只有……」「不是……。是……。」——对比拆两段，一段只收一个句号',
  '转折三剑客：但/可/只是（每万字各约 19/19/6.5 次）——「可他不答。」「只是这一次，灯没有再亮。」',
  '感官锚定情绪：情绪不写名词写反应——怕=喉咙发紧/指尖发凉/心跳漏拍（实测「喉咙」每万字 4.5 次、「心跳」「指尖」高频）',
  '短句甩结论：先一句「失败了。」再补经过——读者先吃结果再吃过程'
]

/** 注入史官的模式层 block（紧凑版，~450 字）。 */
export function buildStylePatternBlock(): string {
  const rhythms = SENTENCE_RHYTHMS.slice(0, 4).map(r => `「${r.pattern}」${r.usage}`).join('；')
  const transitions = TRANSITION_PATTERNS.map(t => `${t.anchor}（${t.usage}）`).join('；')
  const emos = EMOTION_WORD_RATES.slice(0, 6).map(e => `${e.word}≈${e.per10k}`).join('、')
  const templates = SENTENCE_TEMPLATES.map((t, i) => `${i + 1}. ${t}`).join('\n')
  return `
· ★★★ 作者句式骨架（132 万语料模式层实测，比"句长中位 22"更具体的 DNA）：
${templates}
· 句长节奏实测：${rhythms}
· 转场手法库（按实测频次）：${transitions}
· 情绪词频率锚（每万字）：${emos}——情绪词堆太多是 AI 卖弄，一个不给是 AI 面瘫，按这个密度给`
}
