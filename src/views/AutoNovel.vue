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
          <input v-model.number="targetChapters" type="number" min="3" max="200" step="1" />
        </div>
        <div class="setup-field">
          <label>单章字数目标</label>
          <input v-model.number="targetWordsPerChapter" type="number" min="1000" max="6000" step="100" />
        </div>
        <div class="setup-field">
          <label>主题标签（逗号分隔）</label>
          <input v-model="themesRaw" type="text" placeholder="例：复仇、身世、江湖" />
        </div>
      </div>

      <div class="setup-footer">
        <div class="setup-cost-hint">
          预估成本：<strong>¥{{ estimatedCost.toFixed(2) }}</strong>
          <span class="cost-detail">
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
          </p>
        </div>
        <div class="progress-controls">
          <button v-if="isRunning" class="btn-ghost" @click="onPause">暂停</button>
          <button v-if="isPaused" class="btn-primary" @click="onResume">继续</button>
          <button class="btn-danger" @click="onStop">停止</button>
        </div>
      </div>

      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" :style="{ width: (state.progress * 100).toFixed(1) + '%' }" />
      </div>

      <div class="log-box">
        <div v-for="(line, i) in state.lastLogLines" :key="i" class="log-line">{{ line }}</div>
        <div v-if="state.lastLogLines.length === 0" class="log-empty">等待第一行日志…</div>
      </div>

      <div v-if="state.chapters.length > 0" class="chapter-preview">
        <h3>已写章节 · 最新 {{ Math.min(5, state.chapters.length) }} 章</h3>
        <div v-for="ch in latestChapters" :key="ch.index" class="chapter-mini">
          <div class="chapter-mini-head">
            <span class="mini-num">第{{ ch.index + 1 }}章</span>
            <span class="mini-title">{{ ch.title }}</span>
            <span class="mini-words">{{ ch.wordCount }}字</span>
          </div>
          <p class="mini-summary">{{ ch.summary || '(无摘要)' }}</p>
        </div>
      </div>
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
import { ref, computed, onMounted } from 'vue'
import { useAutoNovel, type AutoNovelSeed } from '@/composables/useAutoNovel'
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

const auto = useAutoNovel()
const projectStore = useProjectStore()

const state = auto.state
const isRunning = auto.isRunning
const isPaused = auto.isPaused
const canStart = auto.canStart
const canResume = auto.canResume

const phase = computed(() => state.value.phase)
const phaseLabel = computed(() => {
  const p = phase.value
  if (p === 'planning-outline') return '编剧起稿大纲…'
  if (p === 'writing-chapters') return '史官逐章撰写中'
  if (p === 'paused') return '已暂停'
  if (p === 'error') return '出错停在中间'
  if (p === 'completed') return '已完成'
  return '待启动'
})

const formValid = computed(() =>
  seedSentence.value.trim().length >= 10 &&
  targetChapters.value >= 3 &&
  targetChapters.value <= 200 &&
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

const totalWordCount = computed(() =>
  state.value.chapters.reduce((sum, c) => sum + c.wordCount, 0)
)

onMounted(async () => {
  await auto.loadPersistedState()
})

async function onStart() {
  const seed: AutoNovelSeed = {
    seedSentence: seedSentence.value.trim(),
    title: title.value.trim() || undefined,
    genre: genre.value,
    tone: tone.value,
    themes: themesRaw.value.split(/[，,、]/).map(t => t.trim()).filter(Boolean),
    targetChapters: targetChapters.value,
    targetWordsPerChapter: targetWordsPerChapter.value
  }
  await auto.start(seed)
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
  if (!confirm('清空自动模式的所有状态，包括已生成的章节。确认？')) return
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

.setup-card, .progress-card, .done-card, .error-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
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
  border-radius: 2px;
  overflow: hidden;
}
.progress-bar-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.4s;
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

.done-card h2 { color: var(--success); font-family: var(--font-serif); margin: 0 0 6px; }
.done-sub { color: var(--text-secondary); margin: 0 0 14px; }
.done-errors { color: var(--warning); font-size: 13px; padding: 8px 12px; border: 1px solid var(--warning); border-radius: var(--radius); margin-bottom: 14px; }
.done-actions, .err-actions { display: flex; gap: 10px; }

.error-card h2 { color: var(--danger); font-family: var(--font-serif); margin: 0 0 8px; }
.err-msg { color: var(--danger); font-family: var(--font-mono); font-size: 13px; padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--radius); margin: 0 0 12px; }
.err-note { color: var(--text-secondary); font-size: 12px; margin: 0 0 14px; }

@media (max-width: 720px) {
  .setup-grid { grid-template-columns: 1fr 1fr; }
  .setup-footer { flex-direction: column; align-items: stretch; }
}
</style>
