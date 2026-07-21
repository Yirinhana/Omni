<template>
  <!-- 工具日志卡：砚池凹陷底 + 状态印章，"日志"质感；与信笺气泡（宣纸浮面+朱砂栏）明确两路。 -->
  <div class="tool-card" :class="`tool-card--${tool.status}`">
    <span class="tool-seal" :class="`tool-seal--${tool.status}`">{{ sealChar }}</span>
    <div class="tool-main">
      <div class="tool-head" @click="expanded = !expanded">
        <span class="tool-name">{{ tool.name }}</span>
        <span class="tool-state">{{ stateWord }}</span>
        <span class="tool-duration" v-if="durationText">{{ durationText }}</span>
        <span class="tool-expand" v-if="hasMore">{{ expanded ? '收起' : '展开' }}</span>
      </div>
      <div class="tool-detail" :class="{ 'tool-detail--full': expanded }" v-if="tool.detail">{{ tool.detail }}</div>
      <div class="tool-files" v-if="tool.fileChanges?.length">
        <span class="file-chip" v-for="f in tool.fileChanges" :key="f.path" :title="f.path">
          <span class="file-path">{{ f.path }}</span>
          <span class="file-delta" :class="deltaClass(f)" v-if="f.deltaBytes !== null">{{ deltaText(f) }}</span>
          <span class="file-new" v-if="f.isNew">新</span>
        </span>
      </div>
    </div>
    <button class="tool-delete" title="删除这条" @click="$emit('delete')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="3" x2="9" y2="9"/><line x1="9" y1="3" x2="3" y2="9"/></svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ToolFileChange } from '@/composables/useAgentChat'

const props = defineProps<{
  tool: Readonly<{
    name: string
    status: 'running' | 'ok' | 'rejected' | 'error'
    detail: string
    files?: readonly string[]
    fileChanges?: readonly ToolFileChange[]
    durationMs?: number
  }>
}>()

defineEmits<{ delete: [] }>()

const expanded = ref(false)

// 印章字：作=正在办、妥=办妥、误=出岔、止=被拦
const sealChar = computed(() => ({ running: '作', ok: '妥', error: '误', rejected: '止' } as const)[props.tool.status])
const stateWord = computed(() => ({ running: '正在办', ok: '办妥', error: '出岔', rejected: '被拦下' } as const)[props.tool.status])

const durationText = computed(() => {
  const ms = props.tool.durationMs
  if (ms === undefined || props.tool.status === 'running') return ''
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

const hasMore = computed(() => (props.tool.detail || '').length > 90)

function deltaText(f: ToolFileChange): string {
  const n = f.deltaBytes ?? 0
  const abs = Math.abs(n)
  const size = abs >= 1024 ? `${(abs / 1024).toFixed(1)}KB` : `${abs}B`
  return `${n >= 0 ? '+' : '−'}${size}`
}

function deltaClass(f: ToolFileChange): string {
  const n = f.deltaBytes ?? 0
  return n >= 0 ? 'file-delta--grow' : 'file-delta--shrink'
}
</script>

<style scoped>
/* 砚池凹陷底（paper-deep）+ 状态印章——"记录在案"的日志质感，
   与信笺气泡（paper 浮面 + 朱砂边栏）从底色上就区分开 */
.tool-card {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 5px 0 5px 18px;
  padding: 8px 11px;
  background: var(--paper-deep);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 12px;
  max-width: 82%;
  position: relative;
}

/* 状态印章：作（朱砂·脉冲）/ 妥（青瓷）/ 误（深绛）/ 止（赭黄） */
.tool-seal {
  flex-shrink: 0;
  width: 21px;
  height: 21px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  font-family: var(--font-serif);
  font-weight: 600;
  font-size: 12.5px;
  line-height: 1;
  color: var(--paper);
  margin-top: 1px;
  user-select: none;
  box-shadow: inset 0 0 0 1px var(--paper-deep);
}
.tool-seal--running { background: var(--accent); animation: seal-pulse 1.2s ease-in-out infinite; }
.tool-seal--ok { background: var(--success); }
.tool-seal--error { background: var(--danger); }
.tool-seal--rejected { background: var(--warning); }
@keyframes seal-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.tool-main { flex: 1; min-width: 0; }
.tool-head { display: flex; align-items: baseline; gap: 8px; cursor: pointer; user-select: none; }
.tool-name { font-weight: 600; color: var(--ink); }
.tool-state { font-family: var(--font-serif); font-size: 11px; color: var(--ink-muted); }
.tool-card--running .tool-state { color: var(--accent); }
.tool-card--ok .tool-state { color: var(--success); }
.tool-card--error .tool-state { color: var(--danger); }
.tool-card--rejected .tool-state { color: var(--warning); }
.tool-duration { margin-left: auto; font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); }
.tool-expand { font-size: 11px; color: var(--accent); }

.tool-detail {
  margin-top: 3px;
  color: var(--ink-muted);
  white-space: pre-wrap;
  word-break: break-all;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tool-detail--full { display: block; overflow: visible; }

.tool-files { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--paper);
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink);
}
.file-delta--grow { color: var(--success); }
.file-delta--shrink { color: var(--warning); }
.file-new {
  font-size: 10px;
  font-family: var(--font-serif);
  color: var(--paper);
  background: var(--accent);
  border-radius: 2px;
  padding: 0 3px;
  line-height: 1.4;
}

.tool-delete {
  flex-shrink: 0;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--ink-muted);
  opacity: 0;
  transition: opacity 0.15s;
  padding: 0;
}
.tool-delete svg { width: 11px; height: 11px; }
.tool-card:hover .tool-delete { opacity: 0.7; }
.tool-delete:hover { color: var(--danger); }
</style>
