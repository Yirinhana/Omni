<template>
  <div v-if="open" class="omni-modal-overlay" @click.self="close">
    <div class="omni-modal-panel draw-panel">
      <div class="omni-modal-header">
        <h3>抽卡 · 第{{ chapterIndex + 1 }}章（{{ candidates.length }} 稿）</h3>
        <button class="omni-modal-close" @click="close">✕</button>
      </div>
      <div class="omni-modal-body draw-body">
        <div class="draw-grid">
          <div class="draw-card" v-for="(c, i) in candidates" :key="i">
            <div class="draw-card-head">
              <span class="draw-card-label">第 {{ i + 1 }} 稿</span>
              <span class="draw-card-words">{{ c.body.length }} 字</span>
            </div>
            <div class="draw-card-preview">{{ previewOf(c.body, i) }}</div>
            <button class="omni-btn-ghost draw-expand-btn" @click="toggleExpand(i)">
              {{ expanded[i] ? '收起' : '展开全文' }}
            </button>
            <button class="omni-btn-primary draw-pick-btn" @click="pick(i)">选用此稿</button>
          </div>
        </div>
      </div>
      <div class="omni-modal-footer">
        <button class="omni-btn-ghost" @click="close">都不要</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive } from 'vue'

const PREVIEW_CHARS = 500

defineProps<{
  open: boolean
  chapterIndex: number
  candidates: readonly { body: string; summary: string }[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'pick', index: number): void
}>()

const expanded = reactive<Record<number, boolean>>({})

function toggleExpand(i: number) {
  expanded[i] = !expanded[i]
}

function previewOf(body: string, i: number): string {
  if (expanded[i]) return body
  return body.length > PREVIEW_CHARS ? `${body.slice(0, PREVIEW_CHARS)}…` : body
}

function close() {
  emit('close')
}
function pick(i: number) {
  emit('pick', i)
}
</script>

<style scoped>
@import '@/components/modal.css';

.draw-panel { width: min(1200px, 94vw); }
.draw-body { display: flex; flex-direction: column; gap: 8px; }

.draw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
}

.draw-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px;
  background: var(--bg);
  min-width: 0;
}

.draw-card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-family: var(--font-sans);
  font-size: 12px;
  color: var(--text-muted);
}
.draw-card-label { color: var(--accent); font-weight: 500; }

.draw-card-preview {
  flex: 1;
  min-height: 220px;
  max-height: 420px;
  overflow-y: auto;
  font-family: var(--font-serif);
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text);
  white-space: pre-wrap;
}

.draw-expand-btn, .draw-pick-btn {
  width: 100%;
  padding: 6px 0;
  font-size: 12px;
}
</style>
