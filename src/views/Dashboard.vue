<template>
  <div class="dashboard">
    <div class="dashboard-header">
      <h1>🏭 Omni-Factory</h1>
      <p class="subtitle">网文自动化编写系统</p>
    </div>

    <div class="dashboard-grid">
      <!-- 开始创作卡片 -->
      <div class="card start-card">
        <h3>🚀 开始创作</h3>
        <p>从一个灵感开始，用直连 LLM 角色流水线推进大纲、演绎、出版和精修</p>
        <button class="btn-primary" @click="$router.push('/script')">📜 进入剧本工厂</button>
      </div>

      <!-- 8个Agent实时状态 -->
      <div class="card agent-card">
        <h3>🤖 角色路由监控 <span class="poll-indicator active"></span></h3>
        <div class="agent-grid">
          <div
            v-for="agent in agentStore.agents"
            :key="agent.id"
            class="agent-chip"
            :style="{ borderColor: agent.online ? agent.color : 'var(--border)', background: agent.online ? agent.color + '18' : 'var(--bg-tertiary)' }"
          >
            <span class="chip-icon">{{ agent.icon }}</span>
            <span class="chip-name">{{ agent.displayName }}</span>
            <span class="chip-status" :style="{ color: agent.online ? 'var(--success)' : 'var(--danger)' }">{{ agent.online ? '在线' : '离线' }}</span>
          </div>
        </div>
      </div>

      <!-- 工作流进度 -->
      <div class="card">
        <h3>📊 当前阶段</h3>
        <div class="phase-display">
          <div class="phase-item" :class="{done: projectStore.workflow.completedPhases.includes('script')}">
            <span class="phase-num">1</span>
            <span class="phase-label">剧本工厂</span>
          </div>
          <div class="phase-arrow">→</div>
          <div class="phase-item" :class="{active: projectStore.workflow.currentPhase === 'production'}">
            <span class="phase-num">2</span>
            <span class="phase-label">演绎工厂</span>
          </div>
          <div class="phase-arrow">→</div>
          <div class="phase-item">
            <span class="phase-num">3</span>
            <span class="phase-label">出版工厂</span>
          </div>
        </div>
        <button v-if="projectStore.workflow.currentPhase !== 'script'" class="btn-secondary" @click="$router.push('/script')">回到剧本工厂</button>
      </div>

      <!-- API 成本统计 -->
      <div class="card">
        <h3>💰 API 成本</h3>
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
        <button class="btn-secondary" @click="$router.push('/settings')">⚙️ 调整预算</button>
      </div>

      <!-- 快捷入口 -->
      <div class="card">
        <h3>🚀 快捷入口</h3>
        <div class="quick-actions">
          <button class="btn-secondary" @click="$router.push('/studio')">🧩 创作中台</button>
          <button class="btn-secondary" @click="$router.push('/script')">📜 剧本工厂</button>
          <button class="btn-secondary" @click="$router.push('/production')">🎬 演绎工厂</button>
          <button class="btn-secondary" @click="$router.push('/publishing')">📖 出版工厂</button>
          <button class="btn-secondary" @click="$router.push('/refinery')">🔧 精修工厂</button>
          <button class="btn-secondary" @click="$router.push('/health')">🧭 项目健康度</button>
          <button class="btn-secondary" @click="$router.push('/reader')">📚 阅读器</button>
        </div>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useAgentStore } from '@/stores/agent'
import { useProjectStore } from '@/stores/project'
const agentStore = useAgentStore()
const projectStore = useProjectStore()

// ★ 直连 LLM API 模式 — 无 Gateway
</script>

<style scoped>
.dashboard { height: 100%; overflow-y: auto; padding: 24px; }
.dashboard-header { margin-bottom: 24px; }
.dashboard-header h1 { font-size: 26px; font-weight: 700; margin-bottom: 4px; }
.dashboard-header .subtitle { color: var(--text-secondary); font-size: 14px; }

.dashboard-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 20px; }
.card { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 20px; }
.card h3 { font-size: 14px; font-weight: 600; margin-bottom: 14px; display: flex; align-items: center; gap: 8px; }

.start-card p { color: var(--text-secondary); font-size: 13px; margin-bottom: 14px; }
.btn-primary { padding: 10px 20px; background: var(--accent); color: white; border: none; border-radius: var(--radius); font-size: 14px; cursor: pointer; }
.btn-primary:hover { background: var(--accent-hover); }
.btn-secondary { padding: 8px 16px; background: var(--bg-tertiary); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius); font-size: 13px; cursor: pointer; margin-top: 12px; }

.poll-indicator { width: 6px; height: 6px; border-radius: 50%; background: var(--text-muted); }
.poll-indicator.active { background: var(--success); animation: pulse 1.5s infinite; }
@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }

.agent-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.agent-chip { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 6px; border-radius: var(--radius); border: 1px solid; }
.chip-icon { font-size: 18px; }
.chip-name { font-size: 12px; font-weight: 500; text-align: center; }
.chip-status { font-size: 10px; }

.phase-display { display: flex; align-items: center; gap: 10px; }
.phase-item { display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: var(--bg-tertiary); border-radius: var(--radius); font-size: 13px; }
.phase-item.active { background: var(--accent); color: white; }
.phase-item.done { background: var(--success); color: white; }
.phase-num { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.2); border-radius: 50%; font-size: 11px; font-weight: 600; }
.phase-arrow { color: var(--text-muted); }

.conn-list { display: flex; flex-direction: column; gap: 8px; }
.conn-row { display: flex; justify-content: space-between; padding: 8px 12px; background: var(--bg-tertiary); border-radius: var(--radius); font-size: 13px; }
.ok { color: var(--success); }
.err { color: var(--danger); }
.warn { color: var(--warning); }

.quick-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.quick-actions .btn-secondary { margin: 0; text-align: center; }

</style>
