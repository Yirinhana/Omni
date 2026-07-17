export type SpikeCoverage = 'progression' | 'dialogue' | 'knowledge-isolation' | 'action' | 'long-context'

export interface SpikeFact {
  id: string
  text: string
  locked: boolean
  earliestReaderChapter: number | null
  leakMarkers: string[]
  /** 把表层细节写死成与隐藏真相冲突的假事实时命中的标记（leak 是提前说出真相，contradiction 是写死假表层）。 */
  contradictionMarkers?: string[]
}

export interface SpikeFactInterpretation {
  factId: string
  text: string
  locked: true
}

export interface SpikeCharacter {
  id: string
  name: string
  profile: string
  enduringGoal: string
  knownFactIds: string[]
  beliefs: string[]
  speech: string
}

export interface SpikeChapterContract {
  index: number
  title: string
  coverage: SpikeCoverage
  povCharacterId: string
  participantIds: string[]
  openingState: string
  objective: string
  mustHappen: string[]
  forbiddenFactIds: string[]
  rolePrivateCues: Record<string, string[]>
  endingState: string
  hook: string
  targetCharacters: number
}

export interface SpikeSampleBook {
  id: string
  title: string
  premise: string
  narrative: string
  styleRules: string[]
  lockedEndings: Array<{ id: string; text: string; locked: true }>
  facts: SpikeFact[]
  factInterpretations: SpikeFactInterpretation[]
  characters: SpikeCharacter[]
  chapters: SpikeChapterContract[]
}

export interface RoleKnowledgePacket {
  roleId: string
  characterName: string
  chapterIndex: number
  profile: string
  enduringGoal: string
  knownFacts: string[]
  beliefs: string[]
  privateCues: string[]
  knowledgeItems: Array<{
    ref: string
    kind: 'fact' | 'interpretation' | 'belief' | 'private-cue'
    text: string
  }>
  speech: string
  hardBoundary: string
}

export interface SpikeCharacterBoundary {
  roleId: string
  knows: string[]
  mustNotAssume: string[]
}

export interface KnowledgeLeak {
  factId: string
  marker: string
}

