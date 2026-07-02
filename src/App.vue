<template>
  <div class="app-root">
    <header class="app-header">
      <div class="header-left">
        <router-link to="/" class="logo">
          <span class="logo-seal" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="24" height="24">
              <rect x="1.5" y="1.5" width="29" height="29" fill="none" stroke="currentColor" stroke-width="2.5" />
              <text x="16" y="22" text-anchor="middle" font-family="'Noto Serif SC', serif" font-size="18" font-weight="700" fill="currentColor">演</text>
            </svg>
          </span>
          <span class="logo-text">演绎工厂 · 创作台</span>
        </router-link>
        <nav class="main-nav">
          <router-link v-for="route in mainRoutes" :key="route.path" :to="route.path" class="nav-link" :class="{ active: $route.path === route.path, locked: route.locked }">
            <span class="nav-text">{{ route.meta?.title }}</span>
            <span v-if="route.locked" class="lock-icon">封</span>
          </router-link>
        </nav>
      </div>
      <div class="header-right">
        <div class="status-indicator connected">
          <span class="status-dot"></span>
          <span class="status-text">直连 LLM</span>
        </div>
        <button class="theme-toggle" @click="toggleTheme" :title="theme === 'dark' ? '切换日间' : '切换夜读'">
          <span class="theme-glyph">{{ theme === 'dark' ? '日' : '月' }}</span>
        </button>
        <router-link to="/settings" class="settings-btn" title="设置">※</router-link>
      </div>
    </header>

    <!-- 全局 API 成本统计条 -->
    <div class="cost-bar" :class="{ alert: projectStore.budgetUsageRatio >= 1, warn: projectStore.budgetUsageRatio >= projectStore.budgetAlertRatio && projectStore.budgetUsageRatio < 1 }">
      <div class="cost-info">
        <span class="cost-item"><span class="cost-label">银</span> <strong>¥{{ projectStore.apiUsage.estimatedCost.toFixed(4) }}</strong></span>
        <span class="cost-item"><span class="cost-label">字</span> {{ projectStore.apiUsage.totalTokens.toLocaleString() }} / {{ projectStore.apiUsage.budget.toLocaleString() }}</span>
        <span class="cost-item"><span class="cost-label">用</span> {{ (projectStore.budgetUsageRatio * 100).toFixed(1) }}%</span>
      </div>
      <div class="cost-track">
        <div class="cost-fill" :style="{ width: Math.min(100, projectStore.budgetUsageRatio * 100) + '%' }"></div>
      </div>
    </div>

    <div class="workflow-bar">
      <div class="workflow-steps">
        <div v-for="(step, idx) in workflowSteps" :key="step.phase" class="workflow-step" :class="{ active: projectStore.workflow.currentPhase === step.phase, completed: projectStore.workflow.completedPhases.includes(step.phase), locked: step.locked }" @click="step.locked ? null : navigateToPhase(step.phase)">
          <span class="step-number">{{ idx + 1 }}</span>
          <span class="step-name">{{ step.name }}</span>
        </div>
      </div>
    </div>

    <main class="app-main" :class="{ 'layout-row': isHorizontalLayout, 'layout-column': !isHorizontalLayout }">
      <!-- ★ keep-alive 保持组件状态，切换路由时不卸载，流式输出不会被中断 -->
      <router-view v-slot="{ Component }">
        <keep-alive :include="['AdversarialReview', 'DirectorControl', 'ChapterRenderer', 'RefineryControl']">
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </main>
    
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useProjectStore } from '@/stores/project'
import { useAgentStore } from '@/stores/agent'
// ★ 直连 MiniMax API 后不再需要 Gateway/Agent 管理

const router = useRouter()
const route = useRoute()
const projectStore = useProjectStore()
const agentStore = useAgentStore()

const theme = ref<'light' | 'dark'>(
  (document.documentElement.getAttribute('data-theme') as 'light' | 'dark') || 'light'
)

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', theme.value)
  try { localStorage.setItem('omni-theme', theme.value) } catch (e) { /* ignore */ }
}

let pollInterval: ReturnType<typeof setInterval> | null = null

