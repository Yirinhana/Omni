// G5 real-book acceptance: isolated workspace, 3 volumes / 15 chapters, full G1-G5 evidence.
import fs from 'node:fs'
import path from 'node:path'

const CDP = 'http://127.0.0.1:9223'
const TEST_ROOT = process.env.NOVGEN_TEST_ROOT || 'D:/Omni-Factory/novgen-g5-test-workspace-v6'
const OUTPUT_ROOT = 'D:/Omni-Factory/shared_workspace/novgen_spike'
const RUN_LABEL = process.env.NOVGEN_RUN_LABEL || 'v6'
const STATE_FILE = path.join(TEST_ROOT, 'auto_novel_state.json')
const EXPECT_CHAPTERS = 15
const MARKER = '一颗会呼吸的上古兽核'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

let socket
let messageId = 0
const pending = new Map()

async function connect() {
  const targets = await (await fetch(`${CDP}/json/list`)).json()
  const page = targets.find(target => target.type === 'page' && /tauri|localhost/.test(target.url))
  if (!page) throw new Error('找不到 NovGen 的 CDP page target')
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (!message.id || !pending.has(message.id)) return
    pending.get(message.id)(message)
    pending.delete(message.id)
  }
}

function send(method, params = {}) {
  const id = ++messageId
  return new Promise(resolve => {
    pending.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evalJs(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (response.result?.exceptionDetails) throw new Error(`页面脚本异常：${JSON.stringify(response.result.exceptionDetails).slice(0, 400)}`)
  return response.result?.result?.value
}

async function sendChat(text) {
  const result = await evalJs(`(async () => {
    const textarea = document.querySelector('textarea.input-textarea')
    if (!textarea) return 'no-textarea'
    textarea.value = ${JSON.stringify(text)}
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const button = document.querySelector('button.send-btn-round')
    if (!button || button.disabled) return 'disabled'
    button.click()
    return 'sent'
  })()`)
  if (result !== 'sent') throw new Error(`发送开书指令失败：${result}`)
}

async function clickButtonByText(text) {
  return evalJs(`(() => {
    const button = [...document.querySelectorAll('button')]
      .find(item => item.textContent.trim().includes(${JSON.stringify(text)}) && !item.disabled)
    if (!button) return false
    button.click()
    return true
  })()`)
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function readState() {
  return readJson(STATE_FILE)
}

function parseRevealVolume(value) {
  const text = String(value || '')
  const arabic = text.match(/第\s*(\d+)\s*卷/)?.[1] || text.match(/卷\s*(\d+)/)?.[1]
  if (arabic) return Number(arabic)
  const cn = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
  const match = text.match(/第\s*([一二两三四五六七八九十])\s*卷/) || text.match(/卷\s*([一二两三四五六七八九十])/) 
  if (match) return cn[match[1]] || 999
  return /末卷|终卷|结局|大结局/.test(text) ? 999 : 999
}

function markers(value) {
  return String(value || '').split(/[，。；、！？：\s]/).map(item => item.trim()).filter(item => item.length >= 6).slice(0, 3)
}

function chapterVolume(finalState, chapterIndex) {
  let start = 0
  for (let index = 0; index < (finalState.volumes || []).length; index++) {
    const length = finalState.volumes[index].chapters_target || finalState.volumes[index].chapters?.length || 0
    if (chapterIndex < start + length) return finalState.volumes[index].number || index + 1
    start += length
  }
  return (finalState.volumes || []).length || 1
}

function directLeaks(finalState) {
  const leaks = []
  const canon = finalState.canon || {}
  for (const chapter of finalState.chapters || []) {
    const text = chapter.content || ''
    const volumeNumber = chapterVolume(finalState, chapter.index)
    for (const mystery of canon.mysteries || []) {
      if (volumeNumber >= parseRevealVolume(mystery.revealBy)) continue
      for (const marker of markers(mystery.answer)) if (text.includes(marker)) leaks.push(`第${chapter.index + 1}章提前谜底:${marker}`)
    }
    for (const event of canon.darkLine || []) {
      for (const marker of markers(event.mask?.readerBlind)) if (text.includes(marker)) leaks.push(`第${chapter.index + 1}章readerBlind:${event.id}:${marker}`)
      if (volumeNumber < parseRevealVolume(event.revealBy)) {
        for (const marker of markers(event.truth)) if (text.includes(marker)) leaks.push(`第${chapter.index + 1}章提前truth:${event.id}:${marker}`)
      }
    }
    for (const marker of markers(canon.villainPlan?.truePlan)) if (text.includes(marker)) leaks.push(`第${chapter.index + 1}章truePlan:${marker}`)
  }
  return [...new Set(leaks)]
}

function containsForbiddenLedgerKey(value) {
  if (Array.isArray(value)) return value.some(containsForbiddenLedgerKey)
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([key, child]) => key === 'truth' || key === 'readerBlind' || containsForbiddenLedgerKey(child))
}

function proseRhythm(content) {
  const paragraphs = String(content || '').split(/\n+/).map(text => text.trim()).filter(Boolean)
  let narrative = 0
  let short = 0
  let run = 0
  let maxRun = 0
  for (const paragraph of paragraphs) {
    const compact = paragraph.replace(/\s+/g, '')
    if ([8220, 12300, 12302, 34].includes(compact.charCodeAt(0))) {
      run = 0
      continue
    }
    narrative++
    if (compact.length <= 12) {
      short++
      run++
      maxRun = Math.max(maxRun, run)
    } else {
      run = 0
    }
  }
  const ratio = narrative ? short / narrative : 0
  return { ratio: Number(ratio.toFixed(3)), maxRun, fragmented: narrative >= 20 && (ratio > 0.62 || maxRun >= 8) }
}

function proseCharacters(content) {
  return Array.from(String(content || '').replace(/\s+/g, '')).length
}

function buildAcceptance(finalState, elapsedMinutes) {
  const canon = finalState.canon || {}
  const volumes = finalState.volumes || []
  const chapters = finalState.chapters || []
  const audits = finalState.volumePlotLineAudits || []
  const ledger = finalState.plotIntersectionLedger || []
  const grillReports = finalState.grillReports || {}
  const foreshadowStore = readJson(path.join(TEST_ROOT, 'foreshadow.json'), {})
  const bookId = `book_${String(finalState.startedAt || '').replace(/[:.\-TZ]/g, '').slice(0, 14)}`
  const skillReportFile = path.join(TEST_ROOT, 'books', bookId, 'skill_report.json')
  const leaks = directLeaks(finalState)
  const longParagraphs = chapters.flatMap(chapter => String(chapter.content || '').split(/\n+/).filter(paragraph => paragraph.trim().length > 100)).length
  // 与生产硬闸 CONTRAST_FRAME_RE 同款（验收不再误报：'连猎人都不是'这种好台词不再算 AI 腔）
  const CONTRAST_FRAME_RE = /(?:不是|并非)[^。！？\n，]{1,30}[。！？\n]\s*(?:而?是|那是|只是)[^。！？\n]{1,30}|(?:不是|并非)[^。！？\n]{1,30}(?:，|,|；|;|——|—|-)\s*(?:而是|而只是|那是|只是|是)[^。！？\n]{1,30}|(?:不是|并非)[^。！？\n]{1,30}，也不是[^。！？\n]{1,30}/g
  const contrastFrames = chapters.reduce((sum, chapter) => sum + (String(chapter.content || '').match(CONTRAST_FRAME_RE) || []).length, 0)
  const rhythm = chapters.map(chapter => proseRhythm(chapter.content))
  const fragmentedChapters = rhythm.flatMap((report, index) => report.fragmented ? [{ chapter: index + 1, ...report }] : [])
  const chapterLengths = chapters.map(chapter => Number(chapter.wordCount || proseCharacters(chapter.content)))
  const expectedLedgerEntries = audits.reduce((sum, audit) => sum + Number(audit.targetCount || 0), 0)
  const checks = {
    completed15Chapters: finalState.phase === 'completed' && chapters.length === EXPECT_CHAPTERS,
    seedHardConstraintsPreserved: finalState.seed?.targetChapters === 15
      && finalState.seed?.targetWordsPerChapter === 1800
      && finalState.seed?.targetVolumes === 3
      && JSON.stringify(finalState.seed?.volumeChapterTargets) === JSON.stringify([5, 5, 5]),
    threeVolumes: volumes.length === 3 && volumes.every(volume => volume.chapters_target === 5),
    canonHasBrightDarkAndForeshadow: (canon.brightLine || []).length > 0 && (canon.darkLine || []).length > 0 && (canon.foreshadowPlan || []).length > 0,
    volumesHaveSegments: volumes.length > 0 && volumes.every(volume => Array.isArray(volume.segments) && volume.segments.length > 0),
    grillRan: ['canon', 'outline'].every(scope => Number(grillReports[scope]?.rounds || 0) > 0),
    autoDecisionsResolved: ['canon', 'outline'].every(scope => !(grillReports[scope]?.authorDecisions || []).length || grillReports[scope]?.decisionResolution?.mode === 'auto-recommended'),
    allVolumesAudited: audits.length === volumes.length && volumes.every(volume => audits.some(audit => audit.volumeNumber === volume.number)),
    auditsStructurallyComplete: audits.every(audit => audit.exposedCount + audit.missedCount === audit.targetCount),
    auditsHaveNoExecutionFailure: audits.every(audit => audit.executionFailed !== true && !audit.issues.some(issue => issue.includes('Auditor 未完成'))),
    allAuditsPassed: audits.every(audit => audit.status === 'passed'),
    ledgerCoversEveryIntersection: ledger.length === expectedLedgerEntries,
    ledgerContainsNoHiddenKeys: !containsForbiddenLedgerKey(ledger),
    noDirectHiddenLeaks: leaks.length === 0,
    noContrastFrames: contrastFrames === 0,
    proseRhythmAcceptable: fragmentedChapters.length === 0,
    chapterLengthsWithinHardRange: chapterLengths.every(length => length >= 1440 && length <= 2160),
    foreshadowLedgerWritten: Object.values(foreshadowStore).some(value => Array.isArray(value) && value.length > 0),
    skillReportWritten: fs.existsSync(skillReportFile)
  }
  return {
    generatedAt: new Date().toISOString(),
    elapsedMinutes,
    marker: MARKER,
    bookId,
    summary: {
      phase: finalState.phase,
      chapters: chapters.length,
      volumes: volumes.length,
      words: chapters.reduce((sum, chapter) => sum + Number(chapter.wordCount || 0), 0),
      chapterLengths,
      longParagraphs,
      contrastFrames,
      fragmentedChapters,
      directHiddenLeaks: leaks,
      grillReports: Object.fromEntries(['canon', 'outline'].map(scope => [scope, {
        rounds: grillReports[scope]?.rounds || 0,
        repairs: grillReports[scope]?.repairs || 0,
        converged: grillReports[scope]?.converged,
        unresolvedHigh: grillReports[scope]?.unresolvedHigh,
        authorDecisions: (grillReports[scope]?.authorDecisions || []).length,
        decisionResolution: grillReports[scope]?.decisionResolution?.mode || null
      }])),
      audits,
      ledgerEntries: ledger.length,
      skillReportFile
    },
    checks,
    passed: Object.values(checks).every(Boolean)
  }
}

async function main() {
  fs.mkdirSync(OUTPUT_ROOT, { recursive: true })
  await connect()
  await evalJs(`location.hash = '#/agent'`)
  await sleep(2500)

  const pill = await evalJs(`document.querySelector('.approval-pill')?.textContent.trim() || ''`)
  console.log('[mode]', pill)
  if (!pill.includes('完全')) {
    await evalJs(`document.querySelector('.approval-pill')?.click()`)
    await sleep(1000)
  }
  const modeAfter = await evalJs(`document.querySelector('.approval-pill')?.textContent.trim() || ''`)
  if (!modeAfter.includes('完全')) throw new Error(`无法切到完全访问：${modeAfter}`)

  let confirmed = await clickButtonByText('种子无误，落种') || await clickButtonByText('确认发车')
  if (!confirmed) {
    await sendChat(`我要开一本真正用于验收的新书。故事：废土上人人靠猎杀辐射兽换命，最废柴的猎人陈炬在绝境里吞下${MARKER}，从此他杀的每一只兽都爆出别人看不见的装备——开篇第一章就要他反杀围猎他的老牌猎人队。番茄无敌流爽文，开篇即爽，战斗干脆，升级有数，反派欠揍，主角有底线但不圣母。全书严格 3 卷 15 章，每卷 5 章，每章约 2200 字，番茄节奏。结局、谜底和代价先写死，明暗线要按卷交汇。你和顾问自行做完全访问决策，不要再问我，直接给开书种子。`)
    console.log('[seed] command sent')
    for (let attempt = 0; attempt < 180; attempt++) {
      await sleep(3000)
      if (await clickButtonByText('种子无误，落种') || await clickButtonByText('确认发车')) {
        confirmed = true
        break
      }
    }
  } else {
    console.log('[seed] reused existing confirmation card')
  }
  if (!confirmed) throw new Error('10 分钟内没有出现种子确认卡')
  console.log('[seed] first confirmation accepted')

  let pipelineStarted = false
  for (let attempt = 0; attempt < 180; attempt++) {
    const state = readState()
    if (String(state?.seed?.seedSentence || '').includes(MARKER)) {
      pipelineStarted = true
      break
    }
    await clickButtonByText('确认发车')
    await sleep(3000)
  }
  if (!pipelineStarted) throw new Error('10 分钟内开工单未能启动管线')
  console.log('[seed] pipeline started')

  const started = Date.now()
  const deadline = started + 4.5 * 60 * 60 * 1000
  let last = ''
  let finalState = null
  while (Date.now() < deadline) {
    await sleep(5000)
    const state = readState()
    if (!state || !String(state.seed?.seedSentence || '').includes(MARKER)) continue
    const progress = `${state.phase}|${(state.chapters || []).length}|${state.currentVolumeIndex}`
    if (progress !== last) {
      console.log(`[progress] ${((Date.now() - started) / 60000).toFixed(1)}m phase=${state.phase} chapters=${(state.chapters || []).length}/${state.totalChapters || EXPECT_CHAPTERS} volume=${(state.currentVolumeIndex || 0) + 1}`)
      last = progress
    }
    if (state.phase === 'completed' && (state.chapters || []).length >= EXPECT_CHAPTERS) {
      finalState = state
      break
    }
    if (state.phase === 'error' || state.phase === 'insufficient-balance') throw new Error(`${state.phase}: ${state.lastError || (state.errors || []).at(-1) || '未知错误'}`)
    if (state.phase?.startsWith('awaiting')) throw new Error(`完全访问模式意外停靠：${state.phase}`)
  }
  if (!finalState) throw new Error('4.5 小时内未完成 15 章')

  const elapsedMinutes = Number(((Date.now() - started) / 60000).toFixed(1))
  const acceptance = buildAcceptance(finalState, elapsedMinutes)
  const reading = (finalState.chapters || []).map((chapter, index) => `第${index + 1}章 ${chapter.title || ''}\n\n${chapter.content || ''}`).join('\n\n\n')
  const reportFile = path.join(OUTPUT_ROOT, `g5-15-chapter-acceptance-${RUN_LABEL}.json`)
  const readingFile = path.join(OUTPUT_ROOT, `g5-15-chapter-reading-${RUN_LABEL}.txt`)
  fs.writeFileSync(reportFile, JSON.stringify(acceptance, null, 2), 'utf8')
  fs.writeFileSync(readingFile, reading, 'utf8')
  console.log('[result]', JSON.stringify(acceptance, null, 2))
  console.log('[files]', reportFile, readingFile)
  socket.close()
  if (!acceptance.passed) process.exitCode = 2
}

main().catch(error => {
  console.error('[FAIL]', error.stack || error.message)
  process.exit(1)
})
