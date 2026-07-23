import { describe, it, expect } from 'vitest'
import { parseAgentTurn, validateAction, escapeControlCharsInJsonStrings, synthesizeChoiceOptions, shouldAutoPackageBook, shouldAutoResolveAgentOptions, isExternalActionAllowed, preauthorizedExternalActions, parseRewriteCommand, parseRememberCommand } from './agentActions'

describe('escapeControlCharsInJsonStrings', () => {
  it('转义字符串内的裸换行/制表符，字符串外不动', () => {
    const raw = '{"reply":"第一段\n第二段","options":[]}'
    const fixed = escapeControlCharsInJsonStrings(raw)
    expect(fixed).toBe('{"reply":"第一段\\n第二段","options":[]}')
    expect(() => JSON.parse(fixed)).not.toThrow()
  })
  it('已转义的 \\n 不被二次转义', () => {
    const raw = '{"reply":"甲\\n乙"}'
    expect(escapeControlCharsInJsonStrings(raw)).toBe('{"reply":"甲\\n乙"}')
  })
})

describe('synthesizeChoiceOptions', () => {
  it('≥2 条"名字——说明"合成为选项，名字作 label', () => {
    const reply = '西幻路子多：\n\n废土漂流——末日残兵边打边走。\n蒸汽神都——工业撞魔法。\n血裔悲歌——王朝后裔流亡。\n\n公子看哪条？'
    const opts = synthesizeChoiceOptions(reply)
    expect(opts.length).toBe(3)
    expect(opts[0].label).toBe('废土漂流')
    expect(opts[0].send).toContain('废土漂流')
  })
  it('只有 1 条不合成（不算选择列表）', () => {
    expect(synthesizeChoiceOptions('灰域行商——西幻背景的行商流。公子看如何？')).toEqual([])
  })
  it('剥掉行首的编号/项目符号再取名字', () => {
    const reply = '1. 废土漂流——末日。\n2. 蒸汽神都——工业。'
    const opts = synthesizeChoiceOptions(reply)
    expect(opts.map(o => o.label)).toEqual(['废土漂流', '蒸汽神都'])
  })
  it('名字过长或含句读则跳过（多半是正文不是选项名）', () => {
    const reply = '这个世界很复杂，主角要经历很多——所以很难。\n另外还有一点是——也不好写。'
    expect(synthesizeChoiceOptions(reply)).toEqual([])
  })
  it('最多 4 条', () => {
    const reply = ['甲峰——a', '乙川——b', '丙原——c', '丁海——d', '戊林——e'].join('\n')
    expect(synthesizeChoiceOptions(reply).length).toBe(4)
  })
  it('剥掉名字里的 markdown 加粗星号', () => {
    const reply = '1. **契约囚徒**——立契折寿。\n2. **无名剑**——古战场醒来。'
    expect(synthesizeChoiceOptions(reply).map(o => o.label)).toEqual(['契约囚徒', '无名剑'])
  })
})

describe('parseAgentTurn 纯文本 fallback 也合成选项', () => {
  it('模型没套 JSON、直接吐 markdown 方向列表时仍合成', () => {
    const raw = '1. **契约囚徒**——立契折寿。\n2. **继承者**——灵堂躺着自己。\n3. **无名剑**——古战场醒来。'
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('契约囚徒')
    expect(t.options.length).toBe(3)
    expect(t.options[0].label).toBe('契约囚徒')
  })
})

describe('parseAgentTurn 选项合成兜底', () => {
  it('模型没给 options 但正文有选择列表时自动合成', () => {
    const raw = JSON.stringify({ reply: '两条路：\n废土漂流——末日。\n蒸汽神都——工业。\n哪条？', action: null, options: [] })
    const t = parseAgentTurn(raw)
    expect(t.options.length).toBe(2)
    expect(t.options[0].label).toBe('废土漂流')
  })
  it('模型自己给了 options 就不覆盖', () => {
    const raw = JSON.stringify({ reply: '甲——x\n乙——y', action: null, options: [{ label: '自定义', send: '选自定义' }] })
    const t = parseAgentTurn(raw)
    expect(t.options.length).toBe(1)
    expect(t.options[0].label).toBe('自定义')
  })
})

