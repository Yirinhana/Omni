<template>
  <div class="auto-page">
    <header class="auto-hero" v-if="phase === 'idle'">
      <h1>从一句话开始</h1>
      <p class="hero-sub">
        写下你想看的故事，让创作台自动跑完整条管线：编剧出大纲 → 史官逐章写正文 → 完成后可继续在精修工厂精雕。
      </p>
    </header>

    <!-- 起手表单 -->
    <section v-if="phase === 'idle'" class="setup-card">
      <div class="setup-field wide">
        <label>一句话故事</label>
        <textarea
          v-model="seedSentence"
          class="seed-textarea"
          rows="4"
          placeholder="例：一个失忆的女剑客在雪山遇见了自称是她师兄的男人，但她的直觉告诉她这个人是仇家。"
        />
      </div>

      <div class="setup-grid">
        <div class="setup-field">
          <label>作品名</label>
          <input v-model="title" type="text" placeholder="可留空 · 编剧会自动起名" />
        </div>
        <div class="setup-field">
          <label>题材</label>
          <select v-model="genre">
            <option v-for="g in GENRES" :key="g" :value="g">{{ g }}</option>
          </select>
        </div>
        <div class="setup-field">
          <label>基调</label>
          <select v-model="tone">
            <option v-for="t in TONES" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div class="setup-field">
          <label>章数目标</label>
          <input v-model.number="targetChapters" type="number" min="3" max="1000" step="1" />
        </div>
        <div class="setup-field">
          <label>单章字数目标</label>
          <input v-model.number="targetWordsPerChapter" type="number" min="1000" max="6000" step="100" />
        </div>
        <div class="setup-field">
          <label>主题标签（逗号分隔）</label>
          <input v-model="themesRaw" type="text" placeholder="例：复仇、身世、江湖" />
        </div>
        <div class="setup-field">
          <label>市场风格</label>
          <select v-model="marketStyle">
            <option value="tomato">番茄爆款（快节奏 · 章章爽点钩子）</option>
            <option value="general">通用网文（去掉平台强制要求）</option>
            <option value="free">自由发挥（只保留字数与衔接）</option>
          </select>
        </div>
      </div>

      <div class="setup-options">
        <label class="opt-check">
          <input type="checkbox" v-model="autoBuildBible" />
          <span>
            <strong>自动构建设定圣经</strong>
            <em>没有 studio_bible.json 时，先跑世界构建师从种子扩出世界规则/人物/派系，再交给编剧。关闭则跳过（编剧凭一句话硬编，长篇容易世界观飘忽）。</em>
          </span>
        </label>
        <label class="opt-check">
          <input type="checkbox" v-model="reviewCanon" />
          <span>
            <strong>写正文前先看故事圣经</strong>
            <em>先定稿家谱/角色卡/序列号/动机/反派计划（故事 canon），停下来给你过目改，确认再开写。全书身份从这里钉死、不再漂。关闭则全自动一键。</em>
          </span>
        </label>
      </div>

      <div v-if="isLongForm" class="long-form-banner">
        <strong>长篇模式将自动启用</strong>
        <div class="long-form-notes">
          目标 {{ targetChapters }} 章 · 约 {{ totalTargetWan }} 万字。管线会：
          <ol>
            <li>只出【卷纲】（5-15 卷）而不是一次性 400 章</li>
            <li>写到哪一卷就展开哪一卷的章纲（按需 lazy）</li>
            <li>每章 prompt 只带当前卷 + 最近 3 章摘要 + 世界状态摘要</li>
            <li>每章后跑一次档案师更新 world_state.json（人物位置、伏笔、势力状态）</li>
          </ol>
          <div class="long-form-warn">预计时间 {{ estimatedHours }} 小时 · 建议留足单章硬预算，不然中间可能被 abort</div>
        </div>
      </div>

      <div class="setup-footer">
        <div class="setup-cost-hint">
          预估成本：<strong>¥{{ estimatedCost.toFixed(2) }}</strong>
          <span class="cost-detail">
            <template v-if="autoBuildBible">· 圣经 ~1 次世界构建（{{ formatTokens(15_000) }} tok）</template>
            · 大纲 ~1 次编剧调用（{{ formatTokens(30_000) }} tok）
            · {{ targetChapters }} 章 × ~{{ formatTokens(targetWordsPerChapter * 2) }} tok
          </span>
        </div>
        <div class="setup-actions">
          <button v-if="canResume" class="btn-ghost" @click="onResume">继续上次未完成</button>
          <button class="btn-primary" :disabled="!formValid || !canStart" @click="onStart">
            开始生成
          </button>
        </div>
      </div>

      <p v-if="canResume" class="resume-hint">
        检测到上次未完成的自动生成（{{ state.chapters.length }}/{{ state.totalChapters }} 章已写），点击"继续上次未完成"续跑。
      </p>
    </section>

    <!-- 进行中 -->
    <section v-else-if="isRunning || isPaused" class="progress-card">
      <div class="progress-head">
        <div>
          <h2>{{ phaseLabel }}</h2>
          <p class="progress-sub">
            <span v-if="state.outline">《{{ state.outline.title }}》</span>
            <span v-if="state.totalChapters > 0"> · 第 {{ state.currentChapter }} / {{ state.totalChapters }} 章</span>
            <span v-if="currentVolumeLabel" class="volume-hint">{{ currentVolumeLabel }}</span>
            <span v-if="etaLabel" class="eta-hint"> {{ etaLabel }}</span>
          </p>
        </div>
        <div class="progress-controls">
          <button v-if="isRunning" class="btn-ghost" @click="onPause">暂停</button>
          <button v-if="isPaused" class="btn-primary" @click="onResume">继续</button>
          <button class="btn-danger" @click="onStop">停止</button>
          <button class="btn-ghost" @click="onReset">回滚重开</button>
        </div>
      </div>

      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" :style="{ width: (state.progress * 100).toFixed(1) + '%' }" />
      </div>

      <div class="grill-risk" v-if="unresolvedGrillHigh > 0">
        拷问质量门仍有未闭环高危 {{ unresolvedGrillHigh }} 处。完全访问会继续写作；逐步审批需在停靠点确认后继续。
      </div>

      <div class="log-box">
        <div v-for="(line, i) in state.lastLogLines" :key="i" class="log-line" :class="{ 'log-line--danger': isDangerLog(line) }">{{ line }}</div>
        <div v-if="state.lastLogLines.length === 0" class="log-empty">等待第一行日志…</div>
      </div>

      <!-- 小观点注入：不打断自动推进的低成本干预 -->
      <div class="vp-box">
        <div class="vp-input-row">
          <input v-model="vpText" class="vp-input" spellcheck="false"
            placeholder='插一句观点，例：主角这里不要太圣母 / 这卷更压抑 / 这章爽点直接'
            @keyup.enter="submitViewpoint" />
          <select v-model="vpScope" class="vp-scope">
            <option value="chapter">下一章</option>
            <option value="volume">本卷</option>
            <option value="global">全局</option>
          </select>
          <button class="btn-ghost btn-sm" @click="submitViewpoint">注入</button>
        </div>
        <div v-if="activeViewpoints.length" class="vp-list">
          <span v-for="v in activeViewpoints" :key="v.id" class="vp-tag">
            {{ v.scope === 'global' ? '全局' : v.scope === 'volume' ? '本卷' : '下章' }}·{{ v.text }}
            <i class="vp-x" @click="auto.removeViewpoint(v.id)">✕</i>
          </span>
        </div>
      </div>

      <div v-if="state.chapters.length > 0" class="chapter-preview">
        <div class="chapter-preview-head">
          <h3>已写章节 · 最新 {{ Math.min(5, state.chapters.length) }} 章</h3>
          <button class="btn-ghost btn-sm" @click="$router.push('/reader')">去藏本读全部 {{ state.chapters.length }} 章</button>
        </div>
        <div v-for="ch in latestChapters" :key="ch.index" class="chapter-mini">
          <div class="chapter-mini-head clickable" @click="toggleChapter(ch.index)">
            <span class="mini-num">第{{ ch.index + 1 }}章</span>
            <span class="mini-title">{{ ch.title }}</span>
            <span class="mini-words">{{ ch.wordCount }}字</span>
            <span class="mini-toggle">{{ expandedChapter === ch.index ? '收起' : '阅读' }}</span>
            <span class="mini-regen" :class="{ bad: ch.wordCount === 0 }" @click.stop="auto.regenerateChapter(ch.index)">重写</span>
          </div>
          <p class="mini-summary">{{ ch.summary || '(无摘要)' }}</p>
          <div v-if="expandedChapter === ch.index" class="mini-content">{{ ch.content || '(本章生成失败，无正文)' }}</div>
        </div>
      </div>
    </section>

    <!-- 故事圣经评审闸门 -->
    <section v-else-if="phase === 'awaiting-canon-review'" class="canon-card">
      <h2>故事圣经已定稿 · 请过目 / 修改</h2>
      <p class="canon-hint">全书唯一权威：主次角色卡/属性/关系/动机/反派计划从这里钉死。可直接在下面编辑，保存后确认开写。</p>
      <div v-if="canonDraft" class="canon-body">
        <div class="canon-sec"><h3>主角</h3><p>{{ canonDraft.protagonist }}</p></div>
        <div class="canon-sec">
          <h3>角色卡（{{ canonDraft.cards.length }} · 主次全定）</h3>
          <div v-for="(c, i) in canonDraft.cards" :key="i" class="canon-char canon-edit-card">
            <div class="canon-char-head">
              <strong>{{ c.name }}</strong>
              <span v-if="c.aliases.length" class="canon-motive">（{{ c.aliases.join('、') }}）</span>
              <span class="canon-motive">{{ c.role === 'major' ? '主要' : '次要' }}</span>
              <span v-if="c.relationships.length" class="canon-motive"> · 关系：{{ c.relationships.map(r => r.who + '=' + r.as).join('，') }}</span>
            </div>
            <label class="canon-field"><span>属性</span><input v-model="attrDrafts[i]" spellcheck="false" placeholder="境界:先天 门派:华山（空格分隔的 键:值）" /></label>
            <label class="canon-field"><span>核心动机</span><input v-model="c.motivation.core" spellcheck="false" /></label>
            <label class="canon-field"><span>底线</span><input v-model="c.motivation.redLine" spellcheck="false" /></label>
            <label class="canon-field"><span>说话习惯</span><input v-model="c.speechStyle" spellcheck="false" /></label>
          </div>
        </div>
        <div v-if="canonDraft.villainPlan" class="canon-sec">
          <h3>反派真实计划</h3>
          <label class="canon-field"><span>{{ canonDraft.villainPlan.who }}</span><textarea v-model="canonDraft.villainPlan.truePlan" rows="3" spellcheck="false"></textarea></label>
        </div>
        <div v-if="canonDraft.mysteries.length" class="canon-sec">
          <h3>核心谜底</h3>
          <label v-for="(m, i) in canonDraft.mysteries" :key="i" class="canon-field"><span>{{ m.question }}</span><input v-model="m.answer" spellcheck="false" /></label>
        </div>
        <div class="canon-sec">
          <h3>结局走向</h3>
          <textarea v-model="canonDraft.endingDirection" rows="3" class="canon-textarea" spellcheck="false"></textarea>
        </div>
      </div>
      <div class="canon-actions">
        <button class="btn-ghost" @click="saveCanonDraft">保存修改</button>
        <button class="btn-primary" @click="confirmCanon">确认，开始写正文</button>
        <button class="btn-ghost" @click="onReset">重来</button>
      </div>
      <p class="canon-note">点"确认"会自动保存当前编辑再开写。姓名/关系要大改的话，改 story_canon.json 后点确认（会重新读取）。</p>
    </section>

    <!-- 完成 -->
    <section v-else-if="phase === 'completed'" class="done-card">
      <h2>写完了 ✓</h2>
      <p class="done-sub">
        《{{ state.outline?.title || '未命名' }}》共 {{ state.chapters.length }} 章 ·
        累计 {{ totalWordCount.toLocaleString() }} 字
      </p>
      <div v-if="state.errors.length > 0" class="done-errors">
        有 {{ state.errors.length }} 章生成失败，可去精修工厂人工重写。
      </div>
      <div class="done-actions">
        <button class="btn-primary" @click="$router.push('/reader')">去阅读器读全书</button>
        <button class="btn-ghost" @click="$router.push('/refinery')">进精修工厂去 AI 味</button>
        <button class="btn-ghost" @click="onReset">再生成一部</button>
      </div>
      <div v-if="state.chapters.length > 0" class="chapter-preview">
        <div class="chapter-preview-head">
          <h3>快速翻看 · 最近 {{ doneChapters.length }} 章</h3>
          <span class="mini-words">全部章节在藏本（阅读器）里</span>
        </div>
        <div v-for="ch in doneChapters" :key="ch.index" class="chapter-mini">
          <div class="chapter-mini-head clickable" @click="toggleChapter(ch.index)">
            <span class="mini-num">第{{ ch.index + 1 }}章</span>
            <span class="mini-title">{{ ch.title }}</span>
            <span class="mini-words">{{ ch.wordCount }}字</span>
            <span class="mini-toggle">{{ expandedChapter === ch.index ? '收起' : '阅读' }}</span>
            <span class="mini-regen" :class="{ bad: ch.wordCount === 0 }" @click.stop="auto.regenerateChapter(ch.index)">重写</span>
          </div>
          <div v-if="expandedChapter === ch.index" class="mini-content">{{ ch.content || '(本章生成失败，无正文)' }}</div>
        </div>
      </div>
    </section>

    <!-- 余额/额度不足：可断点续跑 -->
    <section v-else-if="phase === 'insufficient-balance'" class="balance-card">
      <h2>余额 / 额度不足 · 已暂停</h2>
      <p class="balance-msg">{{ state.lastError || 'API 余额耗尽' }}</p>
      <p class="balance-note">
        已保存到第 <strong>{{ state.chapters.length }}</strong> 章（共 {{ state.totalChapters }} 章目标）。
        <br />
        <strong>下一步</strong>：去对应产商充值 / 续订，回来点"继续"从下一章接着写。
        进度不会丢，中途关掉应用也可以，重开自动检测到会亮起"继续"按钮。
      </p>
      <div class="balance-actions">
        <button class="btn-primary" @click="onResume">充完了，继续写</button>
        <button class="btn-ghost" @click="onReset">放弃这次，重开</button>
      </div>
    </section>

    <!-- 卷间停靠：本卷写完，等用户检阅 -->
    <section v-else-if="phase === 'awaiting-volume-review'" class="balance-card">
      <h2>本卷完成 · 停靠检阅中</h2>
      <p>建议去「主理人」页看卷末汇报和下卷预告；也可以直接继续。</p>
      <button class="btn-primary" @click="auto.resume()">继续写下一卷</button>
    </section>

    <!-- 出错 -->
    <section v-else-if="phase === 'error'" class="error-card">
      <h2>管线出错停在中间</h2>
      <p class="err-msg">{{ state.lastError || '未知错误' }}</p>
      <p v-if="state.chapters.length > 0" class="err-note">
        已完成 {{ state.chapters.length }} 章，可以继续；或重置后从头再来。
      </p>
      <div class="err-actions">
        <button class="btn-primary" @click="onResume">继续</button>
        <button class="btn-ghost" @click="onReset">重置</button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useAutoNovel, type AutoNovelSeed, LONG_FORM_THRESHOLD } from '@/composables/useAutoNovel'
