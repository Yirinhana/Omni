import { describe, it, expect } from 'vitest'
import {
  filterThinkingContent,
  parseCharacterBlock,
  parseCharactersFromDirectorOutput,
  parseScenesFromDirectorOutput,
  sanitizeScene,
  validateScene
} from './productionParsers'

describe('filterThinkingContent', () => {
  it('strips <thinking> blocks', () => {
    const out = filterThinkingContent('<thinking>推理内容</thinking>正文')
    expect(out).toBe('正文')
  })

  it('strips <reasoning> blocks', () => {
    const out = filterThinkingContent('<reasoning>x</reasoning>正文')
    expect(out).toBe('正文')
  })

  it('strips MiniMax bracketed status', () => {
    const out = filterThinkingContent('【现在状态：心情复杂】\n"你好。"')
    expect(out).toContain('你好')
    expect(out).not.toContain('现在状态')
  })

  it('drops "用户要求…" prompt echo lines', () => {
    const out = filterThinkingContent('用户要求我扮演林黛玉演绎悲伤\n"我不明白。"')
    expect(out).toBe('"我不明白。"')
  })

  it('keeps dialogue that begins with 我 but is short and quoted', () => {
    const out = filterThinkingContent('"我需要走了。"')
    expect(out).toBe('"我需要走了。"')
  })

  it('leaves plain narration alone', () => {
    const src = '林黛玉抬起头，看向窗外的月光。'
    expect(filterThinkingContent(src)).toBe(src)
  })

  it('collapses excess blank lines', () => {
    expect(filterThinkingContent('a\n\n\n\nb')).toBe('a\n\nb')
  })
})

describe('parseCharacterBlock', () => {
  it('extracts name and drops parenthesized alias', () => {
    const char = parseCharacterBlock('{姓名:伊琳娜（伊琳娜·冯·奥斯特雷克）}\n性格：冷静', '主角', 'actor_a')
    expect(char?.name).toBe('伊琳娜')
    expect(char?.role).toBe('主角')
    expect(char?.actor).toBe('actor_a')
  })

  it('handles unclosed alias parenthesis inside a closed name block', () => {
    // 姓名块本身闭合 { ... }，但内部别名括号未闭合
    const char = parseCharacterBlock('{姓名:伊琳娜（伊琳娜}', '主角', 'actor_a')
    expect(char?.name).toBe('伊琳娜')
  })

  it('returns null when no name field', () => {
    expect(parseCharacterBlock('性格：冷静', '主角', 'actor_a')).toBeNull()
  })
})

describe('parseCharactersFromDirectorOutput', () => {
  it('parses standard three-section input', () => {
    const input = [
      '===演员A===',
      '{姓名:林黛玉}',
      '性格：多愁善感',
      '',
      '===演员B===',
      '{姓名:贾宝玉}',
      '性格：痴情',
      '',
      '===龙套===',
      '{姓名:紫鹃}',
      '性格：忠诚'
    ].join('\n')

    const chars = parseCharactersFromDirectorOutput(input)
    expect(chars.map(c => c.name)).toEqual(['林黛玉', '贾宝玉', '紫鹃'])
    expect(chars.map(c => c.actor)).toEqual(['actor_a', 'actor_b', 'extra'])
  })

  it('does not leak Actor A block into 龙套 when B section is missing', () => {
    // 已知 bug：actorAMatch 的 lookahead 只列了 ===演员B===，
    // 当 B 缺席时贪心到 $，把 龙套 也吃掉，导致 龙套角色被重复解析成主角。
    const input = [
      '===演员A===',
      '{姓名:林黛玉}',
      '',
      '===龙套===',
      '{姓名:小厮甲}'
    ].join('\n')

    const chars = parseCharactersFromDirectorOutput(input)
    const names = chars.map(c => c.name)
    // 每个名字最多出现一次
    const dupes = names.filter((n, i) => names.indexOf(n) !== i)
    expect(dupes).toEqual([])
    // 小厮甲 必须归入 龙套（extra 槽），不能被误判为 actor_a
    const xiaosi = chars.find(c => c.name === '小厮甲')
    expect(xiaosi?.actor).toBe('extra')
  })

  it('falls back to positional assignment when no section markers exist', () => {
    const input = '{姓名:甲}\n\n{姓名:乙}\n\n{姓名:丙}'
    const chars = parseCharactersFromDirectorOutput(input)
    expect(chars.map(c => c.name)).toEqual(['甲', '乙', '丙'])
    expect(chars.map(c => c.actor)).toEqual(['actor_a', 'actor_b', 'extra'])
  })

  it('strips thinking content before parsing', () => {
    const input = [
      '<thinking>我需要设计三个角色</thinking>',
      '===演员A===',
      '{姓名:张三}'
    ].join('\n')

    const chars = parseCharactersFromDirectorOutput(input)
    expect(chars.map(c => c.name)).toEqual(['张三'])
  })

  it('returns empty array on empty input', () => {
    expect(parseCharactersFromDirectorOutput('')).toEqual([])
  })
})