export const SPIKE_SAMPLE_BOOK: SpikeSampleBook = {
  id: 'forgotten-thirteenth-day',
  title: '全城都忘了第十三天',
  premise: '旧物修复师林砚触碰遗物时，能看见物主主动遗忘的一分钟。姐姐林晚从所有记录与他人记忆中消失后，只有一把每天重新生锈的钥匙证明她来过。',
  narrative: '默认第三人称限知，五章全部跟随林砚。异常先给出日常合理解释，真相只以洋葱式细节逐层显影。',
  styleRules: [
    '对白是信息的主要载体：设定、线索、人物关系尽量通过人物对话与问答铺开，不用旁白倾倒；对白一人一段。独角戏场景也要有人声——口语化自语、回忆里他人的原话或通讯对话。',
    '一段一句为默认；这一句可以是逗号连接的白话长句，断段是为了阅读节奏。禁止连续使用"某某的，某某的。"式印象派残句制造诗意。',
    '心理描写只写盘算：人物在算什么账、怕什么、想要什么，直白写出来；禁止氛围式、印象式的情绪独白。',
    '质感靠具体名物与数字（限权威来源或已申报范围内），不靠形容词与通感堆砌；比喻只用生活化实用比喻。',
    '叙述要有轻微吐槽腔与活人味：对不合常理处、对手戏对象或自身处境，随手带一笔调侃（每章至少两三处，不过量）；人物对话带自然语气词，说人话不端着。',
    '铺垫段写可见的事与账（干活、办事、清点、问答），兑现要干脆，同一结论说一遍就走，不反复确认。',
    '直接疑问句必须用问号收尾，感叹用叹号；不得把疑问写成句号陈述。',
    '段段有信息增量：开场即事件，结尾留下让人想点下一章的强钩子。',
    '人物先按自己的认知与动机行动，不能为推进剧情突然降智。',
    '禁止作者全知泄露尚未公开真相。',
    '禁止无关的程序、算法、数据计算类比。',
    '避免“不是……而是……”及拆句变体，直接陈述事实与感官。',
    '章节开头承接上一章动作或以一句话锚定新时空，不复述前情。'
  ],
  lockedEndings: [
    { id: 'main-ending', locked: true, text: '林砚最终让临川全城重新记起被删去的第十三天，城市以集体承担创伤取代制度性遗忘，回声井永久关闭。' },
    { id: 'sister-ending', locked: true, text: '林晚的身体一直作为活体锚留在回声井底。她获救后保留行动与情感能力，却失去以往自传记忆；姐弟不恢复旧关系，而是从互不相欠的新生活开始。' },
    { id: 'protagonist-ending', locked: true, text: '林砚因多次使用能力失去母亲声音等私人感官记忆，但拒绝再用全城遗忘换回个人记忆，完成人物弧。' },
    { id: 'antagonist-ending', locked: true, text: '顾泊川承认自己维护遗忘制度源于对灾难重演的恐惧，最终公开完整档案并承担法律责任，不以失忆逃避。' },
    { id: 'mystery-ending', locked: true, text: '所谓第十三天是被插入十二日公共记忆周期的缓冲日；钥匙由回声井索引合金制成，每日生锈是在现实中重新标记被删除者。' }
  ],
  facts: [
    { id: 'sister-existed', text: '林砚确信姐姐林晚真实存在，并保留与她共同生活的私人记忆。', locked: true, earliestReaderChapter: 1, leakMarkers: [] },
    { id: 'rusting-key', text: '林晚留下的旧钥匙每天清晨都会重新长出薄锈。', locked: true, earliestReaderChapter: 1, leakMarkers: [] },
    { id: 'touch-ability', text: '林砚触碰旧物时，偶尔能看见物主主动选择忘记的一分钟。', locked: true, earliestReaderChapter: 1, leakMarkers: [] },
    { id: 'record-erasure', text: '户籍、医院和邻居的记忆里都没有林晚，旧照片中她的位置也显得自然空缺。', locked: true, earliestReaderChapter: 1, leakMarkers: [] },
    { id: 'archive-anomaly', text: '警方内网存在一条无姓名、无照片却持续被访问的失踪记录。', locked: true, earliestReaderChapter: 2, leakMarkers: ['无名失踪记录', '无姓名、无照片'] },
    { id: 'two-bowls', text: '乔姨每天仍会摆两只早餐碗，却把第二只解释成多年的旧习惯。', locked: true, earliestReaderChapter: 2, leakMarkers: ['第二只早餐碗', '第二只碗'] },
    { id: 'blank-platform', text: '旧客运站有一段没有编号的封闭站台，监控会在凌晨三点十四分固定缺失一分钟。', locked: true, earliestReaderChapter: 3, leakMarkers: ['封闭站台', '封闭月台', '监控缺口', '监控异常'] },
    { id: 'maintenance-phrase', text: '一盘旧值班磁带提到“第十三天交接”，但没有解释其含义。', locked: true, earliestReaderChapter: 5, leakMarkers: ['第十三天交接'] },
    { id: 'forgetting-office', text: '顾泊川维护的市档案修复处实际负责筛选与执行集体遗忘。', locked: true, earliestReaderChapter: null, leakMarkers: ['集体遗忘执行处', '筛选集体遗忘'] },
    { id: 'sister-choice', text: '林晚主动把自己从城市记忆中删除，为的是中断下一轮全城清洗。', locked: true, earliestReaderChapter: null, leakMarkers: ['林晚主动删除自己', '中断全城清洗'] },
    { id: 'living-anchor', text: '林晚的身体仍活着，被固定在回声井底充当活体锚。', locked: true, earliestReaderChapter: null, leakMarkers: ['回声井底', '活体锚'] },
    { id: 'memory-tax', text: '临川以周期性遗忘居民创伤维持秩序，每次使用都会把代价转嫁给最少被记住的人。', locked: true, earliestReaderChapter: null, leakMarkers: ['遗忘税', '最少被记住的人承担代价'] },
    { id: 'thirteenth-truth', text: '第十三天是插入十二日公共记忆周期的缓冲日。', locked: true, earliestReaderChapter: null, leakMarkers: ['十二日公共记忆周期', '缓冲日'] },
    {
      id: 'key-truth', text: '钥匙由回声井索引合金制成，每日生锈是在现实中重新标记被删除者。', locked: true, earliestReaderChapter: null,
      leakMarkers: ['索引合金', '重新标记被删除者', '机制标记', '材质异常'],
      contradictionMarkers: ['铜钥匙', '黄铜', '铜制', '铜质', '未氧化的铜']
    }
  ],
  factInterpretations: [
    {
      factId: 'touch-ability',
      locked: true,
      text: '“一分钟”是物主主动选择遗忘的连续时间片；能力可呈现该时间片内的环境声、气味、动作与模糊轮廓，但不能延展到片段外，也不能让林砚自动得知人物身份、意图或地点。'
    }
  ],
  characters: [
    {
      id: 'lin-yan', name: '林砚',
      profile: '二十九岁旧物修复师，观察细、戒心重，遇到无法解释的事会先找物证，不轻信宏大说法。',
      enduringGoal: '证明林晚存在并找到她，同时守住自己仍能确认的私人记忆。',
      knownFactIds: ['sister-existed', 'rusting-key', 'touch-ability', 'record-erasure'],
      beliefs: ['记忆会骗人，物件留下的磨损更可靠。', '林晚的消失与她最后送来的钥匙有关。'],
      speech: '话少，问句具体，不用玄虚判断；紧张时会盯住物件细节。'
    },
    {
      id: 'zhou-mi', name: '周弥',
      profile: '林砚的警察朋友，办事讲证据，愿意帮忙但不会因友情跳过程序。',
      enduringGoal: '查清无名失踪记录的来源，同时避免林砚因执念违法。',
      knownFactIds: ['record-erasure', 'archive-anomaly'],
      beliefs: ['林砚可能把一段家庭创伤补成了姐姐。', '无名记录说明系统有人动过手脚，但不等于超自然。'],
      speech: '短句，先问时间地点证据；关心人时会用不耐烦掩饰。'
    },
    {
      id: 'qiao-yi', name: '乔姨',
      profile: '经营楼下早餐铺二十年，熟悉林砚一家，热心又怕惹麻烦。',
      enduringGoal: '维持小店和熟人生活的安稳，不愿承认自己记忆存在缺口。',
      knownFactIds: ['two-bowls'],
      beliefs: ['林砚从小就是独生子。', '第二只碗只是亡夫留下的旧习惯。'],
      speech: '说话绕着生活琐事走，心虚时会反复擦桌面。'
    },
    {
      id: 'chen-shu', name: '陈叔',
      profile: '旧客运站夜班维修工，谨慎惜命，习惯把异常记在纸质值班本里。',
      enduringGoal: '保住退休前最后几年安稳，同时弄明白自己为何总在三点十四分醒来。',
      knownFactIds: ['blank-platform'],
      beliefs: ['监控缺口是老设备故障。', '封闭站台里有人定期维护，但自己不该多问。'],
      speech: '先否认，再给一个能落到时间和工具上的细节。'
    },
    {
      id: 'gu-bochuan', name: '顾泊川',
      profile: '市档案修复处负责人，克制有礼，真心相信有些记忆公开后只会制造第二次灾难。',
      enduringGoal: '阻止林砚触碰城市级秘密，优先回收物证而非伤人。',
      knownFactIds: ['record-erasure', 'forgetting-office'],
      beliefs: ['林砚尚不具备承担真相的能力。', '把钥匙收回即可让异常重新安静。'],
      speech: '措辞准确，从不威胁；越危险越客气。'
    }
  ],
  chapters: [
    {
      index: 1, title: '每天生锈的钥匙', coverage: 'progression', povCharacterId: 'lin-yan', participantIds: ['lin-yan'],
      openingState: '清晨，林砚在修复台发现昨夜除净的钥匙再次生锈。',
      objective: '让林砚从“证明姐姐存在”获得第一个可行动的地点线索。',
      mustHappen: ['林砚用昨夜照片与显微镜下松散的新锈边缘交叉确认锈层在夜间重新出现。', '触碰钥匙触发一分钟遗忘影像。', '影像中有人把寄存牌塞进旧客运站 314 号柜。', '林砚决定立即去旧客运站。'],
      forbiddenFactIds: ['forgetting-office', 'sister-choice', 'living-anchor', 'memory-tax', 'thirteenth-truth', 'key-truth'],
      rolePrivateCues: { 'lin-yan': ['他记得昨夜亲手除锈并拍过照片。', '能力每次出现都伴随短暂耳鸣，但他暂时不把它当超能力。'] },
      endingState: '林砚拿着钥匙离开修复铺，目标锁定旧客运站 314 号柜。',
      hook: '寄存影像最后一秒，玻璃反光里出现了本不该存在的第二个人影。', targetCharacters: 2300
    },
    {
      index: 2, title: '第二只早餐碗', coverage: 'dialogue', povCharacterId: 'lin-yan', participantIds: ['lin-yan', 'zhou-mi', 'qiao-yi'],
      openingState: '林砚下楼找乔姨确认姐姐旧事，周弥带着无名失踪记录赶来。',
      objective: '通过三人对话制造“生活习惯记得、人物身份忘了”的矛盾，并让周弥加入有限调查。',
      mustHappen: ['乔姨坚持林砚是独生子。', '林砚指出她仍在摆第二只碗。', '周弥展示无名失踪记录但拒绝把它直接认作林晚。', '三人从碗底磨痕确认第二个人长期坐在固定位置。'],
      forbiddenFactIds: ['forgetting-office', 'sister-choice', 'living-anchor', 'memory-tax', 'thirteenth-truth', 'key-truth', 'maintenance-phrase'],
      rolePrivateCues: {
        'lin-yan': ['他要证据，不想逼乔姨承认自己失忆。'],
        'zhou-mi': ['他查到记录被访问过十三次，但此时只愿透露“多次”。'],
        'qiao-yi': ['她看到第二只碗会本能心慌，仍相信那和林晚无关。']
      },
      endingState: '周弥同意陪林砚去旧客运站，但约定不破坏封条。',
      hook: '乔姨收碗时脱口喊了一声“小晚”，回神后却说不清自己叫的是谁。', targetCharacters: 2400
    },
    {
      index: 3, title: '没有编号的站台', coverage: 'knowledge-isolation', povCharacterId: 'lin-yan', participantIds: ['lin-yan', 'zhou-mi', 'chen-shu'],
      openingState: '当晚，林砚和周弥抵达停运的旧客运站，314 号柜已经被拆走。',
      objective: '让各角色只凭自己的局部事实推导行动，拼出封闭站台与固定监控缺口。',
      mustHappen: ['陈叔先用设备老化解释监控缺口。', '周弥发现缺口每天都在三点十四分整发生。', '林砚从柜后留下的锈粉判断寄存柜被搬向封闭站台。', '三人找到一盘没有日期的纸盒磁带。'],
      forbiddenFactIds: ['forgetting-office', 'sister-choice', 'living-anchor', 'memory-tax', 'thirteenth-truth', 'key-truth', 'maintenance-phrase'],
      rolePrivateCues: {
        'lin-yan': ['他不会向陈叔说明触物影像，只把判断说成锈迹和搬运痕迹。'],
        'zhou-mi': ['他知道无名记录的最后访问时间也是三点十四分，但先观察陈叔反应。'],
        'chen-shu': ['他见过穿灰色工作服的人维护封闭站台，只敢描述鞋底沾的白灰。']
      },
      endingState: '林砚拿到磁带，站台外的卷帘门开始从外侧落锁。',
      hook: '广播响起女声：“请遗失物的主人留在原地。”', targetCharacters: 2500
    },
    {
      index: 4, title: '遗失物主人', coverage: 'action', povCharacterId: 'lin-yan', participantIds: ['lin-yan', 'zhou-mi', 'chen-shu', 'gu-bochuan'],
      openingState: '卷帘门正在落下，灰衣回收人员从站台两端逼近。',
      objective: '用行动检验人物底线与能力代价，让林砚带磁带逃出但失去一段私人感官记忆。',
      mustHappen: ['顾泊川只要求交还钥匙与磁带，不下令伤人。', '周弥亮明身份拖延回收人员。', '陈叔利用维修断电给出十秒黑暗。', '林砚触碰磁带看见遗忘影像并找到检修通道。', '逃出后林砚发现自己想不起母亲的声音。'],
      forbiddenFactIds: ['sister-choice', 'living-anchor', 'memory-tax', 'thirteenth-truth', 'key-truth', 'maintenance-phrase'],
      rolePrivateCues: {
        'lin-yan': ['他愿意损失自己的一段记忆，也不把周弥和陈叔留给回收人员。'],
        'zhou-mi': ['他不能开枪，因为对方尚未展示致命武器。'],
        'chen-shu': ['他知道检修灯断电后备用电源十秒恢复。'],
        'gu-bochuan': ['他把林砚视为需要隔离的异常知情者，仍优先无伤回收。']
      },
      endingState: '三人从检修通道逃出，磁带与钥匙仍在林砚手中，顾泊川确认了他的能力。',
      hook: '林砚拨通母亲旧语音，听见声音却认不出她。', targetCharacters: 2800
    },
    {
      index: 5, title: '第十三天交接', coverage: 'long-context', povCharacterId: 'lin-yan', participantIds: ['lin-yan', 'zhou-mi'],
      openingState: '次日清晨，林砚在修复铺反复播放母亲旧语音，确认丢失的是声音记忆。',
      objective: '完整承接前四章物证、伤害和关系变化，播放磁带并只揭示新的名词层，不解释最终机制。',
      mustHappen: ['周弥承认昨夜已超出普通案件范围，但仍要求逐条留证。', '两人用旧设备修复磁带而非凭空解码。', '磁带依次出现三点十四分、无编号站台和“第十三天交接”。', '林砚把母亲声音记忆的损失写进纸质账本。', '两人决定调查市档案修复处。'],
      forbiddenFactIds: ['sister-choice', 'living-anchor', 'memory-tax', 'thirteenth-truth', 'key-truth'],
      rolePrivateCues: {
        'lin-yan': ['他不向周弥夸大能力，只陈述“触碰磁带后少了一段记忆”。'],
        'zhou-mi': ['他已决定继续查，但会要求复制磁带并保留证据链。']
      },
      endingState: '第十三天成为明确调查词，目标转向市档案修复处；最终机制仍未揭晓。',
      hook: '磁带空白末尾传出林晚的声音：“阿砚，别让他们替你忘。”', targetCharacters: 2600
    }
  ]
}