import type { MarketStyle } from '@/prompts/agents/chronicler'
import type { StoryCanon } from '@/utils/storyCanon'
import { useProjectStore } from '@/stores/project'

const GENRES = ['玄幻', '仙侠', '科幻', '都市', '历史', '悬疑', '言情', '无限流', '末日', '其他']
const TONES = ['严肃正剧', '黑暗深沉', '平衡写实', '轻松明快', '史诗宏大']

const seedSentence = ref('')
const title = ref('')
const genre = ref('玄幻')
const tone = ref('严肃正剧')
const targetChapters = ref(30)
const targetWordsPerChapter = ref(2500)
const themesRaw = ref('')
const marketStyle = ref<MarketStyle>('tomato')

const auto = useAutoNovel()
const projectStore = useProjectStore()

const autoBuildBible = ref(true)
const reviewCanon = ref(false)

const state = auto.state
const isRunning = auto.isRunning
const isPaused = auto.isPaused
const canStart = auto.canStart
const canResume = auto.canResume
const etaSeconds = auto.etaSeconds

function isDangerLog(line: string): boolean {
  return line.includes('【高危】') || line.includes('未闭环高危')
}

const unresolvedGrillHigh = computed(() => Object.values(state.value.grillReports || {})
  .reduce((total, report) => total + (report?.unresolvedHigh || 0), 0))

