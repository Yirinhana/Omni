import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)


# 1) 保留最后一稿；轮次 2 → 3
rep("""      const violations = checkTuningDoc(doc)
      if (!violations.length) return doc
      lastErr = violations.join('；')
      feedback = `【上次定调有 ${violations.length} 处不达标，本次必须逐条修正】${String.fromCharCode(10)}${violations.map(v => '- ' + v).join(String.fromCharCode(10))}`
      pushLog(`定调第 ${attempt}/2 次不达标（${violations.length} 处），带清单重试`)""",
    """      const violations = checkTuningDoc(doc)
      if (!violations.length) return doc
      lastDoc = doc   // 留住最后一稿：轮尽也不该让整本书归零（见下方说明）
      lastErr = violations.join('；')
      feedback = `【上次定调有 ${violations.length} 处不达标，本次必须逐条修正】${String.fromCharCode(10)}${violations.map(v => '- ' + v).join(String.fromCharCode(10))}`
      pushLog(`定调第 ${attempt}/${TUNING_ATTEMPTS} 次不达标（${violations.length} 处），带清单重试`)""")

rep("      pushLog(`定调第 ${attempt}/2 次失败：${lastErr.slice(0, 100)}`)",
    "      pushLog(`定调第 ${attempt}/${TUNING_ATTEMPTS} 次失败：${lastErr.slice(0, 100)}`)")

# 2) 轮尽不再杀书：有稿就带着高危继续（与拷问闸同款语义）
rep("  throw new Error(`定调两次尝试均不达标：${lastErr}`)",
    """  // ★ 轮尽不杀书（v52 实测教训）：定调曾是全管线**唯一**会因质量不达标而报废整本书的闸——
  // 拷问轮尽是红标放行、校雠仍高危是红标放行、动机硬闸只触发本章重写，就它 throw 掉整本。
  // v52 因「两个元素是装饰标签」在 4.3 分钟零章产出，与 529 过载杀书是同一类可用性事故。
  // 调用处本来就有 checkTuningDoc + 逐条记日志——设计意图就是"记录违规、继续走"，
  // 是这里的 throw 把它短路了。现在带着最后一稿与高危继续，由调用处的既有日志与
  // step 停靠让公子定夺（与 G1「轮尽未闭环：auto 放行但红标」完全一致）。
  if (lastDoc) {
    pushLog(`【高危】定调 ${TUNING_ATTEMPTS} 轮仍不达标，带病继续（公子请在定调闸门过目）：${lastErr.slice(0, 120)}`)
    return lastDoc
  }
  // 一稿都没拿到（结构全坏）才是真的走不下去
  throw new Error(`定调 ${TUNING_ATTEMPTS} 次均未产出可用文档：${lastErr}`)""")

# 3) 声明 lastDoc 与轮次常量
rep("""async function buildTuningDoc(seed: AutoNovelSeed): Promise<TuningDoc> {
  // 元素提取（小调用，失败降级用种子前 6 词）""",
    """/** 定调重试轮次（轮尽不杀书，见函数尾部说明） */
const TUNING_ATTEMPTS = 3

async function buildTuningDoc(seed: AutoNovelSeed): Promise<TuningDoc> {
  let lastDoc: TuningDoc | null = null
  // 元素提取（小调用，失败降级用种子前 6 词）""")

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok')