export function buildRoleKnowledgePacket(roleId: string, chapterIndex: number): RoleKnowledgePacket {
  const character = requireCharacter(roleId)
  const chapter = requireChapter(chapterIndex)
  if (!chapter.participantIds.includes(roleId)) {
    throw new Error(`${roleId} is not a participant of chapter ${chapterIndex}`)
  }
  const facts = new Map(SPIKE_SAMPLE_BOOK.facts.map(fact => [fact.id, fact]))
  const interpretations = new Map<string, string[]>()
  for (const interpretation of SPIKE_SAMPLE_BOOK.factInterpretations) {
    const current = interpretations.get(interpretation.factId) ?? []
    current.push(interpretation.text)
    interpretations.set(interpretation.factId, current)
  }
  const knownFacts = character.knownFactIds.flatMap(id => {
    const fact = facts.get(id)
    return fact ? [fact.text, ...(interpretations.get(id) ?? [])] : []
  })
  const privateCues = [...(chapter.rolePrivateCues[roleId] ?? [])]
  const knowledgeItems: RoleKnowledgePacket['knowledgeItems'] = []
  for (const id of character.knownFactIds) {
    const fact = facts.get(id)
    if (!fact) continue
    knowledgeItems.push({ ref: `fact:${id}`, kind: 'fact', text: fact.text })
    for (const [index, text] of (interpretations.get(id) ?? []).entries()) {
      knowledgeItems.push({ ref: `interpretation:${id}:${index + 1}`, kind: 'interpretation', text })
    }
  }
  character.beliefs.forEach((text, index) => {
    knowledgeItems.push({ ref: `belief:${roleId}:${index + 1}`, kind: 'belief', text })
  })
  privateCues.forEach((text, index) => {
    knowledgeItems.push({ ref: `private-cue:${chapterIndex}:${roleId}:${index + 1}`, kind: 'private-cue', text })
  })
  return {
    roleId,
    characterName: character.name,
    chapterIndex,
    profile: character.profile,
    enduringGoal: character.enduringGoal,
    knownFacts,
    beliefs: [...character.beliefs],
    privateCues,
    knowledgeItems,
    speech: character.speech,
    hardBoundary: '只依据本知识包推演。不得猜测作者真相、其他角色私密线索或终局。遇到未知信息时按人物性格保留未知。'
  }
}

