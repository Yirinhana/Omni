<template>
  <div class="dashboard">
    <div class="dashboard-header">
      <h1>案头</h1>
      <p class="subtitle">从灵感、设定、长纲、章节正文到漫剧提示词的桌面生产台</p>
    </div>

    <!-- ★ 主入口：跳到 /agent，让新用户扔一句话给主理人开书 -->
    <div class="quick-start-card" @click="$router.push('/agent')">
      <div class="quick-left">
        <div class="quick-eyebrow">最快的开始方式</div>
        <h2>写一句话 · 让它自己长成小说</h2>
        <p>后台自动跑 编剧 → 大纲 → 逐章撰写，回来看结果。不需要理解各个工厂。</p>
      </div>
      <button class="quick-cta">开始 →</button>
    </div>

    <p class="mode-switch-hint">
      需要每一章都亲自控制？走
      <a @click.prevent="$router.push('/studio')">高级模式</a>
      从创作中台走完 6 个工厂。
    </p>

    <div class="dashboard-grid">
      <!-- 开始创作卡片 -->
      <div class="card start-card">
        <h3>当前工作台</h3>
        <p>先定作品画像，再进入灵感、大纲、试写批次、精修和漫剧提示词。</p>
        <div class="primary-actions">
          <button class="btn-primary" @click="$router.push('/studio')">进入创作中台</button>
          <button class="btn-secondary" @click="$router.push('/config')">模型配置</button>
        </div>
      </div>

      <!-- 8个Agent实时状态 -->
      <div class="card agent-card">
        <h3>角色路由监控 <span class="poll-indicator active"></span></h3>
        <div class="agent-grid">
          <div
            v-for="agent in agentStore.agents"
            :key="agent.id"
            class="agent-chip"
            :class="{ 'is-online': agent.online, 'is-offline': !agent.online }"
          >
            <span class="chip-name">{{ agent.displayName }}</span>
            <span class="chip-status">{{ agent.online ? '在线' : '离线' }}</span>
          </div>
        </div>
      </div>

      <!-- 工作流进度 -->
      <div class="card workflow-card">
        <h3>网文生产路径</h3>
        <div class="workflow-steps">
          <button
            v-for="step in productionSteps"
            :key="step.route"
            class="workflow-step"
            :class="{ active: step.phase === projectStore.workflow.currentPhase, done: step.phase && projectStore.workflow.completedPhases.includes(step.phase) }"
            @click="$router.push(step.route)"
          >
            <span class="step-num">{{ step.num }}</span>
            <span class="step-main">
              <strong>{{ step.title }}</strong>
              <small>{{ step.output }}</small>
            </span>
          </button>
        </div>
      </div>

      <!-- API 成本统计 -->
      <div class="card">
        <h3>API 成本</h3>
        <div class="conn-list">
          <div class="conn-row">
            <span>累计成本</span>
            <span>¥{{ projectStore.apiUsage.estimatedCost.toFixed(4) }}</span>
          </div>
          <div class="conn-row">
            <span>Token 消耗</span>
            <span>{{ projectStore.apiUsage.totalTokens.toLocaleString() }} / {{ projectStore.apiUsage.budget.toLocaleString() }}</span>
          </div>
          <div class="conn-row">
            <span>已用预算</span>
            <span :class="projectStore.budgetUsageRatio >= 1 ? 'err' : projectStore.budgetUsageRatio >= projectStore.budgetAlertRatio ? 'warn' : 'ok'">{{ (projectStore.budgetUsageRatio * 100).toFixed(1) }}%</span>
          </div>
        </div>
        <button class="btn-secondary" @click="$router.push('/settings')">调整预算</button>
      </div>

      <!-- 按章成本 Top 5：帮长篇作者一眼看到最贵的几章 -->
      <div v-if="topChapterCosts.length > 0" class="card">
        <h3>成本 Top 章节</h3>
        <div class="cost-top-list">
          <div v-for="entry in topChapterCosts" :key="entry.index" class="cost-top-row">
            <span class="cost-top-title">第{{ entry.index + 1 }}章 {{ entry.lastTitle || '未命名' }}</span>
            <span class="cost-top-meta">{{ entry.tokens.toLocaleString() }} tok · {{ entry.calls }}次</span>
            <span class="cost-top-value">¥{{ entry.cost.toFixed(4) }}</span>
          </div>
        </div>
        <div class="cost-top-hint">共 {{ projectStore.chapterCostMap.size }} 章有成本记录，累计 ¥{{ chapterCostSum.toFixed(4) }}</div>
      </div>

      <!-- 产物入口 -->
      <div class="card artifact-card">
        <h3>产物与阅读</h3>
        <div class="artifact-actions">
          <button class="btn-secondary" @click="$router.push('/studio')">查看生成文件</button>
          <button class="btn-secondary" @click="openWorkspace">打开工作区</button>
          <button class="btn-secondary" @click="$router.push('/reader')">阅读正文</button>
          <button class="btn-secondary review-btn" @click="$router.push('/health')">
            校勘
            <span v-if="reviewCount > 0" class="review-badge" :class="reviewCountClass">{{ reviewCount }} 待复核</span>
          </button>
        </div>
        <p v-if="workspaceStatus" class="workspace-status">{{ workspaceStatus }}</p>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onActivated, onMounted } from 'vue'
