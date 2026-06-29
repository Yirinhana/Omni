<template>
  <div class="app-root">
    <header class="app-header">
      <div class="header-left">
        <div class="logo">
          <span class="logo-icon">🏭</span>
          <span class="logo-text">Omni-Factory</span>
        </div>
        <nav class="main-nav">
          <router-link v-for="route in mainRoutes" :key="route.path" :to="route.path" class="nav-link" :class="{ active: $route.path === route.path, locked: route.locked }">
            <span class="nav-icon">{{ route.meta?.icon }}</span>
            <span class="nav-text">{{ route.meta?.title }}</span>
            <span v-if="route.locked" class="lock-icon">🔒</span>
          </router-link>
        </nav>
      </div>
      <div class="header-right">
        <div class="status-indicator connected">
          <span class="status-dot"></span>
          <span class="status-text">直连 LLM</span>
        </div>
        <router-link to="/settings" class="settings-btn">⚙️</router-link>
      </div>
    </header>

    <!-- ★ 全局 API 成本统计条 -->
    <div class="cost-bar" :class="{ alert: projectStore.budgetUsageRatio >= 1, warn: projectStore.budgetUsageRatio >= projectStore.budgetAlertRatio && projectStore.budgetUsageRatio < 1 }">
      <div class="cost-info">
        <span class="cost-item">💰 累计成本 <strong>¥{{ projectStore.apiUsage.estimatedCost.toFixed(4) }}</strong></span>
        <span class="cost-item">🪙 Token {{ projectStore.apiUsage.totalTokens.toLocaleString() }} / {{ projectStore.apiUsage.budget.toLocaleString() }}</span>
        <span class="cost-item">📊 已用 {{ (projectStore.budgetUsageRatio * 100).toFixed(1) }}%</span>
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

let pollInterval: ReturnType<typeof setInterval> | null = null

const mainRoutes = computed(() => {
  const routes = [
    { path: '/', meta: { title: '仪表盘', icon: '🏠' }, locked: false },
    { path: '/studio', meta: { title: '创作中台', icon: '🧩' }, locked: false },
    { path: '/script', meta: { title: '剧本工厂', icon: '📜' }, locked: !projectStore.phaseUnlocked.script },
    { path: '/production', meta: { title: '演绎工厂', icon: '🎬' }, locked: !projectStore.phaseUnlocked.production },
    { path: '/publishing', meta: { title: '出版工厂', icon: '📖' }, locked: !projectStore.phaseUnlocked.publishing },
    { path: '/refinery', meta: { title: '精修工厂', icon: '🔧' }, locked: false },
    { path: '/reader', meta: { title: '阅读器', icon: '📚' }, locked: false },
    { path: '/health', meta: { title: '健康度', icon: '🧭' }, locked: false },
    { path: '/config', meta: { title: '工厂配置', icon: '🎛️' }, locked: false }
  ]
  return routes
})

// 判断当前页面是否使用水平布局（三栏/两栏）
const isHorizontalLayout = computed(() => {
  return ['/script', '/production', '/publishing', '/refinery'].includes(route.path)
})