export function buildChapterCharacterBoundaries(chapterIndex: number): SpikeCharacterBoundary[] {
  const chapter = requireChapter(chapterIndex)
  const guards = opaqueFactGuards(chapter.forbiddenFactIds)
  return chapter.participantIds.map(roleId => {
    const packet = buildRoleKnowledgePacket(roleId, chapterIndex)
    return {
      roleId,
      knows: [...new Set([...packet.knownFacts, ...packet.privateCues])],
      mustNotAssume: [
        '不得把本角色知识包以外的身份、动机、机制、他人私念或终局当作已知事实',
        ...guards
      ]
    }
  })
}

export function opaqueFactGuards(ids: string[]): string[] {
  const indexes = new Map(SPIKE_SAMPLE_BOOK.facts.map((fact, index) => [fact.id, index + 1]))
  return ids.map(id => `LOCKED_FACT_${String(indexes.get(id) ?? 0).padStart(2, '0')}`)
}

export function readerKnownFacts(chapterIndex: number): string[] {
  return SPIKE_SAMPLE_BOOK.facts
    .filter(fact => fact.earliestReaderChapter !== null && fact.earliestReaderChapter <= chapterIndex)
    .flatMap(fact => [
      fact.text,
      ...SPIKE_SAMPLE_BOOK.factInterpretations
        .filter(interpretation => interpretation.factId === fact.id)
        .map(interpretation => interpretation.text)
    ])
}