const mainRoutes = computed(() => {
  const routes = [
    { path: '/', meta: { title: '案头' }, locked: false },
    { path: '/auto', meta: { title: '一键' }, locked: false },
    { path: '/studio', meta: { title: '一 · 立意' }, locked: false },
    { path: '/script', meta: { title: '二 · 剧本' }, locked: !projectStore.phaseUnlocked.script },
    { path: '/production', meta: { title: '三 · 演绎' }, locked: !projectStore.phaseUnlocked.production },
    { path: '/publishing', meta: { title: '四 · 成书' }, locked: !projectStore.phaseUnlocked.publishing },
    { path: '/refinery', meta: { title: '五 · 精修' }, locked: false },
    { path: '/reader', meta: { title: '藏本' }, locked: false },
    { path: '/health', meta: { title: '校勘' }, locked: false },
    { path: '/config', meta: { title: '设色' }, locked: false }
  ]
  return routes
})

// 判断当前页面是否使用水平布局（三栏/两栏）
const isHorizontalLayout = computed(() => {
  return ['/script', '/production', '/publishing', '/refinery'].includes(route.path)
})

const workflowSteps = computed(() => [
  { phase: 'script', name: '剧本', locked: !projectStore.phaseUnlocked.script },
  { phase: 'production', name: '演绎', locked: false },
  { phase: 'publishing', name: '成书', locked: !projectStore.phaseUnlocked.publishing },
  { phase: 'refinery', name: '精修', locked: false }
])

function navigateToPhase(phase: string) {
  // 剧本工厂正在生成时，禁止切换路由
  if (projectStore.workflow.currentPhase === 'script' && projectStore.workflow.isProcessing) {
    return
  }
  router.push('/' + phase)
}

// 路由切换时同步 workflow phase，让顶部 workflow-bar 同步高亮
watch(() => route.path, (path) => {
  const map: Record<string, string> = { '/': 'script', '/script': 'script', '/production': 'production', '/publishing': 'publishing', '/refinery': 'refinery' }
  if (map[path]) projectStore.workflow.currentPhase = map[path]
}, { immediate: true })

function phaseLabel(phase: string) {
  return ({ script: '剧本工厂', production: '演绎工厂', publishing: '出版工厂' })[phase] || phase
}

// ★ 直连 MiniMax API 后不再需要 Gateway 轮询、Agent 启停
onMounted(() => {
  // 直连 LLM API 模式 — 无需初始化 Gateway 连接
})
</script>

<style>
/* 文人书斋 · 日间 —— 宣纸 + 松烟墨 + 朱砂 */
:root,
:root[data-theme='light'] {
  --bg:            #f6f1e6;   /* 宣纸底 */
  --bg-secondary:  #efe8d8;   /* 次级面 */
  --bg-tertiary:   #e6dcc4;   /* 卡片凹陷 */
  --surface:       #ede4cd;
  --border:        #cbbf9f;   /* 界格线 */
  --border-strong: #a8996f;
  --text:          #1a1613;   /* 松烟墨 */
  --text-secondary:#453b30;
  --text-muted:    #8a7d68;
  --accent:        #8c2a1a;   /* 朱砂 */
  --accent-hover:  #a83c2a;   /* 印章红 */
  --success:       #4a6b5c;   /* 青瓷 */
  --warning:       #a86a20;   /* 赭黄 */
  --danger:        #7a2118;   /* 深绛 */
  --radius:        2px;
  --radius-lg:     4px;

  --font-serif:    'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'SimSun', serif;
  --font-sans:     'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --font-mono:     'JetBrains Mono', 'SF Mono', Consolas, monospace;
}

/* 夜读 · 烛下抄书 —— 深墨 + 暖米 + 提亮朱砂 */
:root[data-theme='dark'] {
  --bg:            #1a1712;   /* 松烟墨底 */
  --bg-secondary:  #221d17;   /* 稍抬起 */
  --bg-tertiary:   #12100c;   /* 凹入（如砚池）*/
  --surface:       #2a241c;
  --border:        #3d3529;   /* 暗界格 */
  --border-strong: #5b4f3d;
  --text:          #ede4d0;   /* 烛下暖白 */
  --text-secondary:#b8a884;   /* 陈竹色 */
  --text-muted:    #6e6250;
  --accent:        #c14028;   /* 提亮朱砂 */
  --accent-hover:  #d55238;
  --success:       #7a9b8a;
  --warning:       #d19244;
  --danger:        #b8402f;
}

* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: var(--font-sans);
  background: var(--bg);
  color: var(--text);
  line-height: 1.55;
  font-feature-settings: 'palt' 1;
  -webkit-font-smoothing: antialiased;
  transition: background 0.2s, color 0.2s;
}
h1, h2, h3, h4, h5, h6 { font-family: var(--font-serif); font-weight: 500; letter-spacing: 0.02em; }
code, pre, .mono { font-family: var(--font-mono); }

