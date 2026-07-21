<template>
  <!-- 工具日志卡：现代 agent 日志范式 × 传统文化基底。
       左一枚状态印章（作/妥/误/止），右动作名 + 耗时 + 明细 + 文件变更（各改多少字节）。 -->
  <div class="tool-card" :class="`tool-card--${tool.status}`">
    <span class="tool-seal" :class="`tool-seal--${tool.status}`">{{ sealChar }}</span>
    <div class="tool-main">
      <div class="tool-head">
        <span class="tool-name">{{ tool.name }}</span>
        <span class="tool-duration" v-if="durationText">{{ durationText }}</span>
        <span class="tool-state-word">{{ stateWord }}</span>
      </div>
      <div class="tool-detail" :title="tool.detail">{{ displayDetail }}</div>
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
import { computed } from 'vue'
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

// 印章字：作=正在办、妥=办妥、误=出岔、止=被拦
const sealChar = computed(() => ({ running: '作', ok: '妥', error: '误', rejected: '止' } as const)[props.tool.status])
const stateWord = computed(() => ({ running: '正在办', ok: '办妥', error: '出岔', rejected: '被拦下' } as const)[props.tool.status])

const durationText = computed(() => {
  const ms = props.tool.durationMs
  if (ms === undefined || props.tool.status === 'running') return ''
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

const displayDetail = computed(() => {
  const d = props.tool.detail || ''
  return d.length > 120 ? d.slice(0, 120) + '…' : d
})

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
/* 传统文化基底：宣纸卡片、墨线界格、朱砂/青瓷/赭黄/深绛四色印章，全部走主题变量 */
.tool-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 4px 0 4px 18px;
  padding: 8px 12px;
  /* 纸感：左侧一抹极浅朱砂晕染，衬在宣纸底上 */
  background: linear-gradient(90deg, var(--accent-subtle), transparent 28%), var(--paper);
  border: 1px solid var(--border);
  border-left: 2px solid var(--border-strong);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
  font-size: 12px;
  max-width: 88%;
  position: relative;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.tool-card:hover { transform: translateY(-1px); box-shadow: var(--shadow-md); }
.tool-card--running { border-left-color: var(--accent); }
.tool-card--ok { border-left-color: var(--success); }
.tool-card--error { border-left-color: var(--danger); }
.tool-card--rejected { border-left-color: var(--warning); }

/* 状态印章：方寸之间见状态，22px 方章 + 同色描边，字居中加重 */
.tool-seal {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  border: 1px solid transparent;
  font-family: var(--font-serif);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  text-align: center;
  color: var(--paper);
  margin-top: 1px;
  user-select: none;
}
.tool-seal--running { background: var(--accent); border-color: var(--accent); animation: seal-pulse 1.2s ease-in-out infinite; }
.tool-seal--ok { background: var(--success); border-color: var(--success); }
.tool-seal--error { background: var(--danger); border-color: var(--danger); }
.tool-seal--rejected { background: var(--warning); border-color: var(--warning); }
@keyframes seal-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

.tool-main { flex: 1; min-width: 0; }
.tool-head { display: flex; align-items: baseline; gap: 8px; }
.tool-name { font-weight: 600; color: var(--ink); }
.tool-duration { font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); }
.tool-state-word { margin-left: auto; font-size: 11px; color: var(--ink-muted); font-family: var(--font-serif); }
.tool-card--running .tool-state-word { color: var(--accent); }
.tool-card--ok .tool-state-word { color: var(--success); }
.tool-card--error .tool-state-word { color: var(--danger); }
.tool-card--rejected .tool-state-word { color: var(--warning); }

.tool-detail {
  color: var(--ink-muted);
  margin-top: 2px;
  word-break: break-all;
  white-space: pre-wrap;
}

.tool-files { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--paper-deep);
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
