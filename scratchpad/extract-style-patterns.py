# -*- coding: utf-8 -*-
# G7.8 文风模式层：从 132 万字体裁语料提取句式模板/转场模板/情绪词频率（统计层→模式层）。
# 输出 src/prompts/agents/stylePatterns.ts（常量+block builder），供 chronicler 注入。
import io, os, re, json, sys, glob
from collections import Counter

sys.stdout.reconfigure(encoding='utf-8')
ROOT = 'scratchpad/style-corpus-online'
OUT = 'src/prompts/agents/stylePatterns.ts'

def load_chapters():
    texts = []
    for f in glob.glob(os.path.join(ROOT, '*', '*ch-*.txt')):
        t = io.open(f, 'r', encoding='utf-8').read()
        # 文件头可能有元信息行，正文从第一个空行后算起？直接全用（元信息极少）
        texts.append(t)
    return texts

def split_paras(text):
    return [p.strip() for p in re.split(r'\n+', text) if p.strip()]

def split_sents(para):
    # 按句末标点切，保留标点
    parts = re.split(r'(?<=[。！？…])', para)
    return [s.strip() for s in parts if s.strip()]

texts = load_chapters()
paras = []
for t in texts:
    paras.extend(split_paras(t))
total_chars = sum(len(p) for p in paras)
print(f'语料：{len(texts)} 章，{len(paras)} 段，{total_chars} 字')

# ── 1. 句长节奏型（一段内句长 S≤12 / M 13-30 / L>30 的序列模式）──
rhythm = Counter()
for p in paras:
    ss = split_sents(p)
    if 2 <= len(ss) <= 4:
        pat = ''.join('S' if len(s) <= 12 else ('M' if len(s) <= 30 else 'L') for s in ss)
        rhythm[pat] += 1
print('句长节奏型 top10:', rhythm.most_common(10))

# ── 2. 句首 n-gram（2-4 字，揭示惯用起手）──
openers = Counter()
for p in paras:
    for s in split_sents(p):
        s2 = re.sub(r'^[「『"(“\s]+', '', s)
        if len(s2) >= 4:
            openers[s2[:2]] += 1
            openers[s2[:3]] += 1
stop_openers = set()
top_openers = [(w, c) for w, c in openers.most_common(400) if c >= 200][:60]
print('句首高频 top20:', top_openers[:20])

# ── 3. 反问+自答 / 短问句密度 ──
q_count = 0
qa_examples = []
for p in paras:
    if '？' in p:
        q_count += p.count('？')
        if len(qa_examples) < 8 and re.search(r'？[^「」]{1,30}[。！]', p):
            qa_examples.append(p[:80])
print(f'问号总数 {q_count}（每万字 {q_count/total_chars*10000:.1f} 个）')

# ── 4. 转场锚：段首含时间/空间跳转词的段 ──
TRANSITION_RE = re.compile(r'^(等他|等她|等.?再|三天后|两天后|第二天|隔天|次日|当晚|入夜|夜幕|天亮了|天黑|清晨|凌晨|黄昏|晌午|转眼|没多久|片刻后|半晌|须臾|忽然|突然|就在这时|与此同时|另一边|与此同时|回到|再说|而这时|这时|彼时|当时)')
transitions = Counter()
trans_examples = {}
for p in paras:
    m = TRANSITION_RE.match(p)
    if m:
        key = m.group(1)
        transitions[key] += 1
        trans_examples.setdefault(key, p[:50])
print('转场锚 top15:', transitions.most_common(15))

# ── 5. 情绪词频率表（每万字）──
EMOTION_WORDS = ['怒','喜','悲','惊','惧','忧','愁','笑','哭','泪','骂','吼','颤','抖','愣','呆','痛','恨','怕','急','慌','暖','寒','酸','麻','晕','窒息','热血','冷汗','攥','咬牙','瞳孔','心跳','呼吸','沉默','叹息','嘶','咆哮','冷笑','苦笑','微笑','皱眉','屏住','心头','眼底','喉咙','指尖','浑身']
emo = Counter()
for p in paras:
    for w in EMOTION_WORDS:
        if w in p:
            emo[w] += p.count(w)
emo_top = [(w, c, round(c/total_chars*10000, 1)) for w, c in emo.most_common(20)]
print('情绪词 top20(每万字):', emo_top)

# ── 6. 否定与对比句式 ──
NEG_PATTERNS = ['没有', '不是', '不再', '从没', '从未', '绝不', '毫不', '反倒', '反而', '可', '但', '只是', '只有']
negc = Counter()
for p in paras:
    for w in NEG_PATTERNS:
        if w in p:
            negc[w] += 1
print('否定/转折词频次:', negc.most_common())

# ── 7. 段长/句长分布（复核指纹）──
para_lens = sorted(len(p) for p in paras)
sent_lens = sorted(len(s) for p in paras for s in split_sents(p))
def median(a): return a[len(a)//2] if a else 0
print(f'段长中位 {median(para_lens)}，句长中位 {median(sent_lens)}')

# ── 汇总落盘（供写 TS 用）──
result = {
    'totalChars': total_chars,
    'rhythmTop': rhythm.most_common(10),
    'openersTop': top_openers[:30],
    'questionPer10k': round(q_count/total_chars*10000, 1),
    'qaExamples': qa_examples,
    'transitionsTop': [(k, c, trans_examples[k]) for k, c in transitions.most_common(12)],
    'emotionPer10k': emo_top,
    'negation': negc.most_common(),
    'paraMedian': median(para_lens),
    'sentMedian': median(sent_lens)
}
io.open('scratchpad/style-patterns-raw.json', 'w', encoding='utf-8').write(json.dumps(result, ensure_ascii=False, indent=1))
print('已落盘 scratchpad/style-patterns-raw.json')
