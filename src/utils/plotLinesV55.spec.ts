import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { checkPlotLines } from './plotLines'

/** v55 真书诊断夹具：只打印违规清单，判"是真缺陷还是误报"用。 */
const ROOT = 'D:/Omni-Factory/novgen-v55/books'

describe('v55 真书 plotLine 诊断', () => {
  it('打印违规清单', () => {
    if (!fs.existsSync(ROOT)) return
    const dir = fs.readdirSync(ROOT)[0]
    const st = JSON.parse(fs.readFileSync(`${ROOT}/${dir}/auto_novel_state.json`, 'utf8'))
    const v = checkPlotLines(st.canon)
    console.log('\n违规 ' + v.length + ' 项：')
    for (const x of v) console.log('  - ' + String(x).slice(0, 140))
    expect(Array.isArray(v)).toBe(true)
  })
})
