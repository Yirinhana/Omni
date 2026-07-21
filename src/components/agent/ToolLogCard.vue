<template>
  <!-- 工具日志：Claude Code 式紧凑行——小状态点 + 动作名 + 耗时 + 可展明细。
       与信笺气泡彻底拉开：无卡片底、无大边框，像终端日志不像消息。 -->
  <div class="tool-line" :class="`tool-line--${tool.status}`">
    <div class="tool-row" @click="expanded = !expanded">
      <span class="tool-dot" :class="`tool-dot--${tool.status}`"></span>
      <span class="tool-name">{{ tool.name }}</span>
      <span class="tool-state">{{ stateWord }}</span>
      <span class="tool-duration" v-if="durationText">{{ durationText }}</span>
      <span class="tool-expand-hint" v-if="hasMore">{{ expanded ? '收起' : '展开' }}</span>
      <button class="tool-delete" title="删除这条" @click.stop="$emit('delete')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="3" x2="9" y2="9"/><line x1="9" y1="3" x2="3" y2="9"/></svg>
      </button>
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

const stateWord = computed(() => ({ running: '正在办', ok: '妥', error: '出岔', rejected: '被拦下' } as const)[props.tool.status])

const durationText = computed(() => {
  const ms = props.tool.durationMs
  if (ms === undefined || props.tool.status === 'running') return ''
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

const hasMore = computed(() => (props.tool.detail || '').length > 90 || (props.tool.fileChanges?.length ?? 0) > 0)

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
/* 紧凑日志行：无卡片、无大边框，左侧一条细界格当导轨，像终端日志 */
.tool-line {
  margin: 2px 0 2px 18px;
  padding: 3px 8px 3px 10px;
  border-left: 1px solid var(--border-strong);
  font-size: 12px;
  max-width: 88%;
  cursor: default;
}
.tool-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  cursor: pointer;
  user-select: none;
}
.tool-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  align-self: center;
}
.tool-dot--running { background: var(--accent); animation: dot-pulse 1.2s ease-in-out infinite; }
.tool-dot--ok { background: var(--success); }
.tool-dot--error { background: var(--danger); }
.tool-dot--rejected { background: var(--warning); }
@keyframes dot-pulse {
  0%, 100% { opacity: 1; box-shadow: 0 0 0 0 var(--accent-subtle); }
  50% { opacity: 0.5; box-shadow: 0 0 0 4px var(--accent-subtle); }
}

.tool-name { font-weight: 600; color: var(--ink); }
.tool-state { font-family: var(--font-serif); font-size: 11px; color: var(--ink-muted); }
.tool-line--running .tool-state { color: var(--accent); }
.tool-line--ok .tool-state { color: var(--success); }
.tool-line--error .tool-state { color: var(--danger); }
.tool-line--rejected .tool-state { color: var(--warning); }
.tool-duration { margin-left: auto; font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); }
.tool-expand-hint { font-size: 11px; color: var(--accent); }

.tool-detail {
  margin: 2px 0 0 16px;
  color: var(--ink-muted);
  white-space: pre-wrap;
  word-break: break-all;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tool-detail--full { display: block; overflow: visible; }

.tool-files { display: flex; flex-wrap: wrap; gap: 4px; margin: 3px 0 0 16px; }
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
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
  align-self: center;
}
.tool-delete svg { width: 11px; height: 11px; }
.tool-line:hover .tool-delete { opacity: 0.7; }
.tool-delete:hover { color: var(--danger); }
</style>
