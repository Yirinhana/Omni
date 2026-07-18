import { describe, expect, it } from 'vitest'
import { CHAPTER_1_EDIT_A6 } from './__fixtures__/chapter1EditA6'
import { inspectSpikeChapter } from './spikeMechanicalReview'

function prose(paragraphs = 30): string {
  return Array.from({ length: paragraphs }, (_, index) => (
    `林砚把第${index + 1}片薄锈扫进纸袋。窗外的早点摊刚掀开蒸笼，他记下时间。\n\n` +
    `第${index + 1}枚标签贴在钥匙齿旁。他没有急着下结论，只记下潮气的位置和颜色。`
  )).join('\n\n')
}

describe('inspectSpikeChapter', () => {
  it('接受长度、标题、短段落和知识边界正常的章节', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: prose(),
        summary: '林砚确认钥匙重新生锈。',
        changes: ['留下锈样'],
        claims: []
      },
      prior: []
    })

    expect(result.approved).toBe(true)
    expect(result.stats.characters).toBeGreaterThan(1_500)
    expect(result.stats.shortParagraphRatio).toBe(1)
  })

  it('拦截泄密、计算机比喻、重复段落和过短正文', () => {
    const duplicated = '这是一段足够长并且会被完整复制的正文证据，用于验证重复段落门禁。'
    const result = inspectSpikeChapter({
      chapterIndex: 3,
      text: {
        chapterIndex: 3,
        title: '没有编号的站台',
        chapter: `${duplicated}\n\n${duplicated}\n\n他像处理器一样精确计算。回声井底藏着活体锚。`,
        summary: '提前揭底。',
        changes: ['错误'],
        claims: []
      },
      prior: []
    })

    expect(result.approved).toBe(false)
    expect(result.findings.map(item => item.code)).toEqual(expect.arrayContaining([
      'TOO_SHORT', 'DUPLICATE_PARAGRAPH', 'COMPUTER_METAPHOR', 'KNOWLEDGE_LEAK'
    ]))
  })

  it('只拦截程序化比喻，不误伤办案程序等制度用语', () => {
    const proceduralDialogue = inspectSpikeChapter({
      chapterIndex: 2,
      text: {
        chapterIndex: 2,
        title: '第二只早餐碗',
        chapter: `${prose()}\n\n周弥说：“我是警察，不能坏了程序。先按照程序办理，再启动应急程序，走正常程序。这像办案程序里的正常复核。”`,
        summary: '周弥坚持遵守办案程序。',
        changes: ['确认只查看封条外围'],
        claims: []
      },
      prior: []
    })
    expect(proceduralDialogue.findings.map(item => item.code)).not.toContain('COMPUTER_METAPHOR')

    for (const metaphor of [
      '他的动作像一段提前写好的程序。',
      '他的回答程序般准确。',
      '他程序化地重复同一个动作。'
    ]) {
      const result = inspectSpikeChapter({
        chapterIndex: 2,
        text: {
          chapterIndex: 2,
          title: '第二只早餐碗',
          chapter: `${prose()}\n\n${metaphor}`,
          summary: '出现不合语境的计算机比喻。',
          changes: ['错误表达'],
          claims: []
        },
        prior: []
      })

      expect(result.findings).toContainEqual(expect.objectContaining({
        code: 'COMPUTER_METAPHOR',
        severity: 'high'
      }))
    }
  })

  it('识别标题重复与机械复述上一章结尾', () => {
    const tail = '卷帘门落到一半，站台外的脚步同时停住，广播里传来遗失物主人的通知。'
    const result = inspectSpikeChapter({
      chapterIndex: 2,
      text: {
        chapterIndex: 2,
        title: '第二只早餐碗',
        chapter: `${tail}\n\n${prose()}`,
        summary: '承接。',
        changes: ['无'],
        claims: []
      },
      prior: [{ index: 1, title: '第二只早餐碗', summary: '前章', endingState: '停住', tail }]
    })

    expect(result.findings.map(item => item.code)).toEqual(expect.arrayContaining([
      'DUPLICATE_TITLE', 'REPEATED_PREVIOUS_ENDING'
    ]))
  })

  it('拦截无来源精确值但保留固定契约授权的数字', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: `${prose()}\n\n清晨六点十二分，他确认这是第二十三次生锈。旧客运站还有四十分钟车程，寄存影像持续一分钟并露出314号柜。`,
        summary: '林砚获得314号柜线索。',
        changes: ['触发一分钟影像'],
        claims: []
      },
      prior: []
    })

    const finding = result.findings.find(item => item.code === 'UNSUPPORTED_PRECISION')
    expect(finding?.evidence).toContain('六点十二分')
    expect(finding?.evidence).toContain('二十三次')
    expect(finding?.evidence).toContain('四十分钟')
    expect(finding?.evidence).not.toContain('一分钟')
    expect(finding?.evidence).not.toContain('314号')
  })

  it('区分方位词四周与四周时长，并拦截无来源精确角度', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: `${prose()}\n\n他向四周看了一眼，把灯转到四十五度。四周后，他再次回来。`,
        summary: '林砚检查环境。',
        changes: ['调整台灯'],
        claims: []
      },
      prior: []
    })

    const finding = result.findings.find(item => item.code === 'UNSUPPORTED_PRECISION')
    expect(finding?.evidence).toContain('四十五度')
    expect(finding?.evidence).toContain('四周')
    expect(finding?.evidence.match(/四周/g)).toHaveLength(1)
  })

  it('拦截把新锈写成未经历氧化的常识矛盾', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: `${prose()}\n\n这是刚形成的、没有经历过氧化的新锈。`,
        summary: '林砚检查锈层。',
        changes: ['确认新锈'],
        claims: []
      },
      prior: []
    })

    expect(result.findings).toContainEqual(expect.objectContaining({
      code: 'PHYSICAL_CONTRADICTION',
      severity: 'high'
    }))
  })

  it('拦截超过六句的普通说明长段但仍保留全章内容', () => {
    const longParagraph = Array.from({ length: 7 }, (_, index) => (
      `第${index + 1}次观察里，林砚沿着钥匙齿槽记录锈层方向和颜色变化，没有增加新的剧情事实`
    )).join('。') + '。'
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: `${longParagraph}\n\n${prose()}`,
        summary: '林砚记录锈层。',
        changes: ['保存观察记录'],
        claims: []
      },
      prior: []
    })

    expect(result.approved).toBe(false)
    expect(result.findings.map(item => item.code)).toContain('OVERLONG_EXPOSITION_PARAGRAPH')
  })

  it('将否定纠正拆句变体作为高风险门禁且不误伤普通否定问句', () => {
    for (const contrast of [
      '这碗不是偶尔摆的，是天天用。',
      '钥匙不是自然生锈而是被人换过。',
      '这并非临时留下；实为长期使用。',
      '屋里不是没人，却是没人记得她。',
      '我不是因为那天在巷子口看见他神色慌张、袖口沾灰、手里还攥着一张来历不明的旧车票才开始怀疑，而是因为他后来主动靠近我。',
      '那不是窗外的阳光，也不是头顶的日光灯。那是一个轮廓。',
      '这不是真实的。这只是一个人主动忘掉的片段。',
      '不是因为他需要提醒自己什么。而是这张照片能够成为物证。',
      '这里不是修复铺。是某个光线昏暗的室内。'
    ]) {
      const result = inspectSpikeChapter({
        chapterIndex: 2,
        text: {
          chapterIndex: 2,
          title: '第二只早餐碗',
          chapter: `${prose()}\n\n周弥看着碗底说：“${contrast}”`,
          summary: '周弥检查碗底。',
          changes: ['确认第二只碗长期使用'],
          claims: []
        },
        prior: []
      })

      expect(result.approved).toBe(false)
      expect(result.findings).toContainEqual(expect.objectContaining({
        code: 'AI_CONTRAST_FRAME',
        severity: 'high'
      }))
    }

    const ordinaryNegation = inspectSpikeChapter({
      chapterIndex: 2,
      text: {
        chapterIndex: 2,
        title: '第二只早餐碗',
        chapter: `${prose()}\n\n乔姨问：“你不是独生子吗？”`,
        summary: '乔姨否认林晚存在。',
        changes: ['呈现乔姨的记忆断层'],
        claims: []
      },
      prior: []
    })

    expect(ordinaryNegation.findings.map(item => item.code)).not.toContain('AI_CONTRAST_FRAME')
  })
})

