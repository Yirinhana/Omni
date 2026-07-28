<template>
  <div class="settings">
    <h2>系统设置</h2>
    <div class="settings-form">
      <div class="form-group">
        <label>SiliconFlow API Key</label>
        <input type="password" v-model="apiKeys.siliconflow" placeholder="sk-..." />
        <span class="hint">保存在浏览器 localStorage，仅前端使用</span>
      </div>

      <div class="form-group">
        <label>
          MiniMax API Key
          <span v-if="hasMinimax" class="key-tag stored">已存于凭据管理器</span>
          <span v-else class="key-tag missing">未存</span>
        </label>
        <div class="key-row">
          <input type="password" v-model="minimaxKey" :placeholder="hasMinimax ? '留空＝不改动（要换就直接粘新的）' : '粘贴你的 MiniMax key'" />
          <button v-if="hasMinimax" class="key-delete" @click="removeKey('minimax')">删除</button>
        </div>
        <span class="hint">保存到 Windows 凭据管理器（用户 = omni-factory / minimax_api_key），比 api_keys.json 明文安全。修改后需重启应用。</span>
      </div>

      <div class="form-group">
        <label>
          DeepSeek API Key
          <span v-if="hasDeepseek" class="key-tag stored">已存于凭据管理器</span>
          <span v-else class="key-tag missing">未存</span>
        </label>
        <div class="key-row">
          <input type="password" v-model="deepseekKey" :placeholder="hasDeepseek ? '留空＝不改动（要换就直接粘新的）' : '粘贴你的 DeepSeek key'" />
          <button v-if="hasDeepseek" class="key-delete" @click="removeKey('deepseek')">删除</button>
        </div>
        <span class="hint">同上，凭据用户 = omni-factory / deepseek_api_key。</span>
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
      <div class="form-actions">
        <button @click="saveSettings">保存</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, type Ref } from 'vue'
import { useProjectStore } from '@/stores/project'
import { hasStoredApiKey, storeApiKey } from '@/api/ipc'
import { planApiKeyChange } from '@/utils/apiKeyIntent'

const projectStore = useProjectStore()

const apiKeys = ref({
  siliconflow: localStorage.getItem('siliconflow_key') || ''
})

const minimaxKey = ref('')
const deepseekKey = ref('')
const hasMinimax = ref(false)
const hasDeepseek = ref(false)

const authorName = ref(projectStore.authorName)

const apiBudget = ref(projectStore.apiUsage.budget)
const promptPrice = ref(projectStore.apiUsage.promptPrice)
const completionPrice = ref(projectStore.apiUsage.completionPrice)
const alertRatio = ref(projectStore.budgetAlertRatio)
const perChapterTokenLimit = ref(projectStore.perChapterTokenLimit)
const perChapterCostLimit = ref(projectStore.perChapterCostLimit)

onMounted(async () => {
  authorName.value = projectStore.authorName
  apiBudget.value = projectStore.apiUsage.budget
  promptPrice.value = projectStore.apiUsage.promptPrice
  completionPrice.value = projectStore.apiUsage.completionPrice
  alertRatio.value = projectStore.budgetAlertRatio
  perChapterTokenLimit.value = projectStore.perChapterTokenLimit
  perChapterCostLimit.value = projectStore.perChapterCostLimit
  await refreshStoredKeyStatus()
})

async function refreshStoredKeyStatus() {
  try {
    hasMinimax.value = await hasStoredApiKey('minimax')
    hasDeepseek.value = await hasStoredApiKey('deepseek')
  } catch (e) {
    console.warn('[Settings] 无法查询凭据管理器状态', e)
    hasMinimax.value = false
    hasDeepseek.value = false
  }
}

