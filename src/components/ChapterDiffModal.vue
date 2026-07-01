<template>
  <div v-if="open" class="diff-overlay" @click.self="cancel">
    <div class="diff-modal">
      <header class="diff-header">
        <div>
          <h3>版本对比 · {{ chapterTitle }}</h3>
          <p class="diff-sub">
            旧版保存于 <span class="mono">{{ formattedTimestamp }}</span>
            <span class="stat">
              <span class="badge badge-removed">− {{ stats.removed }}</span>
              <span class="badge badge-added">+ {{ stats.added }}</span>
              <span class="badge badge-unchanged">= {{ stats.unchanged }}</span>
            </span>
          </p>
        </div>
        <div class="mode-tabs">
          <button :class="['mode-btn', { active: mode === 'unified' }]" @click="mode = 'unified'">合并视图</button>
          <button :class="['mode-btn', { active: mode === 'side' }]" @click="mode = 'side'">并排视图</button>
        </div>
      </header>

      <div class="diff-body" :class="'mode-' + mode">
        <template v-if="mode === 'unified'">
          <p
            v-for="(chunk, i) in chunks"
            :key="'u-' + i"
            :class="['chunk', 'chunk-' + chunk.kind]"
          >
            <span class="marker">{{ markerFor(chunk.kind) }}</span>
            <span class="chunk-text">{{ chunk.text }}</span>
          </p>
        </template>
        <template v-else>
          <div class="pane">
            <div class="pane-head">旧版</div>
            <p v-for="(line, i) in oldPaneLines" :key="'o-' + i" :class="['pane-line', 'pane-' + line.kind]">
              {{ line.text }}
            </p>
          </div>
          <div class="pane">
            <div class="pane-head">新版</div>
            <p v-for="(line, i) in newPaneLines" :key="'n-' + i" :class="['pane-line', 'pane-' + line.kind]">
              {{ line.text }}
            </p>
          </div>
        </template>
      </div>

      <footer class="diff-footer">
        <button class="btn-ghost" @click="cancel">关闭</button>
        <div class="footer-right">
          <button class="btn-warn" @click="rollback">回滚到旧版</button>
          <button class="btn-primary" @click="keepNew">保留新版并丢弃旧版</button>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { diffProseByParagraph, summarizeDiff, type DiffChunk } from '@/utils/diff'

const props = defineProps<{
  open: boolean
  chapterTitle: string
  oldContent: string
  newContent: string
  oldTimestamp?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'rollback'): void
  (e: 'keep-new'): void
}>()

const mode = defineModel<'unified' | 'side'>('mode', { default: 'unified' })

const chunks = computed<DiffChunk[]>(() => diffProseByParagraph(props.oldContent, props.newContent))
const stats = computed(() => summarizeDiff(chunks.value))

// 并排视图：老版本 pane 里删除段染红，共同段浅色；新版本 pane 里新增段染绿。
const oldPaneLines = computed(() =>
  chunks.value
    .filter(c => c.kind !== 'added')
    .map(c => ({ text: c.text, kind: c.kind }))
)
const newPaneLines = computed(() =>
  chunks.value
    .filter(c => c.kind !== 'removed')
    .map(c => ({ text: c.text, kind: c.kind }))
)

const formattedTimestamp = computed(() => {
  if (!props.oldTimestamp) return '未知时间'
  try {
    const d = new Date(props.oldTimestamp)
    if (isNaN(d.getTime())) return props.oldTimestamp
    return d.toLocaleString('zh-CN', { hour12: false })
  } catch {
    return props.oldTimestamp
  }
})

function markerFor(kind: DiffChunk['kind']): string {
  if (kind === 'added') return '＋'
  if (kind === 'removed') return '−'
  return '　'
}

function cancel() { emit('close') }
function rollback() { emit('rollback'); emit('close') }
function keepNew() { emit('keep-new'); emit('close') }
</script>

<style scoped>
.diff-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--bg) 78%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 900;
}

.diff-modal {
  background: var(--bg-secondary);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  width: min(1080px, 92vw);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  font-family: var(--font-serif);
  color: var(--text);
}

.diff-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.diff-header h3 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.05em;
}

.diff-sub {
  font-size: 12px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 12px;
  font-family: var(--font-sans);
}

.stat { display: inline-flex; gap: 6px; }

.badge {
  display: inline-block;
  padding: 1px 8px;
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 11px;
  border: 1px solid;
}
.badge-removed { color: var(--danger); border-color: var(--danger); }
.badge-added { color: var(--success); border-color: var(--success); }
.badge-unchanged { color: var(--text-muted); border-color: var(--border); }

.mode-tabs { display: flex; gap: 0; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.mode-btn {
  background: transparent;
  border: none;
  padding: 5px 12px;
  font-family: var(--font-serif);
  font-size: 12px;
  color: var(--text-muted);
  cursor: pointer;
  letter-spacing: 0.05em;
}
.mode-btn:not(:last-child) { border-right: 1px solid var(--border); }
.mode-btn.active { color: var(--accent); background: var(--bg-tertiary); }

.diff-body {
  overflow-y: auto;
  padding: 16px 20px;
  flex: 1;
  min-height: 0;
  font-family: var(--font-serif);
  line-height: 1.75;
}
.diff-body.mode-side { display: grid; grid-template-columns: 1fr 1fr; gap: 0; padding: 0; }
.pane { border-right: 1px solid var(--border); padding: 12px 16px; overflow-y: auto; min-height: 0; }
.pane:last-child { border-right: none; }
.pane-head {
  font-family: var(--font-sans);
  font-size: 12px;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border);
  padding-bottom: 6px;
  margin-bottom: 8px;
  letter-spacing: 0.05em;
}

.chunk { margin: 6px 0; display: flex; gap: 8px; }
.marker { color: var(--text-muted); font-family: var(--font-mono); flex-shrink: 0; }
.chunk-text { flex: 1; }
.chunk-unchanged { color: var(--text); }
.chunk-removed { color: var(--danger); background: color-mix(in srgb, var(--danger) 8%, transparent); padding: 2px 6px; }
.chunk-added { color: var(--success); background: color-mix(in srgb, var(--success) 8%, transparent); padding: 2px 6px; }

.pane-line { margin: 6px 0; padding: 2px 4px; }
.pane-unchanged { color: var(--text); }
.pane-removed { color: var(--danger); background: color-mix(in srgb, var(--danger) 8%, transparent); }
.pane-added { color: var(--success); background: color-mix(in srgb, var(--success) 8%, transparent); }

.diff-footer {
  padding: 12px 20px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.footer-right { display: flex; gap: 8px; }

.btn-ghost, .btn-warn, .btn-primary {
  padding: 6px 16px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
  letter-spacing: 0.05em;
  border-radius: var(--radius);
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.btn-ghost:hover { color: var(--accent); border-color: var(--accent); }
.btn-warn { color: var(--warning); border-color: var(--warning); }
.btn-warn:hover { background: color-mix(in srgb, var(--warning) 12%, transparent); }
.btn-primary { color: var(--paper, #f6f1e6); border-color: var(--accent); background: var(--accent); }
.btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }

.mono { font-family: var(--font-mono); }
</style>
