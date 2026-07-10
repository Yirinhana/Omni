<template>
  <div class="health-page">
    <header class="health-header">
      <div>
        <h1>项目健康度</h1>
        <p>{{ report.headline }}</p>
      </div>
      <button class="icon-button" title="刷新状态" :disabled="loading" @click="refresh">
        <span :class="{ spinning: loading }">↻</span>
      </button>
    </header>

    <section class="health-overview">
      <div class="score-block" :class="report.status">
        <span class="score-label">健康分</span>
        <strong>{{ report.score }}</strong>
      </div>
      <div class="metric-grid">
        <div v-for="metric in report.metrics" :key="metric.label" class="metric-item" :class="metric.severity">
          <span class="metric-label">{{ metric.label }}</span>
          <strong>{{ metric.value }}</strong>
          <span class="metric-hint">{{ metric.hint }}</span>
        </div>
      </div>
    </section>

    <section class="health-section">
      <div class="section-title">
        <h2>状态来源</h2>
        <span>{{ sourceSummary }}</span>
      </div>
      <div class="source-grid">
        <div v-for="source in sources" :key="source.key" class="source-item" :class="{ loaded: source.loaded, failed: source.error }">
          <span class="source-name">{{ source.label }}</span>
          <span class="source-file">{{ source.file }}</span>
          <span class="source-status">{{ source.loaded ? '已读取' : source.error || '无数据' }}</span>
        </div>
      </div>
    </section>

    <section class="health-section">
      <div class="section-title">
        <h2>优先处理</h2>
        <span>{{ report.nextActions.length }} 项</span>
      </div>
      <ol v-if="report.nextActions.length" class="action-list">
        <li v-for="action in report.nextActions" :key="action">{{ action }}</li>
      </ol>
      <p v-else class="empty">当前没有需要优先处理的项目。</p>
    </section>

    <section v-if="report.reviewQueue.length > 0" class="health-section">
      <div class="section-title">
        <h2>章节审阅队列</h2>
        <span>{{ report.reviewQueue.length }} 章待处理</span>
      </div>
      <div class="review-queue">
        <div v-for="item in report.reviewQueue" :key="item.index + '-' + item.reason" class="review-item" :class="item.severity">
          <div class="review-line">
            <span class="review-index">第{{ item.index + 1 }}章</span>
            <span class="review-title">{{ item.title }}</span>
            <span class="review-tag" :class="item.reason">{{ item.reasonLabel }}</span>
            <button class="review-jump" @click="jumpToChapter(item.index)">去处理 →</button>
          </div>
          <div class="review-detail">{{ item.detail }}</div>
        </div>
      </div>
    </section>

    <section class="health-section">
      <div class="section-title">
        <h2>诊断结果</h2>
        <span>{{ report.findings.length }} 条</span>
      </div>
      <div v-if="report.findings.length" class="finding-list">
        <article v-for="finding in report.findings" :key="finding.id" class="finding-item" :class="finding.severity">
          <div class="finding-topline">
            <span class="severity-dot"></span>
            <strong>{{ finding.title }}</strong>
            <span>{{ finding.area }}</span>
          </div>
          <p>{{ finding.detail }}</p>
          <footer>{{ finding.action }}</footer>
        </article>
      </div>
      <p v-else class="empty">没有发现明显风险。</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  loadScriptFactoryState,
  loadProductionFactoryState,
  loadRefineryState,
  readSharedFile
} from '@/api/ipc'
import { analyzeProjectHealth, type FactoryHealthInput } from '@/utils/projectHealth'

const router = useRouter()

function jumpToChapter(index: number) {
  // 章节都在出版工厂里；ChapterRenderer 通过 chapters 列表挑选，
  // 目前没有 deep-link，先把用户送到 /publishing，后续可加 query 支持。
  router.push({ path: '/publishing', query: { chapter: String(index) } })
}

interface SourceStatus {
  key: keyof FactoryHealthInput
  label: string
  file: string
  loaded: boolean
  error: string
}

const loading = ref(false)
const healthInput = ref<FactoryHealthInput>({})
const sources = ref<SourceStatus[]>([
  { key: 'scriptState', label: '剧本工厂', file: 'script_factory_state.json', loaded: false, error: '' },
  { key: 'productionState', label: '演绎工厂', file: 'production_factory_state.json', loaded: false, error: '' },
  { key: 'publishingState', label: '出版工厂', file: 'publishing_state.json', loaded: false, error: '' },
  { key: 'refineryState', label: '精修工厂', file: 'refinery_state.json', loaded: false, error: '' }
])

const report = computed(() => analyzeProjectHealth(healthInput.value))
const sourceSummary = computed(() => {
  const loaded = sources.value.filter(source => source.loaded).length
  return `${loaded}/${sources.value.length} 已读取`
})

function parseState(raw: string): unknown {
  if (!raw || raw.trim() === '' || raw.trim() === '{}') return undefined
  return JSON.parse(raw)
}

async function readState(source: SourceStatus): Promise<unknown> {
  if (source.key === 'scriptState') return parseState(await loadScriptFactoryState())
  if (source.key === 'productionState') return parseState(await loadProductionFactoryState())
  if (source.key === 'refineryState') return parseState(await loadRefineryState())
  return parseState(await readSharedFile(source.file))
}

async function refresh() {
  loading.value = true
  const nextInput: FactoryHealthInput = {}

  await Promise.all(sources.value.map(async (source) => {
    source.loaded = false
    source.error = ''
    try {
      const state = await readState(source)
      if (state !== undefined) {
        nextInput[source.key] = state
        source.loaded = true
      }
    } catch (error) {
      source.error = error instanceof Error ? error.message : String(error)
    }
  }))

  healthInput.value = nextInput
  loading.value = false
}

