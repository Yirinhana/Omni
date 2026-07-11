<template>
  <div class="factory-config">
    <h2>工厂配置控制台</h2>

    <!-- 角色模型映射 -->
    <section class="config-section">
      <div class="section-header">
        <h3>角色模型映射</h3>
      </div>
      <div class="role-rows">
        <div v-for="role in roleList" :key="role.key" class="role-row" :class="{ expanded: expandedRole === role.key }">
          <div class="role-summary" @click="toggleExpand(role.key)">
            <div class="role-label">
              <span class="role-name">{{ role.cn }}</span>
              <span class="role-key">{{ role.key }}</span>
            </div>
            <div class="role-current">
              <!-- badge 不再套 provider 色板，避免暖色主题上跳出鲜蓝/鲜绿 -->
              <span class="provider-badge">
                {{ getProviderLabel(config.roles[role.key].provider) }}
              </span>
              <span class="model-badge">{{ config.roles[role.key].model || '未设置' }}</span>
              <span class="expand-icon">{{ expandedRole === role.key ? '▼' : '▶' }}</span>
            </div>
          </div>
          <transition name="expand">
            <div v-if="expandedRole === role.key" class="role-controls">
              <!-- 厂商选择 -->
              <div class="control-group">
                <label>厂商</label>
                <div class="provider-tags">
                  <button
                    v-for="p in providerList"
                    :key="p.key"
                    class="provider-tag"
                    :class="{ active: config.roles[role.key].provider === p.key }"
                    @click="setProvider(role.key, p.key as any)"
                  >{{ p.label }}</button>
                </div>
              </div>

              <!-- 模型 -->
              <div class="control-group">
                <label>模型</label>
                <div class="model-row">
                  <select v-if="getPresetModels(config.roles[role.key].provider).length > 0" v-model="config.roles[role.key].model" class="model-select">
                    <option v-for="m in getPresetModels(config.roles[role.key].provider)" :key="m" :value="m">{{ m }}</option>
                  </select>
                  <input
                    type="text"
                    v-model="config.roles[role.key].model"
                    class="model-input"
                    placeholder="输入模型名"
                  />
                </div>
              </div>

              <!-- Base URL -->
              <div class="control-group">
                <label>Base URL</label>
                <input
                  type="text"
                  v-model="config.roles[role.key].baseUrl"
                  class="url-input"
                  :placeholder="getPresetBaseUrl(config.roles[role.key].provider)"
                  @blur="onUrlBlur(role.key)"
                />
              </div>

              <!-- API Key -->
              <div class="control-group">
                <label>API Key</label>
                <input
                  type="password"
                  v-model="config.roles[role.key].apiKey"
                  class="key-input"
                  :placeholder="getKeyPlaceholder(role.key)"
                />
              </div>

              <!-- 温度 -->
              <div class="control-group temp-group">
                <label>温度 <span class="value-tag">{{ config.roles[role.key].temperature.toFixed(1) }}</span></label>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  v-model.number="config.roles[role.key].temperature"
                  class="slider"
                />
              </div>

              <!-- maxTokens -->
              <div class="control-group">
                <label>maxTokens</label>
                <input
                  type="number"
                  v-model.number="config.roles[role.key].maxTokens"
                  min="1"
                  step="1024"
                  class="tokens-input"
                />
              </div>

              <!-- thinking -->
              <div class="control-group thinking-group">
                <label>thinking</label>
                <label class="toggle" :class="{ disabled: !canThink(role.key) }">
                  <input
                    type="checkbox"
                    v-model="config.roles[role.key].thinking"
                    :disabled="!canThink(role.key)"
                  />
                  <span class="toggle-slider"></span>
                </label>
                <span v-if="!canThink(role.key)" class="hint-text">仅 deepseek-v4-pro</span>
              </div>
            </div>
          </transition>
        </div>
      </div>
    </section>

    <!-- 审核参数 -->
    <section class="config-section">
      <div class="section-header">
        <h3>审核参数</h3>
      </div>
      <div class="threshold-row">
        <label>审核阈值</label>
        <div class="threshold-control">
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            v-model.number="config.approvalThreshold"
            class="slider threshold-slider"
          />
          <span class="threshold-value">{{ config.approvalThreshold }}</span>
        </div>
      </div>
    </section>

    <!-- 文风模板 -->
    <section class="config-section">
      <div class="section-header">
        <h3>文风模板</h3>
      </div>
      <div class="style-config">
        <label class="toggle style-toggle">
          <input type="checkbox" v-model="config.styleEnabled" />
          <span class="toggle-slider"></span>
          <span class="toggle-label">启用文风注入</span>
        </label>
        <textarea
          v-model="config.styleTemplate"
          class="style-textarea"
          :disabled="!config.styleEnabled"
          placeholder="在此编辑文风模板…"
          rows="18"
        ></textarea>
        <div class="style-actions">
          <button class="btn btn-secondary" @click="resetStyle">重置为默认</button>
          <button class="btn btn-secondary" @click="loadStyleFromFile">从文件加载</button>
        </div>
      </div>
    </section>

    <!-- 底部操作 -->
    <div class="bottom-actions">
      <button class="btn btn-primary" @click="handleSave" :disabled="saving">
        {{ saving ? '保存中…' : '保存配置' }}
      </button>
      <button class="btn btn-secondary" @click="handleReset">重置为默认</button>
    </div>

    <!-- Toast -->
    <transition name="toast">
      <div v-if="toast" class="toast" :class="toast.type">{{ toast.msg }}</div>
    </transition>

    <!-- 文件输入 -->
    <input ref="fileInput" type="file" accept=".md,.txt" style="display:none" @change="onFileSelected" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useFactoryConfigStore, PROVIDER_PRESETS } from '@/stores/factoryConfig'
