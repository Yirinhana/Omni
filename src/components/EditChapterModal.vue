<template>
  <div v-if="open" class="modal-overlay" @click.self="close">
    <div class="edit-modal">
      <div class="modal-header">
        <h3>修改章节内容 · 第{{ chapterIndex + 1 }}章</h3>
        <button class="btn-close-modal" @click="close">✕</button>
      </div>
      <div class="modal-body">
        <textarea
          v-model="content"
          class="edit-textarea"
          rows="20"
          placeholder="请输入修改后的章节内容..."
        />
        <p class="edit-hint">{{ contentLengthLabel }}</p>
      </div>
      <div class="modal-footer">
        <button class="btn-modal-cancel" @click="close">取消</button>
        <button class="btn-modal-confirm" @click="confirm">确认通过</button>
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
.modal-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--bg) 78%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 800;
}

.edit-modal {
  background: var(--bg-secondary);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  width: min(720px, 92vw);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  font-family: var(--font-serif);
  color: var(--text);
  box-shadow: 0 1px 0 var(--border);
}

.modal-header {
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.modal-header h3 { margin: 0; font-size: 15px; font-weight: 500; letter-spacing: 0.05em; }
.btn-close-modal {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  padding: 0 6px;
}
.btn-close-modal:hover { color: var(--accent); }

.modal-body {
  padding: 16px 20px;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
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

.modal-footer {
  padding: 12px 20px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.btn-modal-cancel, .btn-modal-confirm {
  padding: 6px 14px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
  border-radius: var(--radius);
  cursor: pointer;
  letter-spacing: 0.05em;
}
.btn-modal-cancel:hover { color: var(--warning); border-color: var(--warning); }
.btn-modal-confirm { color: var(--paper, #f6f1e6); background: var(--accent); border-color: var(--accent); }
.btn-modal-confirm:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
</style>