const phase = computed(() => state.value.phase)
const phaseLabel = computed(() => {
  const p = phase.value
  if (p === 'building-world') return '世界构建师起稿设定圣经…'
  if (p === 'building-canon') return '总设定师定稿故事圣经（家谱/角色/动机）…'
  if (p === 'awaiting-canon-review') return '故事圣经已定稿 · 等你过目'
  if (p === 'awaiting-volume-review') return '本卷完成 · 停靠检阅中'
  if (p === 'planning-outline') return '编剧起稿大纲…'
  if (p === 'expanding-volume') return '编剧展开当前卷章纲…'
  if (p === 'writing-chapters') return '史官逐章撰写中'
  if (p === 'paused') return '已暂停'
  if (p === 'error') return '出错停在中间'
  if (p === 'insufficient-balance') return '余额不足 · 已暂停等你充值'
  if (p === 'completed') return '已完成'
  return '待启动'
})

const etaLabel = computed(() => {
  if (state.value.phase !== 'writing-chapters') return ''
  const s = etaSeconds.value
  if (s === null) return '· 前 2 章后开始 ETA 估算'
  if (s <= 0) return '· 即将完成'
  const min = Math.round(s / 60)
  if (min < 1) return `· 剩余约 ${s} 秒`
  if (min < 60) return `· 剩余约 ${min} 分钟`
  const h = Math.floor(min / 60)
  const m = min % 60
  return `· 剩余约 ${h} 小时${m > 0 ? ` ${m} 分钟` : ''}`
})