describe('claim ledger mechanical gates', () => {
  const wrap = (chapter: string) => ({
    chapterIndex: 1,
    text: {
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      chapter: `${prose()}\n\n${chapter}`,
      summary: '摘要',
      changes: ['变化'],
      claims: []
    },
    prior: []
  })

  it('权威文本没有的拉丁词元被 blocker 拦截（WD-40 回归）', () => {
    const result = inspectSpikeChapter(wrap('他拿出WD-40喷了喷钥匙孔。'))
    expect(result.findings.some(item => item.code === 'UNSOURCED_FOREIGN_TOKEN' && item.severity === 'blocker')).toBe(true)
  })

  it('锁定事实顶撞标记被 blocker 拦截（铜钥匙回归）', () => {
    const result = inspectSpikeChapter(wrap('昨晚亲手除净的那把铜钥匙又生锈了。'))
    expect(result.findings.some(item => item.code === 'LOCKED_FACT_CONTRADICTION' && item.severity === 'blocker')).toBe(true)
  })

  it('a6 幻觉终稿整体过闸必须不通过，且同时命中两个回归编码', () => {
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: {
        chapterIndex: 1,
        title: '每天生锈的钥匙',
        chapter: CHAPTER_1_EDIT_A6,
        summary: '真实失败运行的幻觉终稿',
        changes: ['回归样本'],
        claims: []
      },
      prior: []
    })
    expect(result.approved).toBe(false)
    const codes = result.findings.map(item => item.code)
    expect(codes).toContain('UNSOURCED_FOREIGN_TOKEN')
    expect(codes).toContain('LOCKED_FACT_CONTRADICTION')
  })

  it('已 adopt 的新发明词元不被拉丁闸误伤', () => {
    const input = wrap('他检查了那台Kodak旧相机。')
    const result = inspectSpikeChapter({ ...input, approvedInventionQuotes: ['那台Kodak旧相机'] })
    expect(result.findings.some(item => item.code === 'UNSOURCED_FOREIGN_TOKEN')).toBe(false)
  })

  it('铜色光泽类表层描写不触发顶撞闸（防误伤）', () => {
    const result = inspectSpikeChapter(wrap('钥匙泛着均匀的铜色光泽。'))
    expect(result.findings.some(item => item.code === 'LOCKED_FACT_CONTRADICTION')).toBe(false)
  })

  it('一句一段默认：短段落比例低于八成即拦（用户人工阅读判决回归）', () => {
    const longish = '林砚看着钥匙没有说话。他想起昨晚拍下的那张照片。他把照片调出来和实物逐处对比。锈迹的位置和形状完全一样。'
    const chapter = [
      ...Array.from({ length: 6 }, (_, index) => `第${index + 1}段只有一句话。`),
      longish, longish, longish
    ].join('\n\n')
    const result = inspectSpikeChapter({
      chapterIndex: 1,
      text: { chapterIndex: 1, title: '每天生锈的钥匙', chapter, summary: '摘要', changes: ['变化'], claims: [] },
      prior: []
    })
    expect(result.findings.some(item => item.code === 'PARAGRAPH_RHYTHM')).toBe(true)
  })

  it('普通说明段超过四句即拦（原上限六句过松）', () => {
    const fiveSentences = [
      '他先蹲下身借着台灯的光检查了锁孔边缘每一道磨损痕迹的走向和新旧程度并逐一做了标记',
      '然后把钥匙齿逐个对着灯光仔细核对角度和深度是否和昨天晚上记录下来的数据完全一致',
      '接着在随身的牛皮本子上记录了锈层从齿根到柄部的颜色分布和结晶形态的细微变化',
      '再把这些观察结果按照时间顺序一条一条誊写进抽屉深处那本用了多年的对照表格里',
      '最后合上工具盒把整个台面仔细恢复成开工之前的原样才站起身来'
    ].join('。') + '。'
    const result = inspectSpikeChapter(wrap(fiveSentences))
    expect(result.findings.some(item => item.code === 'OVERLONG_EXPOSITION_PARAGRAPH')).toBe(true)
  })

  it('疑问语气词接句号判为句读错配，正常问号不拦', () => {
    const wrong = inspectSpikeChapter(wrap('她到底在藏什么吗。'))
    expect(wrong.findings.some(item => item.code === 'QUESTION_AS_STATEMENT')).toBe(true)
    const right = inspectSpikeChapter(wrap('你不是独生子吗？'))
    expect(right.findings.some(item => item.code === 'QUESTION_AS_STATEMENT')).toBe(false)
  })

  it('日常小量词不触发精确值闸，具体计数仍拦（真机第三轮误伤回归）', () => {
    const ordinary = inspectSpikeChapter(wrap('他又看了一次锈层，第二次确认后放下钥匙，几次都一样。'))
    expect(ordinary.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(false)
    const specific = inspectSpikeChapter(wrap('他数过，一共敲了十三次门。'))
    expect(specific.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })

  it('小一号/大一号是尺寸惯用语不拦，独立编号仍拦（真机误伤回归）', () => {
    const idiom = inspectSpikeChapter(wrap('钥匙比锁孔小一号，插不进去；那件外套又大一号。'))
    expect(idiom.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(false)
    const numbered = inspectSpikeChapter(wrap('他走向一号仓库。'))
    expect(numbered.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })

  it('汉字数字与阿拉伯数字等价：授权 314 号柜时"三一四号"不拦（真机误伤回归）', () => {
    const result = inspectSpikeChapter(wrap('他记下了三一四号柜的位置。'))
    expect(result.findings.some(item => item.code === 'UNSUPPORTED_PRECISION' && item.evidence.includes('三一四号'))).toBe(false)
    const unauthorized = inspectSpikeChapter(wrap('他记下了七二九号柜的位置。'))
    expect(unauthorized.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })

  it('位值式汉字数字同样等价：三百一十四号不拦、五百二十号仍拦（真机第八轮回归）', () => {
    const authorized = inspectSpikeChapter(wrap('他念着三百一十四号，走向那排柜子。前后不过三天，姐姐失踪已两年。'))
    expect(authorized.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(false)
    const unauthorized = inspectSpikeChapter(wrap('他念着五百二十号，走向那排柜子。'))
    expect(unauthorized.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
    const bigYears = inspectSpikeChapter(wrap('那是十年前的事了。'))
    expect(bigYears.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })

  it('文风范本中的专名照抄进正文即拦（范本泄露闸）', () => {
    const leaked = inspectSpikeChapter(wrap('他想起了风语者号的传说。'))
    expect(leaked.findings.some(item => item.code === 'EXEMPLAR_NAME_LEAK' && item.severity === 'blocker')).toBe(true)
    const clean = inspectSpikeChapter(wrap('他想起了那艘旧渡轮的传说。'))
    expect(clean.findings.some(item => item.code === 'EXEMPLAR_NAME_LEAK')).toBe(false)
  })

  it('第二天等日常时间词不触发精确值闸，十三天仍拦（真机第八轮误伤回归）', () => {
    const ordinary = inspectSpikeChapter(wrap('第二天清晨锈又长了出来，前几天也是一样，他试过晾了一天两天都没用。'))
    expect(ordinary.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(false)
    const mystery = inspectSpikeChapter(wrap('他隐约觉得那消失的是第十三天。'))
    expect(mystery.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })

  it('两秒等节奏填充时长不触发精确值闸，具体秒数仍拦（真机误伤回归）', () => {
    const ordinary = inspectSpikeChapter(wrap('耳鸣响了两秒就停了，他愣了几秒才回神。'))
    expect(ordinary.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(false)
    const specific = inspectSpikeChapter(wrap('他数到整整四十秒才松手。'))
    expect(specific.findings.some(item => item.code === 'UNSUPPORTED_PRECISION')).toBe(true)
  })
})