import { useAgentStore } from '@/stores/agent'
import { useProjectStore } from '@/stores/project'
import { openSharedWorkspace, readSharedFile } from '@/api/ipc'
import { buildReviewQueue, type ReviewQueueItem } from '@/utils/projectHealth'
const agentStore = useAgentStore()
const projectStore = useProjectStore()

const workspaceStatus = ref('')

// ★ 读一次 publishing_state.json，在 Dashboard 上显示待复核章节数
//   不做完整健康度分析——只关心章节队列，避免多加载其它 state 文件
const reviewQueue = ref<ReviewQueueItem[]>([])
const reviewCount = computed(() => reviewQueue.value.length)
const reviewCountClass = computed(() => {
  const hasDanger = reviewQueue.value.some(item => item.severity === 'danger')
  return hasDanger ? 'danger' : 'warn'
})

async function refreshReviewQueue() {
  try {
    const raw = await readSharedFile('publishing_state.json')
    if (!raw || !raw.trim() || raw.trim() === '{}') {
      reviewQueue.value = []
      return
    }
    const state = JSON.parse(raw)
    reviewQueue.value = buildReviewQueue(Array.isArray(state.chapters) ? state.chapters : [])
  } catch {
    reviewQueue.value = []
  }
}

onMounted(refreshReviewQueue)
onActivated(refreshReviewQueue)

// 成本最高的前 5 章 —— 帮用户识别需要精简/重写的花销大头
const topChapterCosts = computed(() =>
  Array.from(projectStore.chapterCostMap.entries())
    .map(([index, v]) => ({ index, ...v }))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 5)
)
const chapterCostSum = computed(() =>
  Array.from(projectStore.chapterCostMap.values()).reduce((sum, v) => sum + v.cost, 0)
)

const productionSteps = [
  { num: '01', title: '创作中台', output: '画像 / 文件 / 漫剧', route: '/studio', phase: '' },
  { num: '02', title: '灵感大纲', output: '题材 / 长纲 / 设定', route: '/script', phase: 'script' },
  { num: '03', title: '章节批次', output: '正文 / 审核 / 状态', route: '/publishing', phase: 'publishing' },
  { num: '04', title: '精修导出', output: '投稿稿 / TXT / DOCX', route: '/refinery', phase: 'refinery' },
  { num: '05', title: '阅读检查', output: '连读体验', route: '/reader', phase: '' },
  { num: '06', title: '模型配置', output: '角色路由', route: '/config', phase: '' },
]

async function openWorkspace() {
  workspaceStatus.value = ''
  try {
    await openSharedWorkspace()
  } catch (error) {
    workspaceStatus.value = error instanceof Error ? error.message : String(error)
  }
}

// ★ 直连 LLM API 模式 — 无 Gateway
</script>

<style scoped>
.dashboard { height: 100%; overflow-y: auto; padding: 24px; }
.dashboard-header { margin-bottom: 20px; }