async function applyKeySave(
  provider: 'minimax' | 'deepseek',
  field: Ref<string>,
  stored: Ref<boolean>,
  label: string,
  notices: string[]
) {
  const plan = planApiKeyChange({ input: field.value, hasStored: stored.value, intent: 'save' })
  if (plan.action !== 'write') return
  try {
    await storeApiKey(provider, plan.value!)
    stored.value = true
    field.value = ''
    notices.push(label + ' key 已存入凭据管理器')
  } catch (e) {
    notices.push(label + ' key 保存失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

/** 删除是独立动作且要明确确认——不能靠"清空输入框再保存"这种隐式手势。 */
async function removeKey(provider: 'minimax' | 'deepseek') {
  const label = provider === 'minimax' ? 'MiniMax' : 'DeepSeek'
  const stored = provider === 'minimax' ? hasMinimax : hasDeepseek
  const plan = planApiKeyChange({ input: '', hasStored: stored.value, intent: 'delete' })
  if (plan.action !== 'delete') { alert(plan.reason || '无事可删'); return }
  if (!window.confirm('确定从凭据管理器删除 ' + label + ' API Key？删除后需要重新粘贴才能继续调用该供应商。')) return
  try {
    await storeApiKey(provider, '')
    stored.value = false
    alert(label + ' key 已从凭据管理器删除。修改后需重启应用生效。')
  } catch (e) {
    alert(label + ' key 删除失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

async function saveSettings() {
  localStorage.setItem('siliconflow_key', apiKeys.value.siliconflow)
  projectStore.setAuthorName(authorName.value)
  projectStore.setBudget(Math.max(0, apiBudget.value))
  projectStore.setPrices(promptPrice.value, completionPrice.value)
  projectStore.setBudgetAlertRatio(alertRatio.value)
  projectStore.setPerChapterTokenLimit(perChapterTokenLimit.value)
  projectStore.setPerChapterCostLimit(perChapterCostLimit.value)

  const notices: string[] = []
  // ★ 保存只写入、绝不删除（2026-07-28 审计 P1）：
  // 原来是「输入框有内容 || 已存过」就调 storeApiKey(输入框内容)，而 Rust 侧把空字符串
  // 解释为删除——只改预算点一下保存，key 就没了。留空只意味着"这次不改它"。
  await applyKeySave('minimax', minimaxKey, hasMinimax, 'MiniMax', notices)
  await applyKeySave('deepseek', deepseekKey, hasDeepseek, 'DeepSeek', notices)
  await refreshStoredKeyStatus()

  const restartHint = notices.length > 0 ? '\n\nAPI key 变更需重启应用后生效。' : ''
  alert('设置已保存' + (notices.length > 0 ? '\n\n' + notices.join('\n') : '') + restartHint)
}
</script>

<style scoped>
.settings {
  max-width: 600px;
  margin: 0 auto;
  padding: 20px 24px 40px;
  height: 100%;
  overflow-y: auto;
  box-sizing: border-box;
}

.settings-form {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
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

.form-actions {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
}

button {
  height: 40px;
  padding: 0 24px;
  background: var(--accent);
  border: none;
  border-radius: var(--radius);
  color: var(--paper, #f6f1e6);
  cursor: pointer;
  font-family: var(--font-serif);
  transition: background 0.15s;
}

button:hover {
  background: var(--accent-hover);
}

/* 密钥行：输入框 + 独立删除按钮。删除必须是明确动作，不能靠"清空再保存"的隐式手势 */
.key-row { display: flex; gap: 8px; align-items: center; }
.key-row input { flex: 1; }
.key-delete {
  flex-shrink: 0;
  padding: 6px 14px;
  background: transparent;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  color: var(--ink-soft);
  font-family: var(--font-sans);
  font-size: 13px;
  cursor: pointer;
}
.key-delete:hover { border-color: var(--danger); color: var(--danger); }

.key-tag {
  display: inline-block;
  margin-left: 8px;
  padding: 0 8px;
  font-size: 10px;
  font-family: var(--font-mono);
  border-radius: var(--radius);
  border: 1px solid;
}
.key-tag.stored { color: var(--success); border-color: var(--success); }
.key-tag.missing { color: var(--text-muted); border-color: var(--border); }
</style>