describe('parseScenesFromDirectorOutput', () => {
  it('parses standard ===场景N=== format', () => {
    const input = [
      '===场景1===',
      '标题：初见',
      '描述：黛玉入贾府',
      '事件：',
      '1. 黛玉下轿',
      '2. 与老太太相见',
      '需要角色：林黛玉,贾母',
      '',
      '===场景2===',
      '标题：读诗',
      '描述：宝黛共读',
      '事件：',
      '1. 宝玉念诗',
      '需要角色：宝玉,黛玉'
    ].join('\n')

    const scenes = parseScenesFromDirectorOutput(input)
    expect(scenes).toHaveLength(2)
    expect(scenes[0].title).toBe('初见')
    expect(scenes[0].events).toHaveLength(2)
    expect(scenes[1].title).toBe('读诗')
  })

  it('parses JSON format when present', () => {
    const input = JSON.stringify({
      scenes: [
        { title: 'A', description: 'x', events: ['e1'], requiredChars: ['甲'] },
        { title: 'B', description: 'y', events: ['e2'], requiredChars: ['乙'] }
      ]
    })
    const scenes = parseScenesFromDirectorOutput(input)
    expect(scenes.map(s => s.title)).toEqual(['A', 'B'])
  })

  it('falls back to 第N集 layout when ===场景=== absent', () => {
    // Layer 2 fallback 过滤 <=8 字的短行以去噪，事件写得够长才会被采纳
    const input = [
      '第一集：初见',
      '- 黛玉下轿，怯生生地打量四周的雕梁画栋',
      '- 拜见贾母，众人围拢寒暄',
      '第二集：读诗',
      '- 宝玉念起会真记，黛玉在一旁静听',
      '- 黛玉和词，两人相视一笑'
    ].join('\n')

    const scenes = parseScenesFromDirectorOutput(input)
    expect(scenes.length).toBeGreaterThanOrEqual(2)
    expect(scenes[0].title).toBe('初见')
  })

  it('returns empty array on empty input', () => {
    expect(parseScenesFromDirectorOutput('')).toEqual([])
  })
})

describe('validateScene + sanitizeScene', () => {
  it('rejects scenes whose title still contains raw ===场景 markers', () => {
    const scene = { title: '===场景1===', description: 'x', events: ['e'], requiredChars: [] }
    expect(validateScene(scene)).toBe(false)
  })

  it('rejects scenes whose title is a markdown title marker', () => {
    const scene = { title: '**标题**', description: 'x', events: ['e'], requiredChars: [] }
    expect(validateScene(scene)).toBe(false)
  })

  it('sanitize strips markdown bold and leading marker', () => {
    const scene = {
      title: '===场景1=== **标题**：初见',
      description: '**描述**：黛玉入贾府',
      events: ['**事件** 下轿', '  正常事件  '],
      requiredChars: []
    }
    const clean = sanitizeScene(scene)
    expect(clean.title).not.toContain('**')
    expect(clean.title).not.toContain('===场景')
    expect(clean.description).not.toContain('**')
  })
})