import type { FactoryRoleKey, ProviderType } from '@/stores/factoryConfig'

const store = useFactoryConfigStore()
const config = store.config

const roleList = [
  { key: 'analyst' as const, cn: '题材分析师' },
  { key: 'worldbuilder' as const, cn: '设定师' },
  { key: 'planner' as const, cn: '细纲师' },
  { key: 'continuity' as const, cn: '连续性序监' },
  { key: 'chronicler' as const, cn: '史官' },
  { key: 'editor' as const, cn: '编辑' },
  { key: 'auditor' as const, cn: '监制' },
  { key: 'comicAdapter' as const, cn: '漫剧改编' },
  { key: 'storyboarder' as const, cn: '分镜师' },
  { key: 'visualPromptDesigner' as const, cn: '视觉提示词' },
  { key: 'concierge' as const, cn: '砚秋 · 主理人' }
]

const providerList = Object.entries(PROVIDER_PRESETS).map(([key, v]) => ({ key, ...v }))

const expandedRole = ref<string | null>('chronicler')

const saving = ref(false)
const toast = ref<{ type: 'success' | 'error'; msg: string } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(async () => {
  await store.loadConfig()
})

function toggleExpand(key: string) {
  expandedRole.value = expandedRole.value === key ? null : key
}

function getProviderLabel(p: string): string {
  return PROVIDER_PRESETS[p]?.label ?? p
}

function getProviderColor(p: string): string {
  return PROVIDER_PRESETS[p]?.color ?? '#6b7280'
}

function getPresetModels(p: string): string[] {
  return PROVIDER_PRESETS[p]?.models ?? []
}

function getPresetBaseUrl(p: string): string {
  return PROVIDER_PRESETS[p]?.baseUrl ?? ''
}

function getKeyPlaceholder(roleKey: string): string {
  const p = config.roles[roleKey as keyof typeof config.roles].provider
  if (p === 'minimax') return '留空则使用全局 MiniMax Key'
  if (p === 'deepseek') return '留空则使用全局 DeepSeek Key'
  return '输入该厂商的 API Key'
}

function setProvider(role: FactoryRoleKey, provider: ProviderType) {
  config.roles[role].provider = provider
  // 自动填充预设 Base URL
  const presetUrl = getPresetBaseUrl(provider)
  if (presetUrl) {
    config.roles[role].baseUrl = undefined
  }
  // 自动切换到该厂商的第一个预设模型
  const models = getPresetModels(provider)
  if (models.length > 0 && !models.includes(config.roles[role].model)) {
    config.roles[role].model = models[0]
  } else if (models.length === 0) {
    config.roles[role].model = ''
  }
  // thinking 仅 deepseek-v4-pro 可用
  if (config.roles[role].model !== 'deepseek-v4-pro') {
    config.roles[role].thinking = false
  }
}

