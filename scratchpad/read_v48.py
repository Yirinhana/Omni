"""v48 验收读数。基线对照 v46（v0.30.1）：closureRate 15.4% / repairs 0 / plotLineClean 0
/ 文风 76.5 / 句长中位 15 / 长句比 7.75% / 校雠官覆盖率 66.7%"""
import json, io, glob, re
from collections import Counter

ROOT = 'D:/Omni-Factory/novgen-g5-test-workspace-v48'
OUT = 'E:/Omni-Factory-UI/scratchpad/v48_readings.txt'
out = io.open(OUT, 'w', encoding='utf-8')


def p(*a):
    out.write(' '.join(str(x) for x in a) + '\n')


files = sorted(glob.glob(ROOT + '/books/*/auto_novel_state.json'))
if not files:
    p('!! 找不到 v48 state')
    out.close()
    raise SystemExit

st = json.load(io.open(files[0], encoding='utf-8'))
book_dir = files[0].rsplit('\\', 1)[0].replace('\\', '/') if '\\' in files[0] else files[0].rsplit('/', 1)[0]
p('=== v48 基本面 ===')
p('phase =', st.get('phase'), '| 章数 =', len(st.get('chapters', [])), '/', st.get('totalChapters'))
p('lastError =', str(st.get('lastError'))[:200])

p('')
p('=== (1) 拷问闭环  基线 v46: repairs=0 / repair-failed / closureRate 15.4% ===')
for scope, rep in (st.get('grillReports') or {}).items():
    if not isinstance(rep, dict):
        continue
    p('scope=%s stopReason=%s repairs=%s findingsByRound=%s unresolvedTotal=%s unresolvedHigh=%s' % (
        scope, rep.get('stopReason'), rep.get('repairs'), rep.get('findingsByRound'),
        rep.get('unresolvedTotal'), rep.get('unresolvedHigh')))

p('')
p('=== (2) 校雠官逐章留档  基线 v46: 无数据 / 覆盖率 66.7% ===')
ca = st.get('consistencyAudits') or []
p('留档条数:', len(ca), '/', len(st.get('chapters', [])))
p('status 分布:', dict(Counter(a.get('status') for a in ca)))
for a in ca:
    if a.get('status') in ('unresolved', 'reworked'):
        p('  第%s章 %s（返工前高危 %s）' % (a.get('chapterIndex'), a.get('status'), a.get('blockingBefore')))
        for f in (a.get('issues') or [])[:2]:
            p('     [%s] %s' % (f.get('severity'), str(f.get('problem'))[:130]))

p('')
p('=== (3) 滚动快照（本轮 exe=v0.35.1，不含 v0.37.0，应为 0）===')
p('格数:', len(st.get('stateSnapshots') or []))

p('')
p('=== (4) 情绪核销 ===')
ea = st.get('emotionAudits') or []
p('记录数:', len(ea), '| declared =', sum(x.get('declared', 0) for x in ea),
  '| delivered =', sum(x.get('delivered', 0) for x in ea))
p('有漏拍的章:', [x.get('chapterIndex') for x in ea if x.get('missedBeats')])

p('')
p('=== (5) 文风实测（本轮 exe 不含 v0.41.0 文风层，作基线）===')
chs = st.get('chapters', [])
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
if sents:
    S = sorted(sents)
    n = len(S)
    p('句数 %d | 中位 %d | <=15字 %.1f%% | >40字 %.1f%%   （语料 22-23 / 38%% / 22%%）' % (
        n, S[n // 2], sum(1 for x in S if x <= 15) / n * 100, sum(1 for x in S if x > 40) / n * 100))
if paras:
    P = sorted(paras)
    p('段数 %d | 段长中位 %d | 逗号结尾段 %d' % (len(P), P[len(P) // 2], comma_end))

p('')
p('=== (6) 技能报告 ===')
try:
    r = json.load(io.open(book_dir + '/skill_report.json', encoding='utf-8'))
    p('appVersion =', r.get('appVersion'), '| 章数 =', r.get('chapterCount'), '| 字数 =', r.get('characterCount'))
    p('scores =', json.dumps(r.get('scores'), ensure_ascii=False))
    p('grill  =', json.dumps(r.get('grill'), ensure_ascii=False))
    for k, v in (r.get('programGates') or {}).items():
        p('  %-18s checks=%s triggered=%s findings=%s failures=%s' % (
            k, v.get('checks'), v.get('triggeredChecks'), v.get('findings'), v.get('failures')))
except Exception as e:
    p('技能报告未产出：', e)

out.close()
print('written')
