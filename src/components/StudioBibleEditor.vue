<template>
  <section class="bible-editor">
    <div class="bible-head">
      <div>
        <h2>设定圣经</h2>
        <p class="bible-sub">
          跨工厂共享的核心设定。写在这里的条目会被所有工厂读取。
          共 {{ totalEntries }} 条 · {{ savedHint }}
        </p>
      </div>
      <div class="bible-actions">
        <button
          v-if="hasUndoSnapshot"
          class="btn-warn"
          @click="undoLastSave"
          :disabled="loading"
          :title="undoTooltip"
        >撤销上次保存</button>
        <button class="btn-ghost" @click="reload" :disabled="loading">重新加载</button>
        <button class="btn-primary" @click="save" :disabled="loading">保存</button>
      </div>
    </div>

    <nav class="bible-tabs">
      <button
        v-for="section in sections"
        :key="section.key"
        :class="['bible-tab', { active: currentSection === section.key }]"
        @click="currentSection = section.key"
      >
        {{ section.label }} <span class="bible-tab-count">{{ bible[section.key].length }}</span>
      </button>
    </nav>

    <p class="bible-hint">{{ currentSectionHint }}</p>

    <div class="bible-entries">
      <div v-for="(entry, idx) in currentEntries" :key="entry.id" class="bible-entry">
        <div class="bible-entry-head">
          <input
            v-model="entry.name"
            class="bible-entry-name"
            :placeholder="`${currentSectionLabel}名称`"
          />
          <input
            v-model="tagInput[entry.id]"
            class="bible-entry-tags"
            placeholder="标签（用逗号或空格分隔）"
            @change="commitTags(entry)"
          />
          <button class="bible-entry-del" @click="removeEntry(idx)" title="删除此条目">删</button>
        </div>
        <textarea
          v-model="entry.content"
          class="bible-entry-content"
          :placeholder="`详细描述这条${currentSectionLabel}`"
          rows="4"
        />
      </div>
      <p v-if="currentEntries.length === 0" class="bible-empty">
        还没有 {{ currentSectionLabel }} 条目。点下方按钮新增。
      </p>
      <button class="btn-add" @click="addEntry">+ 新增{{ currentSectionLabel }}</button>
    </div>

    <p v-if="status" :class="['bible-status', statusKind]">{{ status }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import {
  createDefaultStudioBible,
  normalizeStudioBible,
  countStudioBibleEntries,
  STUDIO_BIBLE_SECTIONS,
  type StudioBible,
  type StudioBibleEntry,
  type StudioBibleSection
} from '@/utils/novelStudioArchitecture'
import { readSharedFile, writeSharedFile } from '@/api/ipc'

const BIBLE_FILENAME = 'studio_bible.json'

const bible = ref<StudioBible>(createDefaultStudioBible())
const loading = ref(false)
const currentSection = ref<StudioBibleSection>('worldRules')
const tagInput = ref<Record<string, string>>({})
const status = ref('')
const statusKind = ref<'info' | 'success' | 'error'>('info')

// ★ 上一版 bible 快照：每次 save() 前存起来，用户可一键 undo 回到保存前的样子。
//   只保留一层，够覆盖"手滑删掉一条 → 立刻撤销"的场景。
const previousBible = ref<StudioBible | null>(null)
const previousBibleSavedAt = ref<string>('')

const hasUndoSnapshot = computed(() => previousBible.value !== null)
const undoTooltip = computed(() =>
  previousBibleSavedAt.value ? `回滚到 ${formatTime(previousBibleSavedAt.value)} 的版本` : '回滚到上次保存前'
)

const sections = STUDIO_BIBLE_SECTIONS

const currentEntries = computed(() => bible.value[currentSection.value])
const currentSectionHint = computed(() =>
  sections.find(s => s.key === currentSection.value)?.hint ?? ''
)
const currentSectionLabel = computed(() =>
  sections.find(s => s.key === currentSection.value)?.label ?? ''
)
const totalEntries = computed(() => countStudioBibleEntries(bible.value))
const savedHint = computed(() =>
  bible.value.updatedAt ? `上次保存 ${formatTime(bible.value.updatedAt)}` : '尚未保存'
)

function formatTime(iso: string): string {
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('zh-CN', { hour12: false })
  } catch { return iso }
}

