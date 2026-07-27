import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:70])
    s = s.replace(old, new)


rep("import { pickCleanerDraft } from '@/utils/repairAcceptance'",
    "import { pickCleanerDraft } from '@/utils/repairAcceptance'" + NL
    + "import { pickPlantChapter, MAX_PLANTS_PER_VOLUME } from '@/utils/plantMissedIntersection'")

# 1) 补写上限 3 → 常量（带测试）
rep("  for (const miss of missed.slice(0, 3)) {",
    "  for (const miss of missed.slice(0, MAX_PLANTS_PER_VOLUME)) {")

# 2) 章节选择加波及面保护：原实现按段序比例直接取章，可能选到卷首，
#    改它会牵动其后所有已成稿章
rep("""    // 按弧段找本章：segments 在卷内按章序比例切分（与切片同款映射）
    const segIdx = (state.value.volumes[finishedVolumeIndex]?.segments || []).indexOf(target.segmentId)
    const pos = segIdx >= 0 ? Math.min(chapters.length - 1, Math.floor(segIdx * chapters.length / Math.max(1, (state.value.volumes[finishedVolumeIndex]?.segments || []).length))) : chapters.length - 1
    const chapter = chapters[Math.max(0, pos)]
    if (!chapter) continue""",
    """    // 按弧段找本章：segments 在卷内按章序比例切分（与切片同款映射）。
    // ★ 波及面保护（新）：原实现直接按段序比例取章，可能选到卷首——
    // 改一章会牵动其后所有已成稿章（它们是照着旧文写的）。
    // pickPlantChapter 取该弧段覆盖章里最靠后的一章，且下游超上限就不补，留人工。
    const volSegs = state.value.volumes[finishedVolumeIndex]?.segments || []
    const segIdx = volSegs.indexOf(target.segmentId)
    const segmentChapters = segIdx >= 0
      ? chapters
        .filter((_, pos) => Math.min(volSegs.length - 1, Math.floor(pos * volSegs.length / Math.max(1, chapters.length))) === segIdx)
        .map(c => c.index + 1)
      : chapters.slice(-1).map(c => c.index + 1)
    const pick = pickPlantChapter({
      segmentChapters,
      volumeChapters: chapters.map(c => c.index + 1)
    })
    if ('skip' in pick) {
      pushLog(`暗线补写跳过 ${miss.key}：${pick.skip}`)
      continue
    }
    const chapter = chapters.find(c => c.index + 1 === pick.chapter)
    if (!chapter) continue""")

# 3) 字数只有下限没有上限——翻倍重写照样收下
rep("      if (body.length < chapter.content.length * 0.8) continue  // 补写变缩写，不收",
    "      // 上下限都要卡：只有下限时，把整章翻倍重写照样能通过（补写是外科手术不是重写）"
    + NL + "      if (body.length < chapter.content.length * 0.8) continue  // 补写变缩写，不收"
    + NL + "      if (body.length > chapter.content.length * 1.25) {"
    + NL + "        pushLog(`暗线补写弃用 ${miss.key}：改动过大（${chapter.content.length} → ${body.length} 字），已按外科手术标准打回`)"
    + NL + "        continue"
    + NL + "      }")

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok')
