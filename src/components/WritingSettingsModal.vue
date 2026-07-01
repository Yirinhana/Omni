<template>
  <div v-if="open" class="omni-modal-overlay" @click.self="close">
    <div class="omni-modal-panel writing-settings-panel">
      <div class="omni-modal-header">
        <h3>撰写设置</h3>
        <button class="omni-modal-close" @click="close">✕</button>
      </div>
      <div class="omni-modal-body">
        <div class="setting-item">
          <label>目标字数</label>
          <input type="number" v-model.number="settings.targetWords" min="1000" max="10000" step="100" class="setting-input" />
        </div>
        <div class="profile-setting-note">
          <strong>创作中台画像</strong>
          <span>{{ studioProfileStatus }}</span>
        </div>
        <div class="setting-item">
          <label>生产范围</label>
          <select v-model="settings.generationScope" class="setting-select">
            <option value="pilot">试写批次</option>
            <option value="next">继续下一批</option>
            <option value="full">全书连续</option>
          </select>
        </div>
        <div class="setting-item" v-if="settings.generationScope !== 'full'">
          <label>{{ settings.generationScope === 'pilot' ? '试写章数' : '本批章数' }}</label>
          <input type="number" v-model.number="settings.batchChapters" min="1" max="100" step="1" class="setting-input" />
        </div>
        <div class="setting-item">
          <label>写作风格</label>
          <select v-model="settings.writingStyle" class="setting-select">
            <option value="fast">快节奏</option>
            <option value="standard">标准</option>
            <option value="slow">慢热</option>
          </select>
        </div>
        <div class="setting-item">
          <label>
            <input type="checkbox" v-model="settings.enableAiSmellDetection" />
            启用 AI 味检测
          </label>
        </div>
        <div class="setting-item">
          <label>
            <input type="checkbox" v-model="settings.enableDialogueDriven" />
            启用对话驱动
          </label>
        </div>
      </div>
      <div class="omni-modal-footer">
        <button class="omni-btn-ghost" @click="close">取消</button>
        <button class="omni-btn-primary" @click="confirm">确认开始撰写</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
export interface WritingSettings {
  targetWords: number
  writingStyle: string
  enableAiSmellDetection: boolean
  enableDialogueDriven: boolean
  generationScope: 'pilot' | 'next' | 'full'
  batchChapters: number
}

defineProps<{
  open: boolean
  studioProfileStatus: string
}>()

// defineModel<WritingSettings>() 需要 Vue 3.4+，项目 Vue 3.4.21 满足
const settings = defineModel<WritingSettings>({ required: true })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm'): void
}>()

function close() { emit('close') }
function confirm() { emit('confirm') }
</script>

<style scoped>
@import '@/components/modal.css';

.writing-settings-panel { width: min(420px, 92vw); }

/* 组件内私有内容样式 */
.omni-modal-body { display: flex; flex-direction: column; gap: 12px; }

.setting-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.setting-item label {
  font-size: 12px;
  color: var(--text-secondary);
}
.setting-input, .setting-select {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 6px 8px;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
}
.setting-input:focus, .setting-select:focus { outline: none; border-color: var(--accent); }

.profile-setting-note {
  padding: 8px 10px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}
.profile-setting-note strong { font-family: var(--font-serif); color: var(--text); letter-spacing: 0.05em; }
.profile-setting-note span { color: var(--text-muted); font-family: var(--font-sans); }
</style>