function refreshTagInputs() {
  tagInput.value = {}
  for (const section of sections) {
    for (const entry of bible.value[section.key]) {
      tagInput.value[entry.id] = (entry.tags ?? []).join('，')
    }
  }
}

function commitTags(entry: StudioBibleEntry) {
  const raw = tagInput.value[entry.id] ?? ''
  entry.tags = raw.split(/[，,\s]+/).map(s => s.trim()).filter(Boolean)
}

function addEntry() {
  const entry: StudioBibleEntry = {
    id: crypto.randomUUID(),
    name: '',
    content: '',
    tags: []
  }
  bible.value[currentSection.value].push(entry)
  tagInput.value[entry.id] = ''
}

function removeEntry(idx: number) {
  const entry = bible.value[currentSection.value][idx]
  if (!entry) return
  if (entry.content?.trim() && !confirm(`删除《${entry.name || '未命名'}》？此操作不可撤销（除非重新加载磁盘）。`)) return
  bible.value[currentSection.value].splice(idx, 1)
  delete tagInput.value[entry.id]
}

async function reload() {
  loading.value = true
  status.value = ''
  try {
    const raw = await readSharedFile(BIBLE_FILENAME)
    if (raw && raw.trim() && raw.trim() !== '{}') {
      bible.value = normalizeStudioBible(JSON.parse(raw))
      setStatus('已从磁盘加载', 'info')
    } else {
      bible.value = createDefaultStudioBible()
      setStatus('尚无 studio_bible.json，从空模板开始', 'info')
    }
  } catch (e) {
    // 首次使用文件不存在是正常的
    bible.value = createDefaultStudioBible()
    setStatus('尚无 studio_bible.json，从空模板开始', 'info')
  } finally {
    refreshTagInputs()
    loading.value = false
  }
}

async function save() {
  loading.value = true
  try {
    // 保存前把 tag 输入回写
    for (const section of sections) {
      for (const entry of bible.value[section.key]) {
        commitTags(entry)
        entry.updatedAt = entry.updatedAt || new Date().toISOString()
      }
    }
    // ★ 先尝试读盘上一份，作为 undo 快照；读不到就跳过
    try {
      const raw = await readSharedFile(BIBLE_FILENAME)
      if (raw && raw.trim() && raw.trim() !== '{}') {
        previousBible.value = normalizeStudioBible(JSON.parse(raw))
        previousBibleSavedAt.value = previousBible.value.updatedAt || new Date().toISOString()
      }
    } catch { /* 首次保存无历史，正常 */ }

    bible.value.updatedAt = new Date().toISOString()
    await writeSharedFile(BIBLE_FILENAME, JSON.stringify(bible.value, null, 2))
    setStatus('已保存到 studio_bible.json（可撤销）', 'success')
  } catch (e) {
    setStatus('保存失败：' + (e instanceof Error ? e.message : String(e)), 'error')
  } finally {
    loading.value = false
  }
}

async function undoLastSave() {
  const snapshot = previousBible.value
  if (!snapshot) return
  if (!confirm(`回滚到上次保存前的版本？当前编辑中的改动会被丢弃（保存前的磁盘状态会写回）。`)) return
  loading.value = true
  try {
    bible.value = snapshot
    await writeSharedFile(BIBLE_FILENAME, JSON.stringify(bible.value, null, 2))
    previousBible.value = null
    previousBibleSavedAt.value = ''
    refreshTagInputs()
    setStatus('已撤销上次保存', 'success')
  } catch (e) {
    setStatus('撤销失败：' + (e instanceof Error ? e.message : String(e)), 'error')
  } finally {
    loading.value = false
  }
}

function setStatus(msg: string, kind: typeof statusKind.value) {
  status.value = msg
  statusKind.value = kind
  if (kind === 'success') {
    setTimeout(() => { if (status.value === msg) status.value = '' }, 3000)
  }
}

