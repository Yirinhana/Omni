import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:70])
    s = s.replace(old, new)


rep("import { pickPlantChapter, MAX_PLANTS_PER_VOLUME } from '@/utils/plantMissedIntersection'",
    "import { pickPlantChapter, MAX_PLANTS_PER_VOLUME } from '@/utils/plantMissedIntersection'" + NL
    + "import { createPersistGuard } from '@/utils/persistGuard'")

rep("""async function persistState() {
  try {
    await writeSharedFile(AUTO_STATE_FILE, JSON.stringify(state.value, null, 2))
  } catch (e) {
    console.error('[useAutoNovel] persist failed', e)
  }
}""",
    """const persistGuard = createPersistGuard()

/**
 * 状态落盘。两处瘦身（A2-1，实测 15 章书：缩进占 23.2%）：
 * ① 不再缩进美化——百万字规模下这是纯浪费，调试时用 python -m json.tool 看即可；
 * ② 内容与上次落盘一致就跳过（72 处调用里有相当一部分是无变化的连写）。
 * **刻意不做写入合并（debounce）**：那会牺牲「kill exe 后最多丢一章」的既有保证，
 * 省磁盘不该拿数据安全去换。
 */
async function persistState() {
  try {
    const serialized = JSON.stringify(state.value)
    if (!persistGuard.shouldWrite(serialized)) return
    await writeSharedFile(AUTO_STATE_FILE, serialized)
  } catch (e) {
    persistGuard.invalidate()  // 落盘失败：作废指纹，下次同样内容仍会重写
    console.error('[useAutoNovel] persist failed', e)
  }
}""")

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok')