describe('parseAgentTurn salvage 路径也合成选项', () => {
  it('JSON 解析失败被抢救时，正文有方向列表仍合成可点选项', () => {
    // action 值为 undefined → 不是合法 JSON，修复也救不回 → 走 salvage
    const raw = '{"reply":"两条路：\n蒸汽神都——工业撞魔法。\n血裔悲歌——王朝流亡。","action":undefined}'
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('蒸汽神都')
    expect(t.options.length).toBe(2)
    expect(t.options[0].label).toBe('蒸汽神都')
  })
})

describe('parseAgentTurn 裸换行救回', () => {
  it('reply 含裸换行的 JSON 仍能解析出 options 与 action', () => {
    const raw = `{"reply":"给公子掂四条路子：\n\n废土漂流——末日残兵。\n深宫暗火——宫廷夺嫡。","action":null,"options":[{"label":"废土漂流","send":"就选废土漂流"},{"label":"深宫暗火","send":"就选深宫暗火"}]}`
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('废土漂流')
    expect(t.options.length).toBe(2)
    expect(t.options[0].label).toBe('废土漂流')
  })
})

describe('parseAgentTurn', () => {
  it('解析完整回合：reply + action + options', () => {
    const raw = JSON.stringify({
      reply: '好，下一章安排刺客。',
      action: { name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } },
      options: [{ label: '看看进度', send: '现在写到哪了' }]
    })
    const t = parseAgentTurn(raw)
    expect(t.reply).toBe('好，下一章安排刺客。')
    expect(t.action).toEqual({ name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } })
    expect(t.options).toEqual([{ label: '看看进度', send: '现在写到哪了' }])
    expect(t.problems).toEqual([])
  })

  it('markdown 代码块包裹也能解析（extractJsonFromText 宽容抽取）', () => {
    const raw = '```json\n{"reply":"收到","action":null,"options":[]}\n```'
    expect(parseAgentTurn(raw).reply).toBe('收到')
  })

  it('非 JSON 输出降级为纯文本 reply', () => {
    const t = parseAgentTurn('我直接说了，没按格式来。')
    expect(t.reply).toBe('我直接说了，没按格式来。')
    expect(t.action).toBeNull()
  })

  it('未知 action 丢弃并记 problem，reply 保留', () => {
    const t = parseAgentTurn(JSON.stringify({ reply: 'x', action: { name: 'delete_everything', args: {} } }))
    expect(t.action).toBeNull()
    expect(t.problems.some(p => p.includes('delete_everything'))).toBe(true)
  })

  it('options 过滤非法项且最多 4 个', () => {
    const t = parseAgentTurn(JSON.stringify({
      reply: 'x',
      options: [{ label: 'a', send: '1' }, { label: '' }, { label: 'b', send: '2' }, { label: 'c', send: '3' }, { label: 'd', send: '4' }, { label: 'e', send: '5' }]
    }))
    expect(t.options.length).toBe(4)
    expect(t.options[0]).toEqual({ label: 'a', send: '1' })
  })
})

