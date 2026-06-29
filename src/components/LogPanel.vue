<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { getLogs } from '@/api/llm'

const logs = ref<string[]>([])
const isExpanded = ref(false)
const autoScroll = ref(true)
let interval: number | null = null

async function refreshLogs() {
  const newLogs = await getLogs()
  logs.value = newLogs.slice(-100) // 只显示最近100条
}

function togglePanel() {
  isExpanded.value = !isExpanded.value
  if (isExpanded.value) {
    refreshLogs()
  }
}

function scrollToBottom() {
  if (autoScroll.value) {
    const el = document.querySelector('.log-list')
    if (el) el.scrollTop = el.scrollHeight
  }
}

onMounted(() => {
  refreshLogs()
  interval = window.setInterval(refreshLogs, 2000)
})

onUnmounted(() => {
  if (interval) clearInterval(interval)
})
</script>

<template>
  <div class="log-panel" :class="{ expanded: isExpanded }">
    <div class="log-header" @click="togglePanel">
      <span class="log-icon">📋</span>
      <span class="log-title">应用日志</span>
      <span class="log-count">{{ logs.length }}条</span>
      <span class="log-toggle">{{ isExpanded ? '▼' : '▲' }}</span>
    </div>
    
    <div v-if="isExpanded" class="log-content">
      <div class="log-toolbar">
        <button @click.stop="refreshLogs" class="btn-refresh">刷新</button>
        <label class="auto-scroll">
          <input type="checkbox" v-model="autoScroll" />
          自动滚动
        </label>
      </div>
      <div class="log-list" :ref="() => scrollToBottom()">
        <div v-for="(log, i) in logs" :key="i" class="log-line">
          {{ log }}
        </div>
        <div v-if="logs.length === 0" class="log-empty">暂无日志</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.log-panel {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: #1a1a2e;
  border-top: 2px solid #3b82f6;
  z-index: 2000;
  font-family: 'Consolas', 'Courier New', monospace;
  font-size: 12px;
  min-height: 32px;
  box-shadow: 0 -4px 12px rgba(0,0,0,0.5);
}

.log-panel.expanded {
  height: 220px;
}

.log-header {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  background: linear-gradient(90deg, #16213e, #1a2744);
  cursor: pointer;
  user-select: none;
  border-bottom: 1px solid #3b82f6;
}

.log-header:hover {
  background: #1a2744;
}

.log-icon {
  margin-right: 8px;
}

.log-title {
  font-weight: bold;
  color: #e0e0e0;
}

.log-count {
  margin-left: 12px;
  color: #888;
  font-size: 11px;
}

.log-toggle {
  margin-left: auto;
  color: #3b82f6;
}

.log-content {
  height: calc(100% - 32px);
  display: flex;
  flex-direction: column;
}

.log-toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 4px 16px;
  background: #0f0f23;
  border-bottom: 1px solid #333;
}

.btn-refresh {
  padding: 2px 8px;
  background: #3b82f6;
  color: white;
  border: none;
  border-radius: 3px;
  cursor: pointer;
  font-size: 11px;
}

.btn-refresh:hover {
  background: #2563eb;
}

.auto-scroll {
  color: #888;
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.log-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px 16px;
  background: #0d0d1a;
}

.log-line {
  color: #a0e0a0;
  white-space: pre-wrap;
  word-break: break-all;
  line-height: 1.4;
  padding: 1px 0;
}

.log-line:contains('[ERROR]'),
.log-line:contains('[CALL ERROR]') {
  color: #ff6b6b;
}

.log-line:contains('[WARN]') {
  color: #ffd93d;
}

.log-empty {
  color: #666;
  text-align: center;
  padding: 20px;
}
</style>