// 组件挂载即读盘
onMounted(reload)

// 新条目加进来后确保 tagInput 有对应键
watch(bible, refreshTagInputs, { deep: false })
</script>

<style scoped>
.bible-editor {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
  margin-top: 20px;
}

.bible-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
}
.bible-head h2 { margin: 0 0 4px; font-size: 16px; font-family: var(--font-serif); letter-spacing: 0.05em; }
.bible-sub { color: var(--text-muted); font-size: 12px; margin: 0; }
.bible-actions { display: flex; gap: 8px; }

.btn-ghost, .btn-primary, .btn-warn {
  padding: 5px 14px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 12px;
  border-radius: var(--radius);
  cursor: pointer;
  letter-spacing: 0.05em;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.btn-ghost:hover { color: var(--accent); border-color: var(--accent); }
.btn-primary { border-color: var(--accent); color: var(--paper, #f6f1e6); background: var(--accent); }
.btn-primary:hover { background: var(--accent-hover); }
.btn-warn { color: var(--warning); border-color: var(--warning); }
.btn-warn:hover { background: color-mix(in srgb, var(--warning) 12%, transparent); }
.btn-ghost:disabled, .btn-primary:disabled, .btn-warn:disabled { opacity: 0.5; cursor: not-allowed; }

.bible-tabs {
  display: flex;
  gap: 0;
  border-bottom: 1px solid var(--border);
  margin-bottom: 8px;
  overflow-x: auto;
}
.bible-tab {
  background: transparent;
  border: none;
  padding: 6px 14px;
  color: var(--text-muted);
  font-family: var(--font-serif);
  font-size: 13px;
  cursor: pointer;
  letter-spacing: 0.05em;
  border-bottom: 2px solid transparent;
  white-space: nowrap;
}
.bible-tab:hover { color: var(--text); }
.bible-tab.active { color: var(--accent); border-bottom-color: var(--accent); }
.bible-tab-count {
  display: inline-block;
  min-width: 18px;
  padding: 0 5px;
  margin-left: 4px;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  background: var(--bg-tertiary);
  border-radius: var(--radius);
}
.bible-tab.active .bible-tab-count { color: var(--accent); }

.bible-hint {
  font-size: 12px;
  color: var(--text-muted);
  margin: 4px 0 12px;
}

.bible-entries {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bible-entry {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
}
.bible-entry-head {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(180px, 2fr) auto;
  gap: 8px;
  margin-bottom: 8px;
}
.bible-entry-name, .bible-entry-tags {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 5px 8px;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
}
.bible-entry-name:focus, .bible-entry-tags:focus {
  outline: none;
  border-color: var(--accent);
}
.bible-entry-del {
  padding: 0 12px;
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-muted);
  border-radius: var(--radius);
  cursor: pointer;
  font-family: var(--font-serif);
  font-size: 12px;
}
.bible-entry-del:hover { color: var(--danger); border-color: var(--danger); }
.bible-entry-content {
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  min-height: 80px;
}
.bible-entry-content:focus { outline: none; border-color: var(--accent); }

.bible-empty {
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
  padding: 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  margin: 0;
}

.btn-add {
  align-self: flex-start;
  padding: 6px 14px;
  border: 1px dashed var(--border);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-serif);
  font-size: 12px;
  border-radius: var(--radius);
  cursor: pointer;
}
.btn-add:hover { color: var(--accent); border-color: var(--accent); border-style: solid; }

.bible-status {
  margin: 12px 0 0;
  padding: 6px 10px;
  font-size: 12px;
  border-radius: var(--radius);
  font-family: var(--font-serif);
}
.bible-status.info { color: var(--text-muted); background: var(--bg-tertiary); }
.bible-status.success { color: var(--success); border: 1px solid var(--success); background: color-mix(in srgb, var(--success) 8%, transparent); }
.bible-status.error { color: var(--danger); border: 1px solid var(--danger); background: color-mix(in srgb, var(--danger) 8%, transparent); }
</style>