const isLongForm = computed(() => targetChapters.value > LONG_FORM_THRESHOLD)
const totalTargetWords = computed(() => targetChapters.value * targetWordsPerChapter.value)
const totalTargetWan = computed(() => (totalTargetWords.value / 10000).toFixed(1))

const currentVolumeLabel = computed(() => {
  if (state.value.mode !== 'long' || state.value.volumes.length === 0) return ''
  const idx = state.value.currentVolumeIndex
  const cur = state.value.volumes[idx]
  if (!cur) return ''
  return `· 第 ${idx + 1}/${state.value.volumes.length} 卷《${cur.title}》`
})

const formValid = computed(() =>
  seedSentence.value.trim().length >= 10 &&
  targetChapters.value >= 3 &&
  targetChapters.value <= 1000 &&
  targetWordsPerChapter.value >= 1000
)

const estimatedCost = computed(() => {
  // 粗估：每章约 (target_words * 2) input+output tokens
  const perChapter = targetWordsPerChapter.value * 2
  const outlineTokens = 30_000
  const totalTokens = outlineTokens + perChapter * targetChapters.value
  const priceIn = projectStore.apiUsage.promptPrice || 0.0012
  const priceOut = projectStore.apiUsage.completionPrice || 0.006
  const avgPrice = (priceIn + priceOut) / 2
  return (totalTokens / 1000) * avgPrice
})

