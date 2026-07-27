"""v49 逐项验收：v0.36.0-v0.44.1 这 9 件都是 v48 之后才进 exe 的，这里是它们的第一次实弹。
每项给明确的 PASS / FAIL / N/A，不含糊。"""
import json, io, glob, re
from collections import Counter

ROOT = 'D:/Omni-Factory/novgen-g5-test-workspace-v50'
OUT = 'E:/Omni-Factory-UI/scratchpad/v50_verdict.txt'
out = io.open(OUT, 'w', encoding='utf-8')
results = []


def p(*a):
    out.write(' '.join(str(x) for x in a) + '\n')


def verdict(name, ok, detail):
    tag = 'PASS' if ok is True else ('FAIL' if ok is False else 'N/A ')
    results.append((tag, name, detail))
    p('[%s] %-28s %s' % (tag, name, detail))


files = sorted(glob.glob(ROOT + '/books/*/auto_novel_state.json'))
if not files:
    p('!! 找不到 v49 state（书还没起来？）')
    out.close()
    raise SystemExit

st = json.load(io.open(files[0], encoding='utf-8'))
book_dir = files[0].replace('\\', '/').rsplit('/', 1)[0]
chs = st.get('chapters', [])
p('=== v49 基本面 ===')
p('phase = %s | 章数 = %s/%s' % (st.get('phase'), len(chs), st.get('totalChapters')))
p('lastError = %s' % str(st.get('lastError'))[:160])
p('')
p('=== 九件新功能的第一次实弹 ===')

# 1. stateDelta 根因修复（v0.44.0）——canon 范例改描述性占位后，明线段该填上了
canon = st.get('canon') or {}
bright = canon.get('brightLine') or []
if not bright:
    verdict('stateDelta 填充', None, '没有明线段，无法判定')
else:
    filled = sum(1 for b in bright
                 if any((v or '').strip() for v in (b.get('stateDelta') or {}).values()))
    verdict('stateDelta 填充', filled > 0,
            '%d/%d 段有四维变化（v49 是 15/15——范例全空被照抄）' % (filled, len(bright)))
    acts = sum(1 for b in bright if (b.get('actions') or '').strip())
    verdict('brightLine actions 填充', acts > 0, '%d/%d 段有 actions（v49 是 15/15）' % (acts, len(bright)))

# 2. 滚动快照（v0.37.0）
snaps = st.get('stateSnapshots') or []
expect = len(chs) // 5
verdict('滚动快照', len(snaps) >= expect and len(snaps) > 0,
        '%d 格（%d 章应有 %d 格）%s' % (len(snaps), len(chs), expect,
                                    [f"{s.get('fromChapter')}-{s.get('toChapter')}" for s in snaps]))

# 3. 校雠官预算提升（v0.44.1）——degraded 应显著下降
ca = st.get('consistencyAudits') or []
dist = Counter(a.get('status') for a in ca)
deg = dist.get('degraded', 0)
verdict('校雠官降级率', len(ca) > 0 and deg / max(1, len(ca)) < 0.15,
        'degraded %d/%d（v49 是 1/15=6.7%%，v46 是 33%%）分布=%s' % (deg, len(ca), dict(dist)))

# 4. 拷问最优稿回退（v0.44.0）——末态不该比中途更差
p('')
for scope, rep in (st.get('grillReports') or {}).items():
    if not isinstance(rep, dict):
        continue
    fbr = rep.get('findingsByRound') or []
    valid = [x for x in fbr if isinstance(x, int)]
    unresolved = rep.get('unresolvedTotal')
    ok = (not valid) or (unresolved is None) or (unresolved <= min(valid))
    verdict('拷问最优稿·%s' % scope, ok,
            'findingsByRound=%s unresolved=%s repairs=%s stop=%s' % (
                fbr, unresolved, rep.get('repairs'), rep.get('stopReason')))

# 5. 情绪漏拍返工（v0.38.0）
ea = st.get('emotionAudits') or []
missed_ch = [x.get('chapterIndex') for x in ea if x.get('missedBeats')]
verdict('情绪核销', len(ea) > 0,
        '%d 章有记录 | declared=%d delivered=%d | 有漏拍的章=%s' % (
            len(ea), sum(x.get('declared', 0) for x in ea),
            sum(x.get('delivered', 0) for x in ea), missed_ch))

# 6. 文风模式层（v0.41.0）——长句比该从 9.6% 往 22% 走
sents, paras, comma_end = [], [], 0
for c in chs:
    body = c.get('content') or ''
    for line in body.split('\n'):
        t = line.strip()
        if t:
            paras.append(len(t))
            if t.endswith('，'):
                comma_end += 1
    sents.extend(len(x.strip()) for x in re.split(r'[。！？!?\n]+', body) if x.strip())
p('')
if sents:
    S = sorted(sents)
    n = len(S)
    med = S[n // 2]
    short = sum(1 for x in S if x <= 15) / n
    lng = sum(1 for x in S if x > 40) / n
    verdict('文风·长句比', lng >= 0.15,
            '%.1f%%（v49 是 5.3%%，语料 22%%，闸门线 15%%）' % (lng * 100))
    verdict('文风·句长中位', med >= 18,
            '%d 字（v49 是 14，语料 22-23）' % med)
    verdict('文风·短句比', short <= 0.55, '%.1f%%（v49 是 61.2%%，语料 38%%）' % (short * 100))
if paras:
    verdict('逗号结尾段', comma_end == 0, '%d 处（应为 0）' % comma_end)

# 7. 技能报告
p('')
p('=== 技能报告 ===')
try:
    r = json.load(io.open(book_dir + '/skill_report.json', encoding='utf-8'))
    sc = r.get('scores') or {}
    p('appVersion = %s | 章数 = %s | 字数 = %s' % (r.get('appVersion'), r.get('chapterCount'), r.get('characterCount')))
    p('scores = %s' % json.dumps(sc, ensure_ascii=False))
    verdict('plotLineClean', (sc.get('plotLineClean') or 0) > 0,
            '%s（v48/v46 都是 0——stateDelta 空是根因）' % sc.get('plotLineClean'))
    verdict('grill 闭环率', (sc.get('grillClosure') or 0) >= 25,
            '%s（v49 是 25，v46 是 15.4）' % sc.get('grillClosure'))
    verdict('校雠洁净分', (sc.get('consistencyAuditClean') or 0) >= 36.8,
            '%s（v49 是 28.6，v46 是 21.4）' % sc.get('consistencyAuditClean'))
    verdict('文风指纹分', (sc.get('styleFingerprint') or 0) >= 72.8,
            '%s（v49 是 61.4，v46 是 76.5）' % sc.get('styleFingerprint'))
    p('')
    for k, v in (r.get('programGates') or {}).items():
        p('  %-18s checks=%s triggered=%s findings=%s failures=%s' % (
            k, v.get('checks'), v.get('triggeredChecks'), v.get('findings'), v.get('failures')))
except Exception as e:
    p('技能报告未产出：%s' % e)

p('')
p('=== 汇总 ===')
c = Counter(t for t, _, _ in results)
p('PASS %d | FAIL %d | N/A %d' % (c.get('PASS', 0), c.get('FAIL', 0), c.get('N/A ', 0)))
for tag, name, detail in results:
    if tag == 'FAIL':
        p('  未过：%s —— %s' % (name, detail))
out.close()
print('written', OUT)