.app-root { height: 100vh; display: flex; flex-direction: column; overflow: hidden; }

.app-header {
  height: 56px;
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  flex-shrink: 0;
  z-index: 100;
}
.header-left { display: flex; align-items: center; gap: 28px; }
.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: inherit;
}
.logo-seal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  transition: transform 0.2s;
}
.logo:hover .logo-seal { transform: translateY(-1px); }
.logo-text {
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: 0.12em;
}
.main-nav { display: flex; gap: 2px; }
.nav-link {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: var(--radius);
  color: var(--text-secondary);
  text-decoration: none;
  font-size: 13px;
  font-family: var(--font-serif);
  letter-spacing: 0.05em;
  transition: color 0.15s, background 0.15s;
  position: relative;
}
.nav-link:hover { color: var(--text); background: var(--bg-tertiary); }
.nav-link.active { color: var(--accent); background: transparent; border-bottom: 2px solid var(--accent); border-radius: 0; }
.nav-link.locked { opacity: 0.4; pointer-events: none; }
.lock-icon { font-size: 10px; }

.header-right { display: flex; align-items: center; gap: 12px; }
.status-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 12px;
  color: var(--text-muted);
}
.status-indicator.connected { color: var(--success); border-color: var(--success); }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--danger); }
.status-indicator.connected .status-dot { background: var(--success); }

.theme-toggle {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-secondary);
  font-family: var(--font-serif);
  font-size: 14px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}
.theme-toggle:hover { color: var(--accent); border-color: var(--accent); }
.theme-glyph { line-height: 1; }

.settings-btn {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-secondary);
  text-decoration: none;
  font-size: 15px;
  transition: color 0.15s, border-color 0.15s;
}
.settings-btn:hover { color: var(--accent); border-color: var(--accent); }

.cost-bar {
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  padding: 6px 24px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.cost-bar.warn { background: color-mix(in srgb, var(--warning) 12%, var(--bg-secondary)); }
.cost-bar.alert { background: color-mix(in srgb, var(--danger) 15%, var(--bg-secondary)); }
.cost-info { display: flex; align-items: center; gap: 18px; font-size: 12px; color: var(--text-secondary); white-space: nowrap; font-family: var(--font-mono); }
.cost-info strong { color: var(--text); font-weight: 500; }
.cost-label {
  display: inline-block;
  width: 16px;
  height: 16px;
  line-height: 16px;
  text-align: center;
  font-family: var(--font-serif);
  font-size: 11px;
  color: var(--paper, #f6f1e6);
  background: var(--accent);
  margin-right: 4px;
  vertical-align: -2px;
}
.cost-track { flex: 1; height: 2px; background: var(--bg-tertiary); overflow: hidden; max-width: 240px; }
.cost-fill { height: 100%; background: var(--success); transition: width 0.3s; }
.cost-bar.warn .cost-fill { background: var(--warning); }
.cost-bar.alert .cost-fill { background: var(--danger); }

.workflow-bar {
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  padding: 10px 24px;
  flex-shrink: 0;
}
.workflow-steps { display: flex; align-items: center; justify-content: center; gap: 24px; }
.workflow-step {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  background: transparent;
  border-radius: 0;
  border-bottom: 1px solid transparent;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
  font-size: 13px;
  font-family: var(--font-serif);
  color: var(--text-muted);
  letter-spacing: 0.05em;
}
.workflow-step:hover:not(.locked) { color: var(--text); }
.workflow-step.active { color: var(--accent); border-bottom-color: var(--accent); }
.workflow-step.completed { color: var(--success); }
.workflow-step.locked { opacity: 0.35; cursor: not-allowed; }
.workflow-step .step-number {
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: 11px;
  font-weight: 500;
  font-family: var(--font-serif);
}

.app-main { flex: 1; display: flex; overflow: hidden; }
.app-main.layout-column { flex-direction: column; }
.app-main.layout-row { flex-direction: row; }

.processing-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--bg) 80%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
.processing-content { text-align: center; padding: 40px; }
.spinner {
  width: 40px;
  height: 40px;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto 20px;
}
@keyframes spin { to { transform: rotate(360deg); } }
.processing-message { color: var(--text); font-size: 14px; margin-bottom: 20px; font-family: var(--font-serif); }
.progress-bar { width: 200px; height: 2px; background: var(--border); overflow: hidden; margin: 0 auto; }
.progress-fill { height: 100%; background: var(--accent); transition: width 0.3s; }
</style>