function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}

const latestChapters = computed(() =>
  [...state.value.chapters].slice(-5).reverse()
)

// 完成卡的快速翻看列表：只取最近 20 章，800 章全量 v-for 会卡（全量去阅读器）
const doneChapters = computed(() =>
  [...state.value.chapters].slice(-20).reverse()
)

const expandedChapter = ref<number | null>(null)
function toggleChapter(index: number) {
  expandedChapter.value = expandedChapter.value === index ? null : index
}

const totalWordCount = computed(() =>
  state.value.chapters.reduce((sum, c) => sum + c.wordCount, 0)
)

const estimatedHours = computed(() => {
  // 长篇：每章 ~90s（chronicler+archivist）+ 展开卷偶尔 ~30s
  // 短篇：每章 ~60s
  const perChapterSec = isLongForm.value ? 90 : 60
  const totalSec = targetChapters.value * perChapterSec + (isLongForm.value ? 60 * 6 : 30)
  return (totalSec / 3600).toFixed(1)
})

// 回到起手表单时（重开 / 重启应用）用上次的种子回填，不逼用户重打
function fillFormFromSeed(seed: typeof state.value.seed) {
  if (!seed) return
  seedSentence.value = seed.seedSentence
  title.value = seed.title || ''
  genre.value = seed.genre
  tone.value = seed.tone
  themesRaw.value = seed.themes.join('、')
  targetChapters.value = seed.targetChapters
  targetWordsPerChapter.value = seed.targetWordsPerChapter
  marketStyle.value = seed.marketStyle || 'tomato'
  reviewCanon.value = state.value.reviewCanon
}

// ── 小观点注入 ──
const vpText = ref('')
const vpScope = ref<'chapter' | 'volume' | 'global'>('chapter')
const activeViewpoints = computed(() => (state.value.viewpoints || []).filter(v => v.active))

async function submitViewpoint() {
  if (!vpText.value.trim()) return
  await auto.addViewpoint(vpText.value, vpScope.value)
  vpText.value = ''
}

// ── 评审卡行内编辑：进入评审态时深拷贝一份草稿，编辑草稿不碰 readonly state ──
const canonDraft = ref<StoryCanon | null>(null)
const attrDrafts = ref<string[]>([])   // 每张卡属性的 "键:值 键:值" 字符串形式

function buildCanonDraft() {
  if (!state.value.canon) { canonDraft.value = null; return }
  canonDraft.value = JSON.parse(JSON.stringify(state.value.canon))
  attrDrafts.value = canonDraft.value!.cards.map(c =>
    Object.entries(c.attributes || {}).map(([k, v]) => `${k}:${v}`).join(' ')
  )
}

