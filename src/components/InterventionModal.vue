<template>
  <div v-if="intervention" class="omni-modal-overlay" @click.self="close">
    <div class="omni-modal-panel intervention-panel">
      <div class="omni-modal-header">
        <h3>审核卡住 · 人工介入</h3>
        <button class="omni-modal-close" @click="close">✕</button>
      </div>
      <div class="omni-modal-body">
        <p class="intervention-reason">{{ intervention.reason }}</p>
        <div class="intervention-scores">
          <span class="score-badge" :class="intervention.editorScore >= 85 ? 'pass' : 'fail'">
            编辑: {{ intervention.editorScore }}分
          </span>
          <span class="score-badge" :class="intervention.auditorScore >= 85 ? 'pass' : 'fail'">
            监制: {{ intervention.auditorScore >= 85 ? '通过' : '不通过' }}
          </span>
        </div>
        <p class="intervention-tip">请选择处理方式：</p>
        <div class="intervention-actions">
          <button class="intervene-btn force" @click="handle('force')">强制通过</button>
          <button class="intervene-btn rewrite" @click="handle('rewrite')">重写</button>
          <button class="intervene-btn edit" @click="handle('edit')">修改后通过</button>
        </div>
        <p class="intervention-hint">
          强制通过 = 标记为 forcedApproval，健康度会提示复核；重写 = 清空正文重跑审核；修改后通过 = 打开手工编辑器。
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
export interface InterventionState {
  chapterIndex: number
  reason: string
  editorScore: number
  auditorScore: number
}

export type InterventionAction = 'force' | 'rewrite' | 'edit'

defineProps<{
  intervention: InterventionState | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'action', action: InterventionAction): void
}>()

function close() { emit('close') }
function handle(action: InterventionAction) { emit('action', action) }
</script>

<style scoped>
@import '@/components/modal.css';

.intervention-panel { width: min(520px, 92vw); }

.intervention-reason {
  color: var(--text);
  font-size: 14px;
  padding: 10px 12px;
  background: color-mix(in srgb, var(--warning) 8%, transparent);
  border: 1px solid var(--warning);
  border-radius: var(--radius);
  margin: 0 0 12px;
}

.intervention-scores {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.score-badge {
  padding: 3px 10px;
  border: 1px solid;
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 12px;
}
.score-badge.pass { color: var(--success); border-color: var(--success); }
.score-badge.fail { color: var(--danger); border-color: var(--danger); }

.intervention-tip {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0 0 8px;
}

.intervention-actions {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
}
.intervene-btn {
  padding: 10px 8px;
  border: 1px solid;
  background: transparent;
  border-radius: var(--radius);
  font-family: var(--font-serif);
  font-size: 13px;
  cursor: pointer;
  letter-spacing: 0.05em;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.intervene-btn.force { color: var(--success); border-color: var(--success); }
.intervene-btn.force:hover { background: color-mix(in srgb, var(--success) 12%, transparent); }
.intervene-btn.rewrite { color: var(--warning); border-color: var(--warning); }
.intervene-btn.rewrite:hover { background: color-mix(in srgb, var(--warning) 12%, transparent); }
.intervene-btn.edit { color: var(--accent); border-color: var(--accent); }
.intervene-btn.edit:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }

.intervention-hint {
  font-size: 11px;
  color: var(--text-muted);
  font-family: var(--font-sans);
  margin: 0;
  line-height: 1.5;
}
</style>
