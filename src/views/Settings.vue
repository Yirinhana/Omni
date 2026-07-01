<template>
  <div class="settings">
    <h2>系统设置</h2>
    <div class="settings-form">
      <div class="form-group">
        <label>SiliconFlow API Key</label>
        <input type="password" v-model="apiKeys.siliconflow" placeholder="sk-..." />
      </div>
      <div class="form-group">
        <label>作者笔名（番茄投稿用）</label>
        <input type="text" v-model="authorName" placeholder="你的笔名" />
      </div>
      <div class="form-group">
        <label>LLM 模式</label>
        <input value="直连 MiniMax/DeepSeek API（无 Gateway）" readonly />
      </div>
      <div class="form-group">
        <label>API Token 预算上限</label>
        <input type="number" v-model.number="apiBudget" min="0" step="100000" />
        <span class="hint">到达上限后仍可继续，但会在控制台告警</span>
      </div>
      <div class="form-group">
        <label>单价（元 / 1K tokens）</label>
        <div class="price-row">
          <div>
            <span>输入</span>
            <input type="number" v-model.number="promptPrice" min="0" step="0.0001" />
          </div>
          <div>
            <span>输出</span>
            <input type="number" v-model.number="completionPrice" min="0" step="0.0001" />
          </div>
        </div>
        <span class="hint">默认按 SiliconFlow DeepSeek-V3：输入 0.0012 / 输出 0.006</span>
      </div>
      <div class="form-group">
        <label>预算告警阈值（已用比例 ≥ 此值时告警）</label>
        <input type="number" v-model.number="alertRatio" min="0" max="1" step="0.05" />
      </div>
      <div class="form-group">
        <label>单章硬预算 · Token 上限</label>
        <input type="number" v-model.number="perChapterTokenLimit" min="0" step="1000" />
        <span class="hint">超过此值时该章会自动暂停并进入人工介入。0 = 不限制。</span>
      </div>
      <div class="form-group">
        <label>单章硬预算 · 成本上限（元）</label>
        <input type="number" v-model.number="perChapterCostLimit" min="0" step="0.01" />
        <span class="hint">推荐按"单章目标字数 × 单价 × 3~5 倍"设置，留足修订预算。0 = 不限制。</span>
      </div>
      <button @click="saveSettings">保存</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useProjectStore } from '@/stores/project'

const projectStore = useProjectStore()

const apiKeys = ref({
  siliconflow: localStorage.getItem('siliconflow_key') || ''
})

const authorName = ref(projectStore.authorName)

const apiBudget = ref(projectStore.apiUsage.budget)
const promptPrice = ref(projectStore.apiUsage.promptPrice)
const completionPrice = ref(projectStore.apiUsage.completionPrice)
const alertRatio = ref(projectStore.budgetAlertRatio)
const perChapterTokenLimit = ref(projectStore.perChapterTokenLimit)
const perChapterCostLimit = ref(projectStore.perChapterCostLimit)

onMounted(() => {
  authorName.value = projectStore.authorName
  apiBudget.value = projectStore.apiUsage.budget
  promptPrice.value = projectStore.apiUsage.promptPrice
  completionPrice.value = projectStore.apiUsage.completionPrice
  alertRatio.value = projectStore.budgetAlertRatio
  perChapterTokenLimit.value = projectStore.perChapterTokenLimit
  perChapterCostLimit.value = projectStore.perChapterCostLimit
})

function saveSettings() {
  localStorage.setItem('siliconflow_key', apiKeys.value.siliconflow)
  projectStore.setAuthorName(authorName.value)
  projectStore.setBudget(Math.max(0, apiBudget.value))
  projectStore.setPrices(promptPrice.value, completionPrice.value)
  projectStore.setBudgetAlertRatio(alertRatio.value)
  projectStore.setPerChapterTokenLimit(perChapterTokenLimit.value)
  projectStore.setPerChapterCostLimit(perChapterCostLimit.value)
  alert('设置已保存')
}
</script>

<style scoped>
.settings {
  max-width: 600px;
  margin: 0 auto;
}

.settings-form {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 24px;
  margin-top: 20px;
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  font-size: 13px;
  color: var(--text);
  margin-bottom: 8px;
}

.form-group input {
  width: 100%;
  padding: 10px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
}

.form-group .hint {
  display: block;
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 6px;
}

.price-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.price-row div span {
  display: block;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 4px;
}

button {
  padding: 10px 20px;
  background: var(--accent);
  border: none;
  border-radius: var(--radius);
  color: white;
  cursor: pointer;
}
</style>