const workflowSteps = computed(() => [
  { phase: 'script', name: '剧本工厂', locked: !projectStore.phaseUnlocked.script },
  { phase: 'production', name: '演绎工厂(可选)', locked: false },
  { phase: 'publishing', name: '出版工厂', locked: !projectStore.phaseUnlocked.publishing },
  { phase: 'refinery', name: '精修工厂', locked: false }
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
:root {
  --bg: #0a0a0f;
  --bg-secondary: #12121a;
  --bg-tertiary: #1a1a25;
  --surface: #252535;
  --border: #2d2d3d;
  --border-strong: #3d3d55;
  --text: #e0e0e8;
  --text-secondary: #9090a0;
  --text-muted: #606070;
  --accent: #6366f1;
  --accent-hover: #818cf8;
  --success: #22c55e;
  --warning: #f59e0b;
  --danger: #ef4444;
  --radius: 8px;
  --radius-lg: 12px;
}
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
.app-root { height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
.app-header { height: 56px; background: var(--bg-secondary); border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; padding: 0 24px; flex-shrink: 0; z-index: 100; }
.header-left { display: flex; align-items: center; gap: 28px; }
.logo { display: flex; align-items: center; gap: 10px; }
.logo-icon { font-size: 22px; }
.logo-text { font-size: 17px; font-weight: 700; background: linear-gradient(135deg, var(--accent), var(--accent-hover)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
.main-nav { display: flex; gap: 6px; }
.nav-link { display: flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: var(--radius); color: var(--text-secondary); text-decoration: none; font-size: 13px; transition: all 0.15s; position: relative; }
.nav-link:hover { background: var(--bg-tertiary); color: var(--text); }
.nav-link.active { background: var(--surface); color: var(--text); }
.nav-link.locked { opacity: 0.4; pointer-events: none; }
.lock-icon { font-size: 10px; }
.header-right { display: flex; align-items: center; gap: 16px; }
.status-indicator { display: flex; align-items: center; gap: 8px; padding: 5px 12px; background: var(--bg-tertiary); border-radius: 20px; font-size: 12px; color: var(--text-muted); }
.status-indicator.connected { color: var(--success); }
.status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--danger); }
.status-indicator.connected .status-dot { background: var(--success); box-shadow: 0 0 8px var(--success); }
.settings-btn { width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; background: var(--bg-tertiary); border-radius: var(--radius); color: var(--text-secondary); text-decoration: none; font-size: 16px; }

.cost-bar { background: var(--bg-secondary); border-bottom: 1px solid var(--border); padding: 6px 24px; flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.cost-bar.warn { background: rgba(245, 158, 11, 0.12); }
.cost-bar.alert { background: rgba(239, 68, 68, 0.15); }
.cost-info { display: flex; align-items: center; gap: 16px; font-size: 12px; color: var(--text-secondary); white-space: nowrap; }
.cost-info strong { color: var(--text); font-weight: 600; }
.cost-track { flex: 1; height: 4px; background: var(--bg-tertiary); border-radius: 2px; overflow: hidden; max-width: 240px; }
.cost-fill { height: 100%; background: linear-gradient(90deg, var(--success), var(--warning)); border-radius: 2px; transition: width 0.3s; }
.cost-bar.warn .cost-fill { background: var(--warning); }
.cost-bar.alert .cost-fill { background: var(--danger); }

.workflow-bar { background: var(--bg-secondary); border-bottom: 1px solid var(--border); padding: 10px 24px; flex-shrink: 0; }
.workflow-steps { display: flex; align-items: center; justify-content: center; gap: 8px; }
.workflow-step { display: flex; align-items: center; gap: 8px; padding: 7px 16px; background: var(--bg-tertiary); border-radius: 20px; cursor: pointer; transition: all 0.15s; font-size: 12px; }
.workflow-step:hover:not(.locked) { background: var(--surface); }
.workflow-step.active { background: var(--accent); color: white; }
.workflow-step.completed { background: var(--success); color: white; }
.workflow-step.locked { opacity: 0.35; cursor: not-allowed; }
.workflow-step .step-number { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.15); border-radius: 50%; font-size: 11px; font-weight: 600; }

.app-main { flex: 1; display: flex; overflow: hidden; }
.app-main.layout-column { flex-direction: column; }
.app-main.layout-row { flex-direction: row; }

.processing-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.processing-content { text-align: center; padding: 40px; }
.spinner { width: 48px; height: 48px; border: 3px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 20px; }
@keyframes spin { to { transform: rotate(360deg); } }
.processing-message { color: var(--text); font-size: 14px; margin-bottom: 20px; }
.progress-bar { width: 200px; height: 4px; background: var(--border); border-radius: 2px; overflow: hidden; margin: 0 auto; }
.progress-fill { height: 100%; background: var(--accent); transition: width 0.3s; }
</style>