function onUrlBlur(roleKey: string) {
  // 如果 Base URL 与预设相同，清空以节省存储
  const p = config.roles[roleKey as keyof typeof config.roles].provider
  const preset = getPresetBaseUrl(p)
  if (config.roles[roleKey as keyof typeof config.roles].baseUrl === preset) {
    config.roles[roleKey as keyof typeof config.roles].baseUrl = undefined
  }
}

function canThink(role: FactoryRoleKey): boolean {
  return config.roles[role].model === 'deepseek-v4-pro'
}

function resetStyle() {
  // 重新加载默认值
  store.resetToDefault()
  showToast('success', '文风模板已重置为默认')
}

function loadStyleFromFile() {
  fileInput.value?.click()
}

function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = async () => {
    config.styleTemplate = reader.result as string
    config.styleEnabled = true
    // 上传即落盘：之前只进内存、toast 却说"已加载"，用户不点保存重启就丢
    try {
      await store.saveConfig()
      showToast('success', `已从 ${file.name} 加载文风模板并保存`)
    } catch {
      showToast('error', `模板已加载，但保存失败——请手动点"保存配置"`)
    }
  }
  reader.onerror = () => showToast('error', '文件读取失败')
  reader.readAsText(file)
  // 重置 input 以便重复选择同一文件
  input.value = ''
}

async function handleSave() {
  saving.value = true
  try {
    await store.saveConfig()
    showToast('success', '配置已保存')
  } catch (e: any) {
    showToast('error', `保存失败: ${e?.message ?? e}`)
  } finally {
    saving.value = false
  }
}

function handleReset() {
  store.resetToDefault()
  showToast('success', '已重置为默认配置')
}

function showToast(type: 'success' | 'error', msg: string) {
  toast.value = { type, msg }
  setTimeout(() => { toast.value = null }, 2500)
}
</script>

<style scoped>
.factory-config {
  max-width: 900px;
  margin: 0 auto;
  padding: 20px 24px 40px;
  /* 父容器 .app-main 是 overflow:hidden；这里必须自己滚 */
  height: 100%;
  overflow-y: auto;
}

h2 {
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 24px;
  color: var(--text);
}

/* Sections */
.config-section {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 20px 24px;
  margin-bottom: 20px;
}

.section-header {
  margin-bottom: 16px;
}

.section-header h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
}

/* Role Rows */
.role-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.role-row {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: border-color 0.15s;
  overflow: hidden;
}

.role-row:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.role-row.expanded {
  border-color: var(--accent);
}

.role-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  cursor: pointer;
  user-select: none;
}

.role-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.role-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}

.role-key {
  font-size: 11px;
  color: var(--text-muted);
  font-family: var(--font-mono);
}

.role-current {
  display: flex;
  align-items: center;
  gap: 10px;
}

.provider-badge {
  font-size: 11px;
  padding: 2px 8px;
  border: 1px solid var(--border-strong);
  color: var(--text-secondary);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-weight: 500;
}

.model-badge {
  font-size: 12px;
  color: var(--text-secondary);
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.expand-icon {
  font-size: 10px;
  color: var(--text-muted);
  transition: transform 0.15s;
}

.role-controls {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 20px;
  padding: 16px 20px;
  border-top: 1px solid var(--border);
  background: var(--bg-tertiary);
}

/* Expand transition：不用 max-height 硬值（会截断），只淡入淡出即可 */
.expand-enter-active, .expand-leave-active {
  transition: opacity 0.15s ease;
}
.expand-enter-from, .expand-leave-to { opacity: 0; }
.expand-enter-to, .expand-leave-from { opacity: 1; }

/* Control Groups */
.control-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.control-group label {
  font-size: 11px;
  color: var(--text-muted);
}

/* Provider Tags */
.provider-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.provider-tag {
  padding: 4px 10px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s;
}

.provider-tag:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.provider-tag.active {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  border-color: var(--accent);
  color: var(--accent);
}

/* Model Row */
.model-row {
  display: flex;
  gap: 6px;
}

.model-select {
  padding: 6px 10px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
  flex: 1;
}

.model-select:focus {
  outline: none;
  border-color: var(--accent);
}

.model-input {
  padding: 6px 10px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 12px;
  flex: 1;
  min-width: 0;
}

.model-input:focus {
  outline: none;
  border-color: var(--accent);
}

/* URL & Key Inputs */
.url-input, .key-input {
  width: 100%;
  padding: 6px 10px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 12px;
}

.url-input:focus, .key-input:focus {
  outline: none;
  border-color: var(--accent);
}

/* Sliders */
.temp-group {
  min-width: 120px;
}

.slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  background: var(--border);
  border-radius: var(--radius);
  outline: none;
  cursor: pointer;
}

