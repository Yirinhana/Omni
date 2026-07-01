<template>
  <div v-if="open" class="omni-modal-overlay" @click.self="close">
    <div class="omni-modal-panel edit-chapter-panel">
      <div class="omni-modal-header">
        <h3>修改章节内容 · 第{{ chapterIndex + 1 }}章</h3>
        <button class="omni-modal-close" @click="close">✕</button>
      </div>
      <div class="omni-modal-body edit-body">
        <textarea
          v-model="content"
          class="edit-textarea"
          rows="20"
          placeholder="请输入修改后的章节内容..."
        />
        <p class="edit-hint">{{ contentLengthLabel }}</p>
      </div>
      <div class="omni-modal-footer">
        <button class="omni-btn-ghost" @click="close">取消</button>
        <button class="omni-btn-primary" @click="confirm">确认通过</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

defineProps<{
  open: boolean
  chapterIndex: number
}>()

const content = defineModel<string>({ required: true })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm'): void
}>()

const contentLengthLabel = computed(() => {
  const c = content.value || ''
  return `当前正文 ${c.length} 字（保存后会记入版本对比，可回滚）`
})

function close() { emit('close') }
function confirm() { emit('confirm') }
</script>

<style scoped>
@import '@/components/modal.css';

.edit-chapter-panel { width: min(720px, 92vw); }
.edit-body { display: flex; flex-direction: column; gap: 8px; }

.edit-textarea {
  flex: 1;
  min-height: 320px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 14px;
  line-height: 1.75;
  resize: vertical;
}
.edit-textarea:focus { outline: none; border-color: var(--accent); }
.edit-hint { margin: 0; font-size: 11px; color: var(--text-muted); font-family: var(--font-sans); }
</style>