function applyAttrDrafts() {
  const d = canonDraft.value
  if (!d) return
  d.cards.forEach((c, i) => {
    const parsed: Record<string, string> = {}
    for (const tok of (attrDrafts.value[i] || '').split(/\s+/).filter(Boolean)) {
      const idx = tok.indexOf(':')
      if (idx > 0) parsed[tok.slice(0, idx)] = tok.slice(idx + 1)
    }
    c.attributes = parsed
  })
}

async function saveCanonDraft() {
  if (!canonDraft.value) return
  applyAttrDrafts()
  await auto.saveCanonEdits(JSON.parse(JSON.stringify(canonDraft.value)))
}

async function confirmCanon() {
  await saveCanonDraft()
  await auto.approveCanon()
}

watch(phase, p => {
  if (p === 'idle') fillFormFromSeed(state.value.seed)
  if (p === 'awaiting-canon-review') buildCanonDraft()
})

onMounted(async () => {
  await auto.loadPersistedState()
  if (phase.value === 'idle') fillFormFromSeed(state.value.seed)
  if (phase.value === 'awaiting-canon-review') buildCanonDraft()
})

async function onStart() {
  // 拦一道：还有上次的章节没跑完时，开始生成会另起新书。让用户明确确认，
  // 别再发生"误点停止→习惯性点开始生成→覆盖已写内容"
  if (state.value.chapters.length > 0) {
    const ok = confirm(
      `检测到上次还有 ${state.value.chapters.length} 章未跑完。\n` +
      `"开始生成"会另起一本新书（旧章节会自动备份到 shared_workspace）。\n` +
      `想接着写上次的，请点"取消"再点"继续上次未完成"。\n\n确定要另起新书吗？`
    )
    if (!ok) return
  }
  const seed: AutoNovelSeed = {
    seedSentence: seedSentence.value.trim(),
    title: title.value.trim() || undefined,
    genre: genre.value,
    tone: tone.value,
    themes: themesRaw.value.split(/[，,、]/).map(t => t.trim()).filter(Boolean),
    targetChapters: targetChapters.value,
    targetWordsPerChapter: targetWordsPerChapter.value,
    marketStyle: marketStyle.value
  }
  await auto.start(seed, { autoBuildBible: autoBuildBible.value, retriesPerChapter: 3, reviewCanon: reviewCanon.value })
}

async function onResume() {
  await auto.resume()
}

function onPause() {
  auto.pause()
}

async function onStop() {
  if (!confirm('停止会保留已写章节但中断当前调用，确认？')) return
  auto.cancel()
}

async function onReset() {
  if (!confirm('回滚到起手表单？已生成的章节会先备份到 shared_workspace 再清空，种子和参数保留。确认？')) return
  await auto.reset()
}
</script>

<style scoped>
.auto-page {
  height: 100%;
  overflow-y: auto;
  padding: 32px 40px 60px;
  max-width: 960px;
  margin: 0 auto;
}

.auto-hero { margin-bottom: 24px; }
.auto-hero h1 { margin: 0 0 8px; font-family: var(--font-serif); font-size: 32px; letter-spacing: 0.08em; color: var(--text); }
.hero-sub { color: var(--text-secondary); font-size: 14px; line-height: 1.7; max-width: 640px; }

.setup-card, .progress-card, .done-card, .error-card, .balance-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 24px 28px;
  margin-bottom: 20px;
}

.setup-field { display: flex; flex-direction: column; gap: 6px; }
.setup-field.wide { margin-bottom: 20px; }
.setup-field label {
  font-family: var(--font-serif);
  font-size: 12px;
  color: var(--text-muted);
  letter-spacing: 0.05em;
}
.setup-field input, .setup-field select, .seed-textarea {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 10px;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
}
.setup-field input:focus, .setup-field select:focus, .seed-textarea:focus {
  outline: none;
  border-color: var(--accent);
}
.seed-textarea {
  font-size: 15px;
  line-height: 1.7;
  resize: vertical;
  min-height: 96px;
}

.setup-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 20px;
  margin-bottom: 24px;
}

