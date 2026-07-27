// 直接跑 checkPlotLines / checkStoryEngine / checkCharacterEngines 看 v48 canon 到底违规在哪。
import fs from 'node:fs'
import path from 'node:path'

const dir = 'D:/Omni-Factory/novgen-g5-test-workspace-v51/books'
const book = fs.readdirSync(dir)[0]
const canon = JSON.parse(fs.readFileSync(path.join(dir, book, 'story_canon.json'), 'utf8'))

const { checkPlotLines, checkStoryEngine, checkCharacterEngines } = await import('../src/utils/plotLines.ts')
const all = [
  ...checkPlotLines(canon).map(v => ['plotLines', v]),
  ...checkStoryEngine(canon).map(v => ['storyEngine', v]),
  ...checkCharacterEngines(canon).map(v => ['charEngine', v])
]
console.log(`共 ${all.length} 项违规`)
for (const [src, v] of all) console.log(` [${src}] ${v}`)
