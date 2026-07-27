import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)


# 1) 动机审计可注入 stream 客户端
rep("""async function auditChapterMotivation(
  chapterText: string,
  chapter: AutoOutlineChapter,
  volumeIndex: number
): Promise<MotivationAuditResult> {""",
    """async function auditChapterMotivation(
  chapterText: string,
  chapter: AutoOutlineChapter,
  volumeIndex: number,
  client = streamClient
): Promise<MotivationAuditResult> {""")

start = s.index('async function auditChapterMotivation(')
end = s.index(NL + '}' + NL, start)
body = s[start:end].replace('streamClient.reset()', 'client.reset()').replace('await streamClient.invokeStream(', 'await client.invokeStream(')
s = s[:start] + body + s[end:]

# 2) 插入统一编排函数（放在 enforceChapterConsistency 之前）
orchestrator = io.open('scratchpad/quality_orchestrator.ts.txt', encoding='utf-8').read()
anchor = 'async function enforceChapterConsistency('
assert s.count(anchor) == 1
s = s.replace(anchor, '/** 质量闸最多几轮（末轮只复核不返工） */' + NL + 'const MAX_QUALITY_ROUNDS = 2' + NL + NL
              + orchestrator + NL + anchor)

# 3) 替换调用区块
a = s.index('          candidate = await enforceChapterMotivation(')
b = s.index('          written = candidate', a)
old_block = s[a:b]

new_block = """          // 情绪节奏红线（确定性，只红标）
          const flatlines = checkEmotionFlatlines(candidate.body)
          trackProgramGate('emotionFlatline', flatlines.length)
          for (const f of flatlines) pushLog(`情绪节奏红线⚠ ${f}`)

          // 句长节奏返工（独立于三审：确定性触发，改的是文风不是内容）
          if (needsRhythmRework(candidate.body)) {
            const before = analyzeSentenceRhythm(candidate.body)
            pushLog(`第${i + 1}章句长塌陷（长句 ${(before.longRatio * 100).toFixed(1)}%／中位 ${before.median} 字），定向返工一次`)
            try {
              const retry = await callChronicler(chapter, act, actIndex, outline, state.value.chapters, seed.targetWordsPerChapter, chronicerExtras, seed, buildRhythmDirective(before))
              if (state.value.canon) retry.body = correctChapterAgainstCanon(retry.body, state.value.canon).corrected
              retry.body = fixParagraphStyle(retry.body).fixed
              const after = analyzeSentenceRhythm(retry.body)
              const gap = (r: { longRatio: number }) => Array.from({ length: Math.max(0, Math.round((0.22 - r.longRatio) * 100)) }, (_, k) => String(k))
              const choice = pickCleanerDraft(
                { artifact: candidate, violations: gap(before) },
                { artifact: retry, violations: gap(after) }
              )
              candidate = choice.artifact
              pushLog(choice.improved
                ? `第${i + 1}章句长返工：长句 ${(before.longRatio * 100).toFixed(1)}% → ${(after.longRatio * 100).toFixed(1)}%，中位 ${before.median} → ${after.median}，采纳返工稿`
                : `第${i + 1}章句长返工未改善（长句 ${(after.longRatio * 100).toFixed(1)}%），沿用原稿`)
            } catch (e: any) {
              pushLog(`第${i + 1}章句长返工失败（沿用原稿）：${e?.message || e}`)
            }
          }

          // ★ 三审并发 + 合并成一次返工（取代原来动机/情绪/校雠各审各改的三条串行链）
          const quality = await enforceChapterQuality(
            i, candidate, chapter, act, actIndex, outline, state.value.chapters,
            seed.targetWordsPerChapter, chronicerExtras, seed, state.value.currentVolumeIndex
          )
          candidate = { body: quality.body, summary: quality.summary }

          // 留档：校雠逐章记录（v46 教训——只进技能报告聚合数字就无法事后判误报）
          if (quality.consistency) {
            const blockingBefore = blockingConsistencyIssues(quality.consistency).length
            state.value.consistencyAudits = [
              ...state.value.consistencyAudits.filter(item => item.chapterIndex !== i),
              buildConsistencyAuditRecord({ chapterIndex: i, audit: quality.consistency, reworked: false, blockingBefore })
            ]
          }
          // 留档：情绪核销
          if (quality.emotion && !quality.emotion.degraded && quality.emotion.beats.length) {
            const missed = undeliveredBeats(quality.emotion)
            const tally = satisfactionTally(quality.emotion)
            state.value.emotionAudits.push({
              chapterIndex: i + 1,
              volumeNumber: state.value.currentVolumeIndex + 1,
              declared: tally.declared,
              delivered: tally.delivered,
              missedBeats: missed.map(b => `第${b.index}拍 ${b.emotion}`),
              flatlines: flatlines.length
            })
          }
"""

s = s[:a] + new_block + s[b:]
io.open(p, 'w', encoding='utf-8', newline='').write(s)
io.open('scratchpad/_old_block_backup.txt', 'w', encoding='utf-8').write(old_block)
print('ok; 替换了', old_block.count(NL), '行')