describe('validateAction', () => {
  it('inject_viewpoint 校验 text 与 scope', () => {
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'chapter' })).toBeNull()
    expect(validateAction('inject_viewpoint', { text: '', scope: 'chapter' })).toContain('text')
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'book' })).toContain('scope')
  })
  it('update_volume_outline 校验卷号与指令', () => {
    expect(validateAction('update_volume_outline', { volumeNumber: 3, instruction: '改' })).toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 0, instruction: '改' })).not.toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 2, instruction: '' })).not.toBeNull()
  })
  it('set_volume_review 校验布尔', () => {
    expect(validateAction('set_volume_review', { enabled: true })).toBeNull()
    expect(validateAction('set_volume_review', { enabled: 'yes' })).not.toBeNull()
  })
  it('无参 action 直接通过', () => {
    expect(validateAction('pause_pipeline', {})).toBeNull()
    expect(validateAction('approve_volume', {})).toBeNull()
  })

  it('add_skill 校验 name 与 content', () => {
    expect(validateAction('add_skill', { name: '无cp铁律', content: '全书不写恋爱线' })).toBeNull()
    expect(validateAction('add_skill', { name: '', content: 'x' })).toContain('name')
    expect(validateAction('add_skill', { name: 'x', content: '' })).toContain('content')
  })

  it('remove_skill 校验 id', () => {
    expect(validateAction('remove_skill', { id: 'skill-1' })).toBeNull()
    expect(validateAction('remove_skill', {})).toContain('id')
  })

  it('toggle_skill 校验 id 与 enabled', () => {
    expect(validateAction('toggle_skill', { id: 'skill-1', enabled: false })).toBeNull()
    expect(validateAction('toggle_skill', { id: '', enabled: false })).toContain('id')
    expect(validateAction('toggle_skill', { id: 'skill-1', enabled: 'no' })).toContain('enabled')
  })

  it('update_role_config 校验 role 白名单', () => {
    expect(validateAction('update_role_config', { role: 'chronicler', provider: 'minimax' })).toBeNull()
    expect(validateAction('update_role_config', { role: 'not_a_role' })).toContain('role')
  })

  it('update_role_config 校验 provider 白名单', () => {
    expect(validateAction('update_role_config', { role: 'chronicler', provider: 'not_a_provider' })).toContain('provider')
    expect(validateAction('update_role_config', { role: 'chronicler' })).toBeNull()
  })

  it('update_role_config 校验 temperature/maxTokens 类型', () => {
    expect(validateAction('update_role_config', { role: 'chronicler', temperature: 'hot' })).toContain('temperature')
    expect(validateAction('update_role_config', { role: 'chronicler', maxTokens: '8k' })).toContain('maxTokens')
    expect(validateAction('update_role_config', { role: 'chronicler', temperature: 0.7, maxTokens: 8192 })).toBeNull()
  })

  it('delete_book 校验 id', () => {
    expect(validateAction('delete_book', { id: 'book_123' })).toBeNull()
    expect(validateAction('delete_book', {})).toContain('id')
  })

  it('export_book 的 id 可选，给了必须是字符串', () => {
    expect(validateAction('export_book', {})).toBeNull()
    expect(validateAction('export_book', { id: 'book_123' })).toBeNull()
    expect(validateAction('export_book', { id: 123 })).toContain('id')
  })

  it('navigate_view 校验 view 白名单', () => {
    expect(validateAction('navigate_view', { view: 'reader' })).toBeNull()
    expect(validateAction('navigate_view', { view: 'refinery' })).toBeNull()
    expect(validateAction('navigate_view', { view: 'nope' })).toContain('view')
  })

  it('read_chapter 校验 number', () => {
    expect(validateAction('read_chapter', { number: 1 })).toBeNull()
    expect(validateAction('read_chapter', { number: 0 })).toContain('number')
    expect(validateAction('read_chapter', { number: 1.5 })).toContain('number')
    expect(validateAction('read_chapter', {})).toContain('number')
  })

  it('remember 校验 text', () => {
    expect(validateAction('remember', { text: '公子喜欢西幻' })).toBeNull()
    expect(validateAction('remember', { text: '' })).toContain('text')
  })

  it('forget 校验 id', () => {
    expect(validateAction('forget', { id: 'mem-1' })).toBeNull()
    expect(validateAction('forget', {})).toContain('id')
  })

  it('switch_profile 校验 profile', () => {
    expect(validateAction('switch_profile', { profile: 'wife' })).toBeNull()
    expect(validateAction('switch_profile', {})).toContain('profile')
  })

  it('rewrite_chapter 校验 number 与可选 instruction', () => {
    expect(validateAction('rewrite_chapter', { number: 5 })).toBeNull()
    expect(validateAction('rewrite_chapter', { number: 5, instruction: '打斗激烈些' })).toBeNull()
    expect(validateAction('rewrite_chapter', { number: 0 })).toContain('number')
    expect(validateAction('rewrite_chapter', { number: 1.5 })).toContain('number')
    expect(validateAction('rewrite_chapter', {})).toContain('number')
    expect(validateAction('rewrite_chapter', { number: 3, instruction: 5 })).toContain('instruction')
  })
  it('undo_chapter 校验 number', () => {
    expect(validateAction('undo_chapter', { number: 5 })).toBeNull()
    expect(validateAction('undo_chapter', { number: 0 })).toContain('number')
    expect(validateAction('undo_chapter', {})).toContain('number')
  })
  it('draw_chapter 校验 number 与可选 count', () => {
    expect(validateAction('draw_chapter', { number: 5 })).toBeNull()
    expect(validateAction('draw_chapter', { number: 5, count: 3 })).toBeNull()
    expect(validateAction('draw_chapter', { number: 0 })).toContain('number')
    expect(validateAction('draw_chapter', { number: 1.5 })).toContain('number')
    expect(validateAction('draw_chapter', {})).toContain('number')
    expect(validateAction('draw_chapter', { number: 5, count: 4 })).toContain('count')
    expect(validateAction('draw_chapter', { number: 5, count: 0 })).toContain('count')
    expect(validateAction('draw_chapter', { number: 5, count: 1.5 })).toContain('count')
  })

  it('rename_book 校验 title 必填，id 可选字符串', () => {
    expect(validateAction('rename_book', { title: '新书名' })).toBeNull()
    expect(validateAction('rename_book', { title: '新书名', id: 'book_123' })).toBeNull()
    expect(validateAction('rename_book', {})).toContain('title')
    expect(validateAction('rename_book', { title: '' })).toContain('title')
    expect(validateAction('rename_book', { title: '新书名', id: 123 })).toContain('id')
  })

  it('web_search 校验 query 非空字符串', () => {
    expect(validateAction('web_search', { query: '网文爽点套路' })).toBeNull()
    expect(validateAction('web_search', { query: '' })).toContain('query')
    expect(validateAction('web_search', { query: '   ' })).toContain('query')
    expect(validateAction('web_search', {})).toContain('query')
  })

  it('import_style 校验绝对路径 path', () => {
    expect(validateAction('import_style', { path: 'C:\\Users\\me\\style.txt' })).toBeNull()
    expect(validateAction('import_style', { path: '/home/me/style.md' })).toBeNull()
    expect(validateAction('import_style', { path: 'style.txt' })).toContain('path')
    expect(validateAction('import_style', {})).toContain('path')
    expect(validateAction('import_style', { path: '' })).toContain('path')
  })

  it('import_skill 校验绝对路径 path，name 可选非空字符串', () => {
    expect(validateAction('import_skill', { path: 'C:\\Users\\me\\skill.md' })).toBeNull()
    expect(validateAction('import_skill', { path: 'C:\\Users\\me\\skill.md', name: '开篇钩子技巧' })).toBeNull()
    expect(validateAction('import_skill', { path: 'skill.md' })).toContain('path')
    expect(validateAction('import_skill', {})).toContain('path')
    expect(validateAction('import_skill', { path: 'C:\\Users\\me\\skill.md', name: '' })).toContain('name')
  })

})