.setup-options {
  margin-bottom: 20px;
}
.opt-check {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.opt-check:hover {
  background: var(--accent-subtle);
  border-color: var(--border-strong);
}
.opt-check input[type="checkbox"] { flex-shrink: 0; margin-top: 3px; }
.opt-check span { display: flex; flex-direction: column; gap: 4px; }
.opt-check strong { color: var(--text); font-family: var(--font-serif); font-size: 13px; letter-spacing: 0.05em; font-weight: 500; }
.opt-check em { color: var(--text-muted); font-size: 12px; font-style: normal; line-height: 1.6; }

.eta-hint { color: var(--accent); font-family: var(--font-mono); }
.volume-hint { color: var(--warning); font-family: var(--font-serif); }

.long-form-banner {
  margin-bottom: 20px;
  padding: 12px 14px;
  background: color-mix(in srgb, var(--warning) 8%, transparent);
  border: 1px solid var(--warning);
  border-radius: var(--radius);
}
.long-form-banner strong { display: block; color: var(--warning); font-family: var(--font-serif); font-size: 13px; margin-bottom: 6px; letter-spacing: 0.05em; }
.long-form-notes { font-size: 12px; color: var(--text-secondary); line-height: 1.7; }
.long-form-notes ol { margin: 4px 0; padding-left: 20px; }
.long-form-notes li { margin-bottom: 2px; }
.long-form-warn { margin-top: 8px; color: var(--warning); font-family: var(--font-mono); font-size: 11px; }

.setup-footer {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  border-top: 1px solid var(--border);
  padding-top: 16px;
}
.setup-cost-hint { font-size: 12px; color: var(--text-muted); }
.setup-cost-hint strong { color: var(--accent); font-family: var(--font-mono); }
.cost-detail { display: block; margin-top: 2px; font-family: var(--font-mono); }
.setup-actions { display: flex; gap: 8px; }

.resume-hint {
  margin-top: 12px;
  font-size: 12px;
  color: var(--warning);
  padding: 8px 12px;
  background: color-mix(in srgb, var(--warning) 8%, transparent);
  border: 1px solid var(--warning);
  border-radius: var(--radius);
}

.btn-primary, .btn-ghost, .btn-danger {
  padding: 8px 16px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
  border-radius: var(--radius);
  cursor: pointer;
  letter-spacing: 0.05em;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.btn-primary { background: var(--accent); border-color: var(--accent); color: var(--paper, #f6f1e6); }
.btn-primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-ghost:hover { color: var(--accent); border-color: var(--accent); }
.btn-danger { color: var(--danger); border-color: var(--danger); }
.btn-danger:hover { background: color-mix(in srgb, var(--danger) 12%, transparent); }

.progress-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.progress-head h2 { margin: 0 0 4px; font-family: var(--font-serif); font-size: 18px; }
.progress-sub { font-size: 12px; color: var(--text-muted); margin: 0; }
.progress-controls { display: flex; gap: 8px; }

.progress-bar-wrap {
  margin: 20px 0 12px;
  height: 6px;
  background: var(--bg-tertiary);
  border-radius: var(--radius-full);
  overflow: hidden;
}
.progress-bar-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.4s;
}

.grill-risk {
  margin: 0 0 10px;
  padding: 9px 12px;
  border: 1px solid var(--danger);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
  font-size: 12px;
  line-height: 1.5;
}

.log-box {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 12px;
  max-height: 200px;
  overflow-y: auto;
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.7;
  color: var(--text-secondary);
}
.log-line--danger { color: var(--danger); font-weight: 600; }
.log-line { padding: 1px 0; }
.log-empty { color: var(--text-muted); font-style: italic; }

.chapter-preview { margin-top: 20px; }
.chapter-preview h3 { font-family: var(--font-serif); font-size: 13px; color: var(--text-muted); margin: 0 0 10px; }
.chapter-mini {
  border-top: 1px solid var(--border);
  padding: 8px 0;
}
.chapter-mini-head { display: flex; gap: 10px; align-items: baseline; font-size: 13px; }
.mini-num { font-family: var(--font-mono); color: var(--text-muted); }
.mini-title { font-family: var(--font-serif); color: var(--text); flex: 1; }
.mini-words { font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); }
.mini-summary { font-size: 12px; color: var(--text-secondary); margin: 3px 0 0; line-height: 1.6; }
.chapter-preview-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.chapter-preview-head h3 { margin: 0; }
.btn-sm { font-size: 12px; padding: 4px 10px; }
.chapter-mini-head.clickable { cursor: pointer; }
.chapter-mini-head.clickable:hover .mini-title { color: var(--accent); }
.mini-toggle { font-size: 11px; color: var(--accent); font-family: var(--font-mono); white-space: nowrap; }
.mini-regen { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); white-space: nowrap; cursor: pointer; }
.mini-regen:hover { color: var(--accent); }
.mini-regen.bad { color: var(--danger); }

.canon-card { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 24px 28px; margin-bottom: 20px; }
.canon-card h2 { font-family: var(--font-serif); color: var(--text); margin: 0 0 6px; }
.canon-hint { color: var(--text-secondary); font-size: 13px; line-height: 1.7; margin: 0 0 14px; }
.canon-body { max-height: 52vh; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); padding: 12px 14px; background: var(--paper); }
.canon-sec { margin-bottom: 12px; }
.canon-sec h3 { font-family: var(--font-serif); font-size: 13px; color: var(--text-muted); margin: 0 0 4px; }
.canon-sec p { font-size: 13px; color: var(--text); margin: 2px 0; line-height: 1.6; }
.canon-char { font-size: 13px; color: var(--text); margin: 3px 0; line-height: 1.6; }
.canon-seq { font-family: var(--font-mono); font-size: 11px; color: var(--accent); margin: 0 6px; }
.canon-motive { color: var(--text-secondary); }
.canon-actions { display: flex; gap: 10px; margin-top: 14px; }
.canon-note { color: var(--text-muted); font-size: 12px; margin: 10px 0 0; }
.vp-box { margin-top: 12px; }
.vp-input-row { display: flex; gap: 8px; align-items: center; }
.vp-input {
  flex: 1; padding: 6px 10px; font-size: 12px;
  background: var(--bg-secondary); color: var(--text);
  border: 1px solid var(--border); border-radius: var(--radius);
}
.vp-scope {
  padding: 6px 6px; font-size: 12px;
  background: var(--bg-secondary); color: var(--text);
  border: 1px solid var(--border); border-radius: var(--radius);
}
.vp-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.vp-tag {
  font-size: 11px; color: var(--text-secondary);
  border: 1px solid var(--border); border-radius: var(--radius);
  padding: 2px 8px; display: inline-flex; align-items: center; gap: 6px;
}
.vp-x { cursor: pointer; font-style: normal; color: var(--text-muted); }
.vp-x:hover { color: var(--danger); }