/* 一键入口卡 —— 亮眼但克制，符合书斋气质 */
.quick-start-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  background: color-mix(in srgb, var(--accent) 8%, var(--bg-secondary));
  border: 1px solid var(--accent);
  border-radius: var(--radius-lg);
  padding: 22px 26px;
  margin-bottom: 12px;
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}
.quick-start-card:hover {
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-secondary));
  transform: translateY(-1px);
}
.quick-eyebrow {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--accent);
  letter-spacing: 0.15em;
  text-transform: uppercase;
  margin-bottom: 6px;
}
.quick-start-card h2 {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-size: 20px;
  letter-spacing: 0.06em;
  color: var(--text);
}
.quick-start-card p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.quick-cta {
  flex-shrink: 0;
  padding: 10px 24px;
  background: var(--accent);
  color: var(--paper, #f6f1e6);
  border: none;
  border-radius: var(--radius);
  font-family: var(--font-serif);
  font-size: 14px;
  letter-spacing: 0.1em;
  cursor: pointer;
}
.quick-cta:hover { background: var(--accent-hover); }

.mode-switch-hint {
  margin: 0 0 24px;
  color: var(--text-muted);
  font-size: 12px;
}
.mode-switch-hint a {
  color: var(--accent);
  cursor: pointer;
  text-decoration: underline;
}
.mode-switch-hint a:hover { color: var(--accent-hover); }
.dashboard-header h1 { font-size: 26px; font-weight: 700; margin-bottom: 4px; }
.dashboard-header .subtitle { color: var(--text-secondary); font-size: 14px; }

.dashboard-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 20px; }
.card { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 20px; transition: box-shadow 0.15s; }
.card:hover { box-shadow: var(--shadow-md); }
.card h3 { font-size: 14px; font-weight: 600; margin-bottom: 14px; display: flex; align-items: center; gap: 8px; }

.start-card p { color: var(--text-secondary); font-size: 13px; margin-bottom: 14px; }
.btn-primary { padding: 10px 20px; background: var(--accent); color: var(--paper, #f6f1e6); border: none; border-radius: var(--radius); font-size: 14px; cursor: pointer; transition: background 0.15s; }
.btn-primary:hover { background: var(--accent-hover); }
.btn-secondary { padding: 8px 16px; background: var(--bg-tertiary); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius); font-size: 13px; cursor: pointer; margin-top: 12px; transition: border-color 0.15s, background 0.15s; }
.btn-secondary:hover { border-color: var(--accent); background: var(--accent-subtle); }
.primary-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.primary-actions .btn-secondary { margin-top: 0; }

.poll-indicator { width: 6px; height: 6px; border-radius: 50%; background: var(--text-muted); }
.poll-indicator.active { background: var(--success); animation: pulse 1.5s infinite; }
@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }

.agent-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.agent-chip { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 6px; border-radius: var(--radius); border: 1px solid var(--border); background: var(--bg-tertiary); }
.agent-chip.is-online { border-color: var(--accent); color: var(--text); }
.agent-chip.is-offline { opacity: 0.55; }
.chip-name { font-size: 12px; font-weight: 500; text-align: center; font-family: var(--font-serif); letter-spacing: 0.05em; }
.chip-status { font-size: 10px; color: var(--text-muted); }
.agent-chip.is-online .chip-status { color: var(--accent); }

.workflow-card { grid-column: span 2; }
.workflow-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.workflow-step {
  display: flex;
  gap: 10px;
  align-items: center;
  min-height: 72px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-tertiary);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.workflow-step:hover { border-color: var(--accent); background: var(--accent-subtle); }
.workflow-step.active { border-color: var(--accent); background: var(--accent-subtle); }
.workflow-step.done { border-color: var(--success); background: color-mix(in srgb, var(--success) 12%, transparent); }
.step-num {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-secondary);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent);
  flex: 0 0 auto;
}
.step-main { display: grid; gap: 4px; min-width: 0; }
.step-main strong { font-size: 13px; }
.step-main small { color: var(--text-secondary); font-size: 11px; }

.conn-list { display: flex; flex-direction: column; gap: 8px; }
.conn-row { display: flex; justify-content: space-between; padding: 8px 12px; background: var(--bg-tertiary); border-radius: var(--radius); font-size: 13px; }
.ok { color: var(--success); }
.err { color: var(--danger); }
.warn { color: var(--warning); }

.artifact-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.artifact-actions .btn-secondary { margin: 0; text-align: center; }
.workspace-status { margin-top: 12px; color: var(--warning); font-size: 12px; }

.cost-top-list { display: flex; flex-direction: column; gap: 4px; }
.cost-top-row { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; padding: 6px 10px; background: var(--bg-tertiary); border-radius: var(--radius); font-size: 12px; }
.cost-top-title { font-family: var(--font-serif); color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cost-top-meta { font-family: var(--font-mono); font-size: 10px; color: var(--text-muted); }
.cost-top-value { font-family: var(--font-mono); color: var(--accent); font-weight: 500; }
.cost-top-hint { margin-top: 8px; font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }

.review-btn { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.review-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.4;
  border: 1px solid;
  background: transparent;
}
.review-badge.warn { color: var(--warning); border-color: var(--warning); }
.review-badge.danger { color: var(--danger); border-color: var(--danger); }

@media (max-width: 960px) {
  .workflow-card { grid-column: span 1; }
  .workflow-steps { grid-template-columns: 1fr; }
}

</style>