.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--accent);
  cursor: pointer;
  transition: transform 0.1s;
}

.slider::-webkit-slider-thumb:hover {
  transform: scale(1.2);
}

.slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--accent);
  cursor: pointer;
  border: none;
}

.value-tag {
  color: var(--accent);
  font-weight: 600;
  font-size: 12px;
}

/* Tokens Input */
.tokens-input {
  width: 90px;
  padding: 6px 8px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 12px;
}

.tokens-input:focus {
  outline: none;
  border-color: var(--accent);
}

/* Thinking Toggle */
.thinking-group {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.hint-text {
  font-size: 10px;
  color: var(--text-muted);
  white-space: nowrap;
}

/* Toggle Switch */
.toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  gap: 8px;
}

.toggle input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.toggle-slider {
  width: 36px;
  height: 20px;
  background: var(--border);
  border-radius: 20px;
  transition: background 0.2s;
  position: relative;
  flex-shrink: 0;
}

.toggle-slider::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  background: var(--text-muted);
  border-radius: 50%;
  transition: all 0.2s;
}

.toggle input:checked + .toggle-slider {
  background: var(--accent);
}

.toggle input:checked + .toggle-slider::after {
  transform: translateX(16px);
  background: var(--paper, #f6f1e6);
}

.toggle.disabled {
  opacity: 0.35;
  cursor: not-allowed;
  pointer-events: none;
}

.toggle-label {
  font-size: 13px;
  color: var(--text);
}

/* Threshold */
.threshold-row {
  display: flex;
  align-items: center;
  gap: 20px;
}

.threshold-row label {
  font-size: 14px;
  color: var(--text);
  white-space: nowrap;
}

.threshold-control {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 400px;
}

.threshold-slider {
  flex: 1;
}

.threshold-value {
  font-size: 18px;
  font-weight: 700;
  color: var(--accent);
  min-width: 36px;
  text-align: right;
}

/* Style Template */
.style-config {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.style-toggle {
  align-self: flex-start;
}

.style-textarea {
  width: 100%;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  min-height: 300px;
}

.style-textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.style-textarea:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.style-actions {
  display: flex;
  gap: 8px;
}

/* Buttons */
.btn {
  height: 36px;
  padding: 0 20px;
  border: none;
  border-radius: var(--radius);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-primary {
  background: var(--accent);
  color: var(--paper, #f6f1e6);
  font-family: var(--font-serif);
  letter-spacing: 0.05em;
}

.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--bg-tertiary);
  color: var(--text-secondary);
  border: 1px solid var(--border);
}

.btn-secondary:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

/* Bottom Actions */
.bottom-actions {
  display: flex;
  gap: 8px;
  justify-content: center;
  padding: 12px 0 32px;
}

/* Toast */
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 24px;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  font-size: 13px;
  z-index: 9999;
  animation: toast-in 0.2s;
}

.toast.success {
  background: var(--success);
  color: var(--paper, #f6f1e6);
}

.toast.error {
  background: var(--danger);
  color: var(--paper, #f6f1e6);
}

@keyframes toast-in {
  from { opacity: 0; transform: translateX(-50%) translateY(10px); }
  to { opacity: 1; transform: translateX(-50%) translateY(0); }
}

.toast-enter-active, .toast-leave-active {
  transition: opacity 0.2s;
}

.toast-enter-from, .toast-leave-to {
  opacity: 0;
}
</style>