describe('shouldAutoPackageBook', () => {
  it.each(['写个简介', '给这本书生成一套上架文案', '取几个书名和标签', '包装一下这本书'])(
    '识别明确的生成意图：%s',
    (text) => expect(shouldAutoPackageBook(text)).toBe(true)
  )

  it.each(['给我看看简介', '打开现在的书名', '简介是什么？', '不要写简介', '已有标签有哪些'])(
    '不会把查看、疑问或否定误判为写入：%s',
    (text) => expect(shouldAutoPackageBook(text)).toBe(false)
  )
})

describe('isExternalActionAllowed', () => {
  const allowed = ['https://example.com/article', 'https://news.example.org/a?q=1']

  it('只允许读取搜索结果中的原链接', () => {
    expect(isExternalActionAllowed({ name: 'web_fetch', args: { url: allowed[0] } }, allowed)).toBe(true)
    expect(isExternalActionAllowed({ name: 'web_fetch', args: { url: allowed[1] } }, allowed)).toBe(true)
    expect(isExternalActionAllowed({ name: 'web_fetch', args: { url: 'https://evil.example/' } }, allowed)).toBe(false)
  })

  it('拒绝外部资料发起本地文件和写入型工具', () => {
    expect(isExternalActionAllowed({ name: 'import_skill', args: { path: 'C:\\notes\\skill.md' } }, allowed)).toBe(false)
    expect(isExternalActionAllowed({ name: 'delete_book', args: { id: 'book-1' } }, allowed)).toBe(false)
  })

  it('只延续搜索前明确授权的开书确认卡', () => {
    const preauthorized = preauthorizedExternalActions('先查番茄市场，再直接给我落种开书')
    expect(preauthorized).toEqual(['set_seed'])
    expect(isExternalActionAllowed({ name: 'set_seed', args: { seed: {} } }, allowed, preauthorized)).toBe(true)
    expect(isExternalActionAllowed({ name: 'delete_book', args: { id: 'book-1' } }, allowed, preauthorized)).toBe(false)
    expect(isExternalActionAllowed({ name: 'import_skill', args: { path: 'C:\\notes\\skill.md' } }, allowed, preauthorized)).toBe(false)
  })

  it('普通题材调研和否定开书不会预授权 set_seed', () => {
    expect(preauthorizedExternalActions('分析一下现在的热门题材')).toEqual([])
    expect(preauthorizedExternalActions('先查市场，不要开书')).toEqual([])
    expect(preauthorizedExternalActions('查完先别发车')).toEqual([])
  })
})

