<template>
  <div class="monitor-panel" :class="{ passed: isPassed, failed: isFailed }">
    <div class="monitor-header">
      <h3>🔍 监制实时报告</h3>
      <span class="monitor-status" :class="latestReport?.status || 'idle'">
        {{ statusText }}
      </span>
    </div>

    <div class="monitor-body">
      <div class="check-item" v-for="check in checks" :key="check.label">
        <span class="check-icon">{{ check.icon }}</span>
        <span class="check-label">{{ check.label }}</span>
        <span class="check-value" :class="check.active ? 'danger' : 'safe'">{{ check.text }}</span>
      </div>

      <div class="score-section">
        <span class="score-label">整体评分</span>
        <div class="score-bar">
          <div class="score-fill" :style="{ width: (latestReport?.score || 0) + '%' }" :class="scoreClass"></div>
        </div>
        <span class="score-num">{{ latestReport?.score || 0 }}/100</span>
      </div>

      <div class="info-section">
        <div class="info-row"><span>当前状态</span><span>{{ currentPhaseText }}</span></div>
        <div class="info-row"><span>已迭代</span><span>第 {{ latestReport?.round || 0 }} 轮</span></div>
        <div class="info-row"><span>通过阈值</span><span>≥ 90分</span></div>
      </div>

      <div class="warnings-section" v-if="allWarnings.length > 0">
        <h4>⚠️ 最近警告</h4>
        <div class="warning-item" v-for="(w, i) in allWarnings" :key="i">{{ w }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useProjectStore } from '@/stores/project'
import type { MonitorReport } from '@/stores/project'

const projectStore = useProjectStore()
const latestReport = computed(() => projectStore.latestMonitor)

const checks = computed(() => {
  const r = latestReport.value
  return [
    { label: '互夸检测', icon: r?.mutualPraise ? '❌' : '✅', active: !!r?.mutualPraise, text: r?.mutualPraise ? '已检测到' : '未发现' },
    { label: '逻辑矛盾', icon: r?.logicError ? '❌' : '✅', active: !!r?.logicError, text: r?.logicError ? '发现矛盾' : '0处' },
    { label: '人设崩塌', icon: r?.characterBreak ? '❌' : '✅', active: !!r?.characterBreak, text: r?.characterBreak ? '已崩塌' : '0处' },
    { label: '剧情停滞', icon: r?.plotStall ? '❌' : '✅', active: !!r?.plotStall, text: r?.plotStall ? '已停滞' : '正常推进' }
  ]
})

const isPassed = computed(() => latestReport.value?.status === 'passed')
const isFailed = computed(() => latestReport.value?.status === 'failed')
const scoreClass = computed(() => {
  const s = latestReport.value?.score || 0
  return s >= 90 ? 'good' : s >= 70 ? 'mid' : 'bad'
})

const statusText = computed(() => {
  const s = latestReport.value?.status
  if (s === 'passed') return '已通过'
  if (s === 'failed') return '未通过'
  if (s === 'monitoring') return '监控中'
  return '待启动'
})

const currentPhaseText = computed(() => {
  const p = projectStore.workflow.currentPhase
  return { script: '剧本工厂对抗中', production: '演绎工厂演绎中', publishing: '出版工厂审阅中' }[p] || '待启动'
})

const allWarnings = computed(() => {
  const r = latestReport.value
  return r?.warnings?.slice(-5) || []
})
</script>

<style scoped>
.monitor-panel {
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary);
  border-left: 1px solid var(--border);
  min-width: 0;
  overflow: hidden;
}
.monitor-panel.passed { border-left-color: var(--success); }
.monitor-panel.failed { border-left-color: var(--danger); }

.monitor-header {
  padding: 12px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
}
.monitor-header h3 { margin: 0; font-size: 13px; }
.monitor-status {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: var(--radius);
  background: var(--bg-tertiary);
  color: var(--text-muted);
}
.monitor-status.passed { background: var(--success); color: white; }
.monitor-status.failed { background: var(--danger); color: white; }
.monitor-status.monitoring { background: var(--warning); color: white; }

.monitor-body { flex: 1; overflow-y: auto; padding: 10px; }

.check-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: 12px;
}
.check-icon { font-size: 14px; flex-shrink: 0; }
.check-label { flex: 1; color: var(--text-secondary); }
.check-value.safe { color: var(--success); }
.check-value.danger { color: var(--danger); }

.score-section {
  margin: 10px 0;
  padding: 10px;
  background: var(--bg-tertiary);
  border-radius: var(--radius);
}
.score-label { display: block; font-size: 11px; color: var(--text-muted); margin-bottom: 6px; }
.score-bar { height: 6px; background: var(--border); border-radius: 3px; overflow: hidden; margin-bottom: 4px; }
.score-fill { height: 100%; border-radius: 3px; transition: width 0.3s; }
.score-fill.good { background: var(--success); }
.score-fill.mid { background: var(--warning); }
.score-fill.bad { background: var(--danger); }
.score-num { font-size: 18px; font-weight: 700; color: var(--text); }

.info-section { margin-top: 10px; }
.info-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 11px; color: var(--text-secondary); }

.warnings-section { margin-top: 12px; }
.warnings-section h4 { font-size: 12px; margin-bottom: 6px; color: var(--warning); }
.warning-item {
  font-size: 11px;
  color: var(--text-muted);
  padding: 4px 8px;
  background: rgba(245, 158, 11, 0.1);
  border-radius: 4px;
  margin-bottom: 4px;
  border-left: 2px solid var(--warning);
}
</style>