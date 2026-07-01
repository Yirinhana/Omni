import type { Character, Scene } from '@/composables/useProduction'

export type LogFn = (
  level: 'info' | 'warn' | 'error' | 'success',
  category: string,
  message: string,
  details?: string
) => void

export type DebugLogFn = (category: string, message: string) => void

/**
 * 过滤模型思考内容（MiniMax/DeepSeek 输出中的 thinking 标签/自然语言思考）
 */
export function filterThinkingContent(content: string): string {
  // Step 1: 过滤 XML 标签(DeepSeek 等模型)
  let result = content
    .replace(/<thinking>[\s\S]*?<\/thinking>/g, '')
    .replace(/<thinking>/g, '')
    .replace(/<\/thinking>/g, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/g, '')
    .replace(/<reasoning>/g, '')
    .replace(/<\/reasoning>/g, '')

  // Step 2: 过滤 MiniMax 纯文本思考(不带标签的自然语言思考)
  // 冒号统一接受全角「：」和半角「:」
  result = result
    // 模式1: 以【现在状态/当前状态/目前处境】开头
    .replace(/[【]+\s*(?:现在|当前|目前)\s*(?:状态|情况|处境)[：:]\s*[^】]+[】]+/g, '')
    // 模式2: 包含演绎指导,如【要用什么样的语气】
    .replace(/[【]+[^】]*(?:要用什么样的|该怎么|如何|怎么去)[^】]*[】]+/g, '')
    // 模式3: 状态分析开头,如【现在他】【此刻她】
    .replace(/[【]+\s*(?:现在|此刻|此时|这个\w+中?)\s*(?:他|她|它|这)[^】]{10,}[】]+/g, '')

  // Step 3: 过滤 MiniMax 无标签纯文本思考
  // 模式A: “用户要求/用户希望/让我扮演/我需要扮演”——prompt 回显
  const lines = result.split('\n')
  const filteredLines = lines.filter(line => {
    const trimmed = line.trim()
    if (!trimmed) return true  // 保留空行
    // 跳过明显的思考行
    if (/^(?:用户|user)\s*(?:要求|希望|让我|需要)/i.test(trimmed)) return false
    if (/^(?:好的|明白|我理解|我需要|我会|我来|让我)/.test(trimmed) && trimmed.length > 20 && !/[「"'(（]/.test(trimmed)) return false
    if (/^(?:作为|扮演|我是|这是|首先|接下来|我打算)/.test(trimmed) && trimmed.length > 30 && !/[「"'(（]/.test(trimmed)) return false
    return true
  })
  result = filteredLines.join('\n')

  // Step 4: 清理多余空白
  result = result.replace(/\n{3,}/g, '\n\n').trim()
  return result
}

/**
 * 从章节内容提取摘要（取前 80 字）
 */
export function extractSummary(content: string): string {
  const clean = content.replace(/【第\d+章[^】]*】\n?/g, '').trim()
  const first = clean.split(/[。!?\n]/)[0] || clean.slice(0, 80)
  return first.length > 80 ? first.slice(0, 80) + '...' : first
}

/**
 * 从完整剧本原文解析各幕内容
 */
export function parseScriptActs(rawScript: string, data: any): any[] {
  const acts: any[] = []
  if (!rawScript) {
    // 无原始剧本,退化为使用 data.acts
    return (data.acts || []).map((a: any, i: number) => ({
      id: String(i + 1),
      number: i + 1,
      title: a.title || `第${i + 1}幕`,
      summary: a.summary || '',
      detail: a.detail || a.summary || ''
    }))
  }

  // 用正则匹配提取幕次标题和内容
  // 格式如 "### 第一幕:起(占25%)" 或 "第一幕" 后跟内容
  const actPattern = /(?:###\s*)?第([一二三四五六七八九十\d]+)[幕章][::\s]*(.*?)(?=\n|$)/g
  const actStarts: { num: number, title: string, index: number }[] = []
  let m
  while ((m = actPattern.exec(rawScript)) !== null) {
    const numStr = m[1]
    const numMap: Record<string, number> = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 }
    const num = numMap[numStr] || parseInt(numStr) || (actStarts.length + 1)
    actStarts.push({ num, title: m[2].trim(), index: m.index })
  }

  if (actStarts.length > 0) {
    for (let i = 0; i < actStarts.length && i < 10; i++) {
      const { num, title, index } = actStarts[i]
      const nextIndex = i < actStarts.length - 1 ? actStarts[i + 1].index : rawScript.length
      const content = rawScript.substring(index, nextIndex).trim()
      // 提取第一行作为完整标题(如 "第一幕:起(占25%)")
      const firstLine = content.split('\n')[0].replace(/^###\s*/, '').trim()
      const fullTitle = firstLine || `第${num}幕`
      const detail = content.substring(firstLine.length).trim()
      const summary = detail.slice(0, 200)
      acts.push({
        id: String(num),
        number: num,
        title: fullTitle,
        summary: summary || '(待补充)',
        detail: detail || '(待补充)'
      })
    }
    return acts
  }

  // 退化为使用 data.acts
  return (data.acts || []).map((a: any, i: number) => ({
    id: String(i + 1),
    number: i + 1,
    title: a.title || `第${i + 1}幕`,
    summary: a.summary || '',
    detail: a.detail || a.summary || ''
  }))
}

/**
 * 场景质量验证
 */
export function validateScene(scene: Scene): boolean {
  if (/===场景/.test(scene.title)) return false
  if (/^\*\*标题/.test(scene.title)) return false
  if (scene.title.startsWith('===')) return false
  if (scene.title.length > 30) return false
  if (scene.title.startsWith('**')) return false
  if (/\*\*标题\*\*/.test(scene.description)) return false
  if (/\*\*描述\*\*/.test(scene.description)) return false
  if (/\*\*集数\*\*/.test(scene.description)) return false
  for (const evt of scene.events) {
    if (/^【集数】/.test(evt)) return false
    if (/^【描述】/.test(evt)) return false
    if (/^\*\*描述/.test(evt)) return false
    if (/^\*\*标题/.test(evt)) return false
    if (/^【事件】/.test(evt)) return false
    if (evt.trim() === '*') return false
  }
  if (scene.events.length === 0 && !scene.description) return false
  return true
}

/**
 * 清洗场景输出中的格式污染
 */
export function sanitizeScene(scene: Scene): Scene {
  let title = scene.title
    .replace(/^===场景\d+===\s*/, '')
    .replace(/^\*\*标题\*\*[：:]?\s*/, '')
    .replace(/\*\*/g, '')
    .trim()
  let description = scene.description
    .replace(/^\*\*标题\*\*[：:]?[^\n]*\n?/, '')
    .replace(/^\*\*描述\*\*[：:]?\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/^【集数】[^\n]*\n?/, '')
    .replace(/^【描述】[^\n]*\n?/, '')
    .trim()
  const events = scene.events
    .filter(e => e.trim() !== '*' && e.trim().length > 3)
    .filter(e => !/^【(集数|描述|事件|标题)】/.test(e))
    .filter(e => !/^\*\*(标题|描述|集数|事件)\*\*/.test(e))
    .map(e => e.replace(/^\*\*/g, '').replace(/\*\*$/g, '').trim())
  if (description.length > 80) {
    description = description.slice(0, 80) + '...'
  }
  return { title, description, events, requiredChars: scene.requiredChars }
}

/**
 * 解析总导演输出的场景列表
 */
export function parseScenesFromDirectorOutput(text: string, log?: LogFn): Scene[] {
  let scenes: Scene[] = []

  text = filterThinkingContent(text)
  log?.('info', 'parseScenes', `解析输入长度: ${text.length}字`)

  // Layer 0: JSON
  const jsonMatch = text.match(/\{[\s\S]*"scenes"[\s\S]*\}/)
  if (jsonMatch) {
    try {
      const data = JSON.parse(jsonMatch[0])
      if (Array.isArray(data.scenes)) {
        log?.('success', 'parseScenes', `JSON格式解析成功,${data.scenes.length}个场景`)
        scenes = data.scenes.map((s: any, i: number) => ({
          title: s.title || `场景${i + 1}`,
          description: s.description || s.desc || '',
          events: Array.isArray(s.events) ? s.events : (s.eventList || []),
          requiredChars: Array.isArray(s.requiredChars) ? s.requiredChars : (s.characters || [])
        }))
        scenes = scenes.map(sanitizeScene).filter(validateScene)
        if (scenes.length > 0) return scenes
      }
    } catch { /* not valid JSON, continue */ }
  }

  // Layer 1: ===场景N=== (标准格式)
  const sceneBlocks = text.split(/===场景\d+===/)
  log?.('info', 'parseScenes', `===场景N=== 分隔结果: ${sceneBlocks.length - 1}块`)

  for (let i = 1; i < sceneBlocks.length && i <= 50; i++) {
    const block = sceneBlocks[i].trim()
    if (!block) continue

    // 冒号统一接受全角「：」和半角「:」
    const titleMatch = block.match(/标题[：:]\s*(.+?)(?:\n|$)/)
    const descMatch = block.match(/描述[：:]\s*([\s\S]*?)(?=事件|需要角色|$)/)
    const eventsMatch = block.match(/事件[：:]\s*([\s\S]*?)(?=需要角色|$)/)
    const charsMatch = block.match(/需要角色[：:]\s*([\s\S]*?)(?===|$)/)

    const title = titleMatch ? titleMatch[1].trim() : `场景${i}`
    const description = descMatch ? descMatch[1].trim() : ''
    const eventsText = eventsMatch ? eventsMatch[1].trim() : ''
    const charsText = charsMatch ? charsMatch[1].trim() : ''

    const events: string[] = []
    const eventLines = eventsText.split('\n')
    for (const line of eventLines) {
      const clean = line.trim().replace(/^[-*#]\s*/, '')
      const match = clean.match(/^\d+[.、.、::]\s*(.+)/)
      if (match) events.push(match[1].trim())
    }

    const requiredChars = charsText.split(/[,,、/\\]/).map(s => s.trim().replace(/·.*$/, '')).filter(Boolean)

    const scene: Scene = { title, description, events, requiredChars }
    const sanitized = sanitizeScene(scene)
    if (validateScene(sanitized)) {
      scenes.push(sanitized)
    }
  }

  if (scenes.length > 0) {
    log?.('success', 'parseScenes', `Layer 1解析成功: ${scenes.length}个场景`)
    return scenes
  }

  // Layer 2: 第N集/第N章 格式
  log?.('warn', 'parseScenes', 'Layer 1失败,尝试Layer 2第N集格式')
  // 冒号统一接受全角「：」和半角「:」
  const episodeRegex = /(?:^|\n)\s*[【《]?(第[零一二三四五六七八九十百千万\d]+[集章场幕节])[》》]?[：:、\s]+([^\n【】]+)/gm
  let epMatch
  const epScenes: Scene[] = []
  let lastIdx = 0

  while ((epMatch = episodeRegex.exec(text)) !== null) {
    const betweenText = text.slice(lastIdx, epMatch.index)
    if (epScenes.length > 0) {
      const prevScene = epScenes[epScenes.length - 1]
      const lines = betweenText.split('\n')
      for (const line of lines) {
        const clean = line.trim().replace(/^[-*·•\d。]+[.、::\s]*/, '')
        if (clean.length > 8 && !/^\*\*/.test(clean)) {
          prevScene.events.push(clean)
        }
      }
    }
    const epTitle = epMatch[2].replace(/[\*#]/g, '').trim()
    epScenes.push({
      title: epTitle.slice(0, 40),
      description: '',
      events: [],
      requiredChars: []
    })
    lastIdx = epMatch.index + epMatch[0].length
  }
  if (epScenes.length > 0) {
    const tail = text.slice(lastIdx)
    const lines = tail.split('\n')
    for (const line of lines) {
      const clean = line.trim().replace(/^[-*·•\d。]+[.、::\s]*/, '')
      if (clean.length > 8 && !/^\*\*/.test(clean)) {
        epScenes[epScenes.length - 1].events.push(clean)
      }
    }
  }

  const validatedEpScenes = epScenes.map(sanitizeScene).filter(validateScene)
  if (validatedEpScenes.length > 0) {
    log?.('success', 'parseScenes', `Layer 2第N集格式解析成功: ${validatedEpScenes.length}个场景`)
    return validatedEpScenes
  }

  log?.('error', 'parseScenes', '所有层解析失败,返回0个场景')
  return []
}

/**
 * 解析总导演输出的角色列表
 */
export function parseCharactersFromDirectorOutput(
  text: string,
  log?: DebugLogFn
): Character[] {
  const chars: Character[] = []

  // 先过滤 thinking 内容
  const cleanText = filterThinkingContent(text)

  // 按分区解析(主路径)
  // 原正则的 lookahead 少 1 个「=」（写成 `==演员B===` 应为 `===演员B===`），
  // 会把 1 个 `=` 吞进 capture，更严重的是当中间段缺席时会把后续段一并吃掉。
  // 修复：显式列出所有可能的下一段分隔符。
  const actorAMatch = cleanText.match(/===演员A===([\s\S]*?)(?====(?:演员B|龙套)===|$)/)
  const actorBMatch = cleanText.match(/===演员B===([\s\S]*?)(?====龙套===|$)/)
  const extraMatch = cleanText.match(/===龙套===([\s\S]*?)$/)

  if (actorAMatch) {
    const block = actorAMatch[1].trim()
    const charBlocks = block.split(/\n\n+/).filter(b => b.includes('{姓名'))
    for (const cb of charBlocks) {
      const char = parseCharacterBlock(cb, '主角', 'actor_a')
      if (char) chars.push(char)
    }
  }

  if (actorBMatch) {
    const block = actorBMatch[1].trim()
    const charBlocks = block.split(/\n\n+/).filter(b => b.includes('{姓名'))
    for (const cb of charBlocks) {
      const char = parseCharacterBlock(cb, '配角', 'actor_b')
      if (char) chars.push(char)
    }
  }

  if (extraMatch) {
    const block = extraMatch[1].trim()
    const charBlocks = block.split(/\n\n+/).filter(b => b.includes('{姓名'))
    for (const cb of charBlocks) {
      const char = parseCharacterBlock(cb, '龙套', 'extra')
      if (char) chars.push(char)
    }
  }

  // Fallback:如果没有 ===演员X=== 标记,尝试从自然语言中提取所有 {姓名:xxx} 块
  if (chars.length === 0) {
    log?.('CHAR', `parseCharacters: 无分区标记,启用fallback解析`)
    // 匹配所有 {姓名:xxx} 或 {姓名:xxx} 格式
    const allNameBlocks = cleanText.split(/\n\n+/).filter(b => b.includes('{姓名'))
    for (let i = 0; i < allNameBlocks.length; i++) {
      const role: '主角' | '配角' | '龙套' = i === 0 ? '主角' : i === 1 ? '配角' : '龙套'
      const actor: 'actor_a' | 'actor_b' | 'extra' = i === 0 ? 'actor_a' : i === 1 ? 'actor_b' : 'extra'
      const char = parseCharacterBlock(allNameBlocks[i], role, actor)
      if (char) chars.push(char)
    }
    if (chars.length > 0) {
      log?.('CHAR', `fallback解析成功:${chars.map(c => c.name + '(' + c.actor + ')').join(', ')}`)
    }
  }

  return chars
}

/**
 * 解析单个角色块
 */
export function parseCharacterBlock(
  block: string,
  role: '主角' | '配角' | '龙套',
  actor: 'actor_a' | 'actor_b' | 'extra'
): Character | null {
  const nameMatch = block.match(/\{姓名[::]\s*([^}]+)\}/)
  if (!nameMatch) return null

  let name = nameMatch[1].trim()
  // 去掉括号内别名/注释，如 "伊琳娜（伊琳娜·冯·奥斯特雷克）" → "伊琳娜"
  // 也处理未闭合括号，如 "伊琳娜（伊琳娜" → "伊琳娜"
  name = name.replace(/[（(].*$/, '').trim() || name
  const avatar = name.charAt(0)

  return {
    id: crypto.randomUUID(),
    name,
    role,
    avatar,
    status: 'idle',
    profile: block.trim(),
    actor
  }
}