describe('shouldAutoResolveAgentOptions', () => {
  it('完全访问下由砚秋自行消化普通创作选项', () => {
    expect(shouldAutoResolveAgentOptions('auto', 3)).toBe(true)
  })

  it('逐步审批、讨论态和无选项场景仍停给用户', () => {
    expect(shouldAutoResolveAgentOptions('step', 3)).toBe(false)
    expect(shouldAutoResolveAgentOptions('discuss', 3)).toBe(false)
    expect(shouldAutoResolveAgentOptions('auto', 0)).toBe(false)
  })
})

describe('parseAgentTurn filterThinkingContent 顺序修复', () => {
  it('reply 含"我来"开头的行不被误删，action 保留', () => {
    // 旧逻辑：filterThinkingContent 行级过滤会删掉"我来详细说明第一条"（>20 字符）
    // 新逻辑：先提取 JSON，再对 reply 单独过滤
    const raw = '{"reply":"让我为你分析一下这几条路子。\\n我来详细说明第一条：蒸汽神都——工业撞魔法，钢铁与秘法的阶级碰撞。","action":{"name":"web_search","args":{"query":"蒸汽神都 参考"}}}'
    const t = parseAgentTurn(raw)
    expect(t.action).not.toBeNull()
    expect(t.action!.name).toBe('web_search')
    expect(t.reply).toContain('蒸汽神都')
  })

  it('reply 含"好的"开头的行不被误删', () => {
    const raw = '{"reply":"好的，我现在就帮你搜索网文黄金三章的写法。\\n搜索结果如下...","action":{"name":"web_search","args":{"query":"网文 黄金三章"}}}'
    const t = parseAgentTurn(raw)
    expect(t.action).not.toBeNull()
    expect(t.action!.name).toBe('web_search')
  })

  it('reply 含"作为"开头的行不被误删', () => {
    const raw = '{"reply":"作为一本番茄风的西幻长篇，我建议从以下几个方向考虑：\\n①蒸汽神都","action":null}'
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('蒸汽神都')
  })

  it('非 JSON 纯文本仍正常过滤 thinking', () => {
    // 非 JSON 走 fallback 路径，全文 filterThinkingContent
    const raw = '让我来分析一下。好的，我这就去搜索。'
    const t = parseAgentTurn(raw)
    expect(t.action).toBeNull()
    // reply 应该保留核心内容
    expect(t.reply).toContain('分析')
  })

  it('JSON 解析失败走 salvage 时 reply 也被过滤', () => {
    const raw = '{"reply":"让我来分析。\n好的，我来详细说明。","action":undefined}'
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('分析')
  })
})