.canon-edit-card { border-top: 1px solid var(--border); padding: 8px 0; }
.canon-char-head { margin-bottom: 4px; }
.canon-field { display: flex; align-items: flex-start; gap: 8px; margin: 3px 0; font-size: 12px; }
.canon-field span { flex: 0 0 72px; color: var(--text-muted); padding-top: 4px; }
.canon-field input, .canon-field textarea, .canon-textarea {
  flex: 1; width: 100%; box-sizing: border-box;
  background: var(--bg-secondary); color: var(--text);
  border: 1px solid var(--border); border-radius: var(--radius);
  font-size: 12px; padding: 4px 8px; font-family: inherit;
}
.canon-textarea { display: block; }
.mini-content {
  margin-top: 8px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--text);
  font-size: 13px;
  line-height: 1.9;
  white-space: pre-wrap;
  max-height: 420px;
  overflow-y: auto;
}

.done-card h2 { color: var(--success); font-family: var(--font-serif); margin: 0 0 6px; }
.done-sub { color: var(--text-secondary); margin: 0 0 14px; }
.done-errors { color: var(--warning); font-size: 13px; padding: 8px 12px; border: 1px solid var(--warning); border-radius: var(--radius); margin-bottom: 14px; }
.done-actions, .err-actions { display: flex; gap: 10px; }

.error-card h2 { color: var(--danger); font-family: var(--font-serif); margin: 0 0 8px; }
.err-msg { color: var(--danger); font-family: var(--font-mono); font-size: 13px; padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--radius); margin: 0 0 12px; }
.err-note { color: var(--text-secondary); font-size: 12px; margin: 0 0 14px; }

.balance-card h2 { color: var(--warning); font-family: var(--font-serif); margin: 0 0 8px; }
.balance-msg { color: var(--warning); font-family: var(--font-mono); font-size: 13px; padding: 8px 12px; border: 1px solid var(--warning); border-radius: var(--radius); margin: 0 0 12px; word-break: break-all; }
.balance-note { color: var(--text-secondary); font-size: 13px; line-height: 1.7; margin: 0 0 16px; }
.balance-note strong { color: var(--ink); }
.balance-actions { display: flex; gap: 10px; }

@media (max-width: 720px) {
  .setup-grid { grid-template-columns: 1fr 1fr; }
  .setup-footer { flex-direction: column; align-items: stretch; }
}
</style>
