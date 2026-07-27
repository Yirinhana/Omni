import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:70])
    s = s.replace(old, new)


# 1) 模块级过载重试预算
rep("let runSeq = 0",
    "let runSeq = 0" + NL
    + "/** 供应商过载（529/429）的整线退避预算。v50 实测：定调层一次 529 直接杀书——" + NL
    + " *  卷展开早有 45s 退避续命，其余相位却没有，一次网络抖动就报废整本。 */" + NL
    + "const MAX_OVERLOAD_RETRIES = 4" + NL
    + "const OVERLOAD_BACKOFF_MS = 60_000" + NL
    + "let overloadRetries = 0")

# 2) 外层 catch 里加退避续跑
rep("""    const kind = classifyErrorKind(msg)
    if (kind === 'insufficient-balance') {
      state.value.phase = 'insufficient-balance'
      state.value.lastError = msg
      pushLog(`余额/额度不足：${msg}。已保存进度，充值后点"继续"。`)
    } else {""",
    """    const kind = classifyErrorKind(msg)
    // 供应商临时过载：整线退避续跑，别让一次 529 报废整本书（v50 实测死在定调层）。
    // runSeq 世代隔离保证重入安全：新一代接管后，本代 finally 会认出自己已过期不误清 running。
    if (kind === 'overloaded' && overloadRetries < MAX_OVERLOAD_RETRIES) {
      overloadRetries++
      state.value.lastError = msg
      pushLog(`供应商过载，${OVERLOAD_BACKOFF_MS / 1000}s 后自动续跑（第 ${overloadRetries}/${MAX_OVERLOAD_RETRIES} 次）：${msg.slice(0, 80)}`)
      await persistState()
      await new Promise(r => setTimeout(r, OVERLOAD_BACKOFF_MS))
      if (stale()) return
      void runPipeline()
      return
    }
    if (kind === 'insufficient-balance') {
      state.value.phase = 'insufficient-balance'
      state.value.lastError = msg
      pushLog(`余额/额度不足：${msg}。已保存进度，充值后点"继续"。`)
    } else {""")

# 3) 有实质进展就把预算还回去（长书不该被前期的抖动耗尽额度）
rep("""        state.value.chapters = [...state.value.chapters, finished]
        state.value.progress = (i + 1) / state.value.totalChapters""",
    """        state.value.chapters = [...state.value.chapters, finished]
        state.value.progress = (i + 1) / state.value.totalChapters
        overloadRetries = 0  // 写成一章即视为恢复正常，把退避预算还回去""")

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok')