describe('parseAgentTurn JSON 抢救', () => {
  it('字符串里有裸换行导致 JSON.parse 失败时抢救出 reply 而不是甩原始 JSON', () => {
    const raw = '{"reply":"第一行\n第二行要点","action":null,"options":[]}'
    const t = parseAgentTurn(raw)
    expect(t.reply).toContain('第一行')
    expect(t.reply).toContain('第二行要点')
    expect(t.reply.startsWith('{')).toBe(false)
    // 裸换行现在会被修复后完整解析（优于旧的 salvage 只救 reply），reply 干净、无原始花括号
    expect(t.reply).toBe('第一行\n第二行要点')
  })
})

describe('validateAction 新工具（update_plan / set_chapter_review）', () => {
  it('update_plan：立单需 goal + 非空 steps；空 steps 收单放行', () => {
    expect(validateAction('update_plan', { goal: '调研题材', steps: ['搜', '读', '总结'] })).toBeNull()
    expect(validateAction('update_plan', { steps: [] })).toBeNull()
    expect(validateAction('update_plan', { steps: ['搜'] })).toMatch(/goal/)
    expect(validateAction('update_plan', { goal: 'x' })).toMatch(/steps/)
  })

  it('set_chapter_review：enabled 必须是布尔值', () => {
    expect(validateAction('set_chapter_review', { enabled: true })).toBeNull()
    expect(validateAction('set_chapter_review', { enabled: 'true' })).toMatch(/布尔/)
  })

  it('parseAgentTurn 能完整解析带 update_plan 的一轮', () => {
    const raw = '{"reply":"先立个单子。","action":{"name":"update_plan","args":{"goal":"调研","steps":["搜题材","读两篇","给建议"]}},"options":[]}'
    const t = parseAgentTurn(raw)
    expect(t.action?.name).toBe('update_plan')
    expect(t.problems).toEqual([])
  })
})

describe('parseRewriteCommand', () => {
  it('标准返工句式', () => {
    expect(parseRewriteCommand('第 1 章重写一遍：开头三百字内直接进冲突，别铺环境'))
      .toEqual({ number: 1, instruction: '开头三百字内直接进冲突，别铺环境' })
    expect(parseRewriteCommand('重写第 3 章')).toEqual({ number: 3, instruction: undefined })
  })
  it('中文数字章号', () => {
    expect(parseRewriteCommand('第十二章重写，打斗写激烈些')?.number).toBe(12)
  })
  it('非重写/无章号 → null', () => {
    expect(parseRewriteCommand('第 1 章写得怎么样？')).toBeNull()
    expect(parseRewriteCommand('全部重写一遍')).toBeNull()
    expect(parseRewriteCommand('随便聊聊')).toBeNull()
  })
})

describe('parseRememberCommand', () => {
  it('记进本书档案 → book', () => {
    expect(parseRememberCommand('把"这本书无cp，主角不谈恋爱"记进本书档案'))
      .toEqual({ text: '这本书无cp，主角不谈恋爱', scope: 'book' })
    expect(parseRememberCommand('把第三章起主角失明记到这本书档案')?.scope).toBe('book')
  })
  it('记进东家档案 → global', () => {
    expect(parseRememberCommand('把公子喜欢西幻记进东家档案'))
      .toEqual({ text: '公子喜欢西幻', scope: 'global' })
  })
  it('记住 X → global', () => {
    expect(parseRememberCommand('记住：公子讨厌卡文的老套桥段'))
      .toEqual({ text: '公子讨厌卡文的老套桥段', scope: 'global' })
  })
  it('不含档案/记住 → null', () => {
    expect(parseRememberCommand('这本书无cp挺好的')).toBeNull()
  })
})
