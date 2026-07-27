"""删掉被 enforceChapterQuality 取代的两个死函数。"""
import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()

removed = []
for sig in ['async function enforceChapterConsistency(', 'async function enforceChapterMotivation(']:
    assert s.count(sig) == 1, (sig, s.count(sig))
    start = s.index(sig)
    # 往前吃掉紧邻的注释块
    probe = start
    while True:
        prev_nl = s.rfind(NL, 0, probe - 1)
        if prev_nl < 0:
            break
        line = s[prev_nl + 1:probe].strip()
        if line.startswith('//') or line.startswith('*') or line.startswith('/**') or line.startswith('*/'):
            probe = prev_nl + 1
            continue
        break
    start = probe
    end = s.index(NL + '}' + NL, s.index(sig)) + len(NL + '}' + NL)
    removed.append((sig, s[start:end].count(NL)))
    s = s[:start] + s[end:]

io.open(p, 'w', encoding='utf-8', newline='').write(s)
for sig, n in removed:
    print('删除 %s -> %d 行' % (sig[:40], n))
