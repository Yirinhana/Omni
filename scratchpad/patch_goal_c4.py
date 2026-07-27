import io

NL = chr(10)
p = 'GOAL.md'
s = io.open(p, encoding='utf-8', newline='').read()

old = '- **C-4 明暗线期4**：核销 missed → 自动补写'
assert s.count(old) == 1, s.count(old)

new = NL.join([
    '- ~~**C-4 明暗线期4**：核销 missed → 自动补写~~ **其实早已实现**',
    '  （`repairMissedIntersections`，v0.12.x 期4）——这条待办是陈旧的，',
    '  2026-07-27 排查时才发现，差点造重复轮子。已就地补强两处真问题：',
    '  ① 章节选择加波及面保护：原实现按段序比例取章可能选到卷首，而改一章会牵动',
    '  其后所有已成稿章（它们是照着旧文写的）。现取该弧段覆盖章里最靠后的一章，',
    '  下游超 2 章就不补、留人工（`utils/plantMissedIntersection.ts`，11 测）。',
    '  ② 字数只有下限没有上限：原来只挡「补写变缩写」，把整章翻倍重写照样收下；',
    '  现在超 1.25 倍按外科手术标准打回。',
    '  **教训：动手前先 grep 一遍待办对应的函数名——文档会过时，代码不会。**'
])
s = s.replace(old, new)
io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok')