onMounted(refresh)
</script>

<style scoped>
.health-page { height: 100%; overflow-y: auto; padding: 24px; background: var(--bg); }
.health-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.health-header h1 { font-size: 26px; margin-bottom: 4px; }
.health-header p { color: var(--text-secondary); font-size: 14px; }
.icon-button { width: 38px; height: 38px; border-radius: var(--radius); border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); cursor: pointer; font-size: 20px; transition: background 0.15s, border-color 0.15s; }
.icon-button:hover:not(:disabled) { background: var(--accent-subtle); border-color: var(--border-strong); }
.icon-button:disabled { opacity: 0.5; cursor: wait; }
.spinning { display: inline-block; animation: spin 0.8s linear infinite; }

.health-overview { display: grid; grid-template-columns: 180px 1fr; gap: 16px; margin-bottom: 20px; }
.score-block { border: 1px solid var(--border); background: var(--bg-secondary); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 18px; display: flex; flex-direction: column; justify-content: center; min-height: 128px; }
.score-block strong { font-size: 44px; line-height: 1; }
.score-label { color: var(--text-secondary); font-size: 13px; margin-bottom: 10px; }
.score-block.ok strong { color: var(--success); }
.score-block.info strong { color: var(--accent-hover); }
.score-block.warn strong { color: var(--warning); }
.score-block.danger strong { color: var(--danger); }

.metric-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.metric-item { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 14px; min-width: 0; transition: box-shadow 0.15s; }
.metric-item:hover { box-shadow: var(--shadow-md); }
.metric-item strong { display: block; font-size: 24px; margin: 6px 0; }
.metric-label, .metric-hint { display: block; color: var(--text-secondary); font-size: 12px; }
.metric-item.ok { border-color: rgba(34,197,94,0.4); }
.metric-item.info { border-color: rgba(129,140,248,0.4); }
.metric-item.warn { border-color: rgba(245,158,11,0.5); }
.metric-item.danger { border-color: rgba(239,68,68,0.55); }

.health-section { margin-top: 16px; }
.section-title { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
.section-title h2 { font-size: 15px; }
.section-title span { color: var(--text-muted); font-size: 12px; }
.source-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.source-item { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.source-item.loaded { border-color: rgba(34,197,94,0.4); }
.source-item.failed { border-color: rgba(239,68,68,0.55); }
.source-name { font-weight: 600; font-size: 13px; }
.source-file, .source-status { color: var(--text-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.action-list { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 14px 18px 14px 34px; }
.action-list li { margin: 7px 0; color: var(--text); font-size: 13px; }
.finding-list { display: grid; gap: 10px; }
.finding-item { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 14px; }
.finding-item.info { border-left: 3px solid var(--accent-hover); }
.finding-item.warn { border-left: 3px solid var(--warning); }
.finding-item.danger { border-left: 3px solid var(--danger); }
.finding-topline { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.finding-topline strong { font-size: 14px; }
.finding-topline span:last-child { margin-left: auto; color: var(--text-muted); font-size: 12px; }
.severity-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); }
.finding-item.info .severity-dot { background: var(--accent-hover); }
.finding-item.warn .severity-dot { background: var(--warning); }
.finding-item.danger .severity-dot { background: var(--danger); }
.finding-item p { color: var(--text-secondary); font-size: 13px; margin-bottom: 8px; }
.finding-item footer { color: var(--text); font-size: 13px; }
.empty { color: var(--text-secondary); font-size: 13px; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 14px; }

/* 章节审阅队列 */
.review-queue { display: grid; gap: 8px; }
.review-item { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 10px 14px; border-left: 3px solid var(--border); transition: box-shadow 0.15s; }
.review-item:hover { box-shadow: var(--shadow-md); }
.review-item.danger { border-left-color: var(--danger); }
.review-item.warn { border-left-color: var(--warning); }
.review-item.info { border-left-color: var(--accent-hover); }
.review-line { display: flex; align-items: center; gap: 10px; }
.review-index { font-family: var(--font-mono); font-size: 12px; color: var(--text-muted); flex-shrink: 0; }
.review-title { font-family: var(--font-serif); color: var(--text); font-size: 13px; letter-spacing: 0.03em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }
.review-tag { font-family: var(--font-serif); font-size: 11px; padding: 1px 8px; border-radius: var(--radius); border: 1px solid; flex-shrink: 0; }
.review-tag.forced-approval { color: var(--danger); border-color: var(--danger); }
.review-tag.empty-approved { color: var(--danger); border-color: var(--danger); }
.review-tag.error { color: var(--warning); border-color: var(--warning); }
.review-tag.needs_review { color: var(--warning); border-color: var(--warning); }
.review-tag.under_review { color: var(--accent-hover); border-color: var(--accent-hover); }
.review-jump { padding: 3px 10px; border: 1px solid var(--accent); background: transparent; color: var(--accent); border-radius: var(--radius); cursor: pointer; font-family: var(--font-serif); font-size: 11px; letter-spacing: 0.05em; }
.review-jump:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
.review-detail { margin-top: 4px; padding-left: 4px; color: var(--text-muted); font-size: 12px; }

@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 1100px) {
  .health-overview { grid-template-columns: 1fr; }
  .metric-grid, .source-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .metric-grid, .source-grid { grid-template-columns: 1fr; }
}
</style>