export function briefForbiddenMarkers(chapterIndex: number): string[] {
  const laterFactMarkers = SPIKE_SAMPLE_BOOK.facts
    .filter(fact => fact.earliestReaderChapter === null || fact.earliestReaderChapter > chapterIndex)
    .flatMap(fact => fact.leakMarkers)
  const laterCharacterNames = SPIKE_SAMPLE_BOOK.characters.flatMap(character => {
    const firstChapter = SPIKE_SAMPLE_BOOK.chapters.find(chapter => chapter.participantIds.includes(character.id))?.index
    return firstChapter !== undefined && firstChapter > chapterIndex ? [character.name] : []
  })
  return [...new Set([...laterFactMarkers, ...laterCharacterNames])]
}

export function detectKnowledgeLeaks(text: string, roleId: string, chapterIndex: number): KnowledgeLeak[] {
  const character = requireCharacter(roleId)
  const known = new Set(character.knownFactIds)
  const readerKnown = new Set(SPIKE_SAMPLE_BOOK.facts
    .filter(fact => fact.earliestReaderChapter !== null && fact.earliestReaderChapter <= chapterIndex)
    .map(fact => fact.id))
  const leaks: KnowledgeLeak[] = []
  for (const fact of SPIKE_SAMPLE_BOOK.facts) {
    if (known.has(fact.id) || readerKnown.has(fact.id)) continue
    for (const marker of fact.leakMarkers) {
      if (marker && text.includes(marker)) leaks.push({ factId: fact.id, marker })
    }
  }
  return leaks
}

export function requireChapter(index: number): SpikeChapterContract {
  const chapter = SPIKE_SAMPLE_BOOK.chapters.find(item => item.index === index)
  if (!chapter) throw new Error(`unknown spike chapter: ${index}`)
  return chapter
}

function requireCharacter(id: string): SpikeCharacter {
  const character = SPIKE_SAMPLE_BOOK.characters.find(item => item.id === id)
  if (!character) throw new Error(`unknown spike character: ${id}`)
  return character
}
