<template>
  <div class="side-story-panel">
    <div class="panel-header">
      <h3>番外</h3>
      <span v-if="progress" class="ss-progress" :class="{ error: progressIsError }">{{ progress }}</span>
    </div>

    <div v-if="!bookId" class="empty-hint">尚未开书，暂无法生成番外</div>
    <template v-else>
      <div v-if="disabledReason" class="ss-hint">{{ disabledReason }}</div>

      <div class="ss-kind-row">
        <label class="ss-radio">
          <input type="radio" value="fill" v-model="kind" :disabled="generating" />
          番外补白
        </label>
        <label class="ss-radio">
          <input type="radio" value="ifline" v-model="kind" :disabled="generating" />
          if 线
        </label>
      </div>

      <div class="ss-actions-row">
        <button
          class="btn-console"
          @click="onPropose"
          :disabled="!canAct"
          :title="disabledReason || '让主编发散三个互斥方向'"
        >
          发散候选
        </button>
      </div>

      <div v-if="candidates" class="ss-candidates">
        <div
          v-for="(c, i) in candidates.candidates"
          :key="i"
          class="ss-candidate-card"
          :class="{ recommended: i === candidates.recommended }"
        >
          <div class="ss-candidate-head">
            <span class="ss-candidate-name">{{ c.name }}</span>
            <span v-if="i === candidates.recommended" class="ss-badge">推荐</span>
          </div>
          <p class="ss-candidate-line">{{ c.premise }}</p>
          <p v-if="c.hook" class="ss-candidate-line ss-candidate-sub">看点：{{ c.hook }}</p>
          <p v-if="c.readerFeel" class="ss-candidate-line ss-candidate-sub">读感：{{ c.readerFeel }}</p>
          <button
            class="btn-console primary ss-pick-btn"
            @click="onPickCandidate(c)"
            :disabled="!canAct"
            :title="disabledReason"
          >
            选它
          </button>
        </div>
      </div>

      <div class="ss-custom-row">
        <input
          type="text"
          class="ss-custom-input"
          v-model="customDirection"
          placeholder="或自己写一句方向"
          :disabled="generating"
        />
        <button
          class="btn-console primary"
          @click="onWriteCustom"
          :disabled="!canWriteCustom"
          :title="disabledReason || (customDirection.trim() ? '' : '先写一句方向')"
        >
          写番外
        </button>
      </div>

      <div class="ss-list">
        <div class="panel-header ss-list-header">
          <h4>已生成</h4>
          <span class="panel-count">{{ sideStories.length }}</span>
        </div>
        <div v-if="sideStories.length === 0" class="empty-hint">暂无番外</div>
        <div v-for="entry in sideStories" :key="entry.id" class="ss-entry">
          <div class="ss-entry-row">
            <span class="ss-entry-title">{{ entry.title }}（{{ kindLabel(entry.kind) }}）</span>
            <span class="ss-entry-meta">{{ entry.chapterCount }}章 · {{ formatWords(entry.totalWords) }}</span>
            <!-- 校雠抓到问题却不呈现等于没抓：高危条数与"未能核验"都要在列表上看得见 -->
            <span v-if="entry.highIssueCount" class="ss-tag danger">高危 {{ entry.highIssueCount }}</span>
            <span v-if="entry.unverifiedChapters" class="ss-tag warn">未能核验 {{ entry.unverifiedChapters }} 章</span>
            <button class="ss-link-btn" @click="toggleView(entry)">{{ expandedId === entry.id ? '收起' : '看' }}</button>
            <button class="ss-link-btn" @click="openExportDialog(entry)">导出</button>
          </div>
          <div v-if="expandedId === entry.id" class="ss-entry-body">
            <div v-if="loadingView" class="empty-hint">读取中…</div>
            <template v-else-if="viewingStory">
              <div class="ss-audit-block">
                <div class="ss-audit-head">
                  校雠：{{ auditSummary.verified }}/{{ auditSummary.chapters }} 章已核验<template
                    v-if="auditSummary.unverified"
                  >，{{ auditSummary.unverified }} 章未能核验</template>
                </div>
                <div v-for="a in viewingStory.consistencyAudits || []" :key="a.chapterIndex" class="ss-audit-row">
                  <span class="ss-audit-idx">第{{ a.chapterIndex }}章</span>
                  <span v-if="a.status === 'unverified'" class="ss-tag warn">未能核验</span>
                  <span v-else-if="!a.issues.length" class="ss-tag ok">无矛盾</span>
                  <span v-if="a.status === 'unverified' && a.note" class="ss-audit-note">{{ a.note }}</span>
                  <ul v-if="a.issues.length" class="ss-issue-list">
                    <li v-for="(issue, ii) in a.issues" :key="ii" :class="`sev-${issue.severity}`">
                      <span class="ss-sev">{{ severityLabel(issue.severity) }}</span>
                      {{ issue.problem }}
                      <span class="ss-quote">番外：{{ issue.quoteA }}</span>
                      <span class="ss-quote">正文：{{ issue.quoteB }}</span>
                    </li>
                  </ul>
                </div>
              </div>
              <div v-for="ch in viewingStory.chapters" :key="ch.index" class="ss-chapter">
                <h5>{{ ch.title }}</h5>
                <p v-for="(para, pi) in splitParagraphs(ch.content)" :key="pi">{{ para }}</p>
              </div>
            </template>
            <div v-else class="empty-hint">正文读取失败</div>
          </div>
        </div>
      </div>
    </template>

    <!-- 导出三选一 -->
    <div v-if="exportTarget" class="omni-modal-overlay" @click.self="closeExportDialog">
      <div class="omni-modal-panel ss-export-panel">
        <div class="omni-modal-header">
          <h3>导出「{{ exportTarget.title }}」</h3>
          <button class="omni-modal-close" @click="closeExportDialog">×</button>
        </div>
        <div class="omni-modal-body">
          <button class="btn-console ss-export-choice" :disabled="exporting" @click="doExport('main')">仅正文</button>
          <button class="btn-console ss-export-choice" :disabled="exporting" @click="doExport('side')">仅番外</button>
          <button class="btn-console primary ss-export-choice" :disabled="exporting" @click="doExport('both')">正文＋番外</button>
          <div v-if="exportMessage" class="ss-hint">{{ exportMessage }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useSideStory, type PersistedSideStory } from '@/composables/useSideStory'
import { useAutoNovel, currentBookLibraryId } from '@/composables/useAutoNovel'
import { readSharedFile, exportTextFile } from '@/api/ipc'
import {
  buildExportBook,
  summarizeSideStoryAudits,
  type SideStoryCandidate,
  type SideStoryExportScope,
  type SideStoryIndexEntry,
  type SideStoryKind
} from '@/utils/sideStory'
import type { ConsistencyIssueSeverity } from '@/utils/consistencyAuditResult'
import { formatBookForPlatform, type ExportChapter } from '@/utils/platformExport'

const { candidates, generating, progress, proposeCandidates, writeSideStory, loadSideStories, loadSideStory } = useSideStory()
const { state: autoState } = useAutoNovel()

const kind = ref<SideStoryKind>('fill')
const customDirection = ref('')
const sideStories = ref<SideStoryIndexEntry[]>([])
const expandedId = ref<string | null>(null)
const viewingStory = ref<PersistedSideStory | null>(null)
const loadingView = ref(false)
const exportTarget = ref<SideStoryIndexEntry | null>(null)
const exportMessage = ref('')
const exporting = ref(false)

const bookId = computed(() => currentBookLibraryId())
const bookCompleted = computed(() => autoState.value.phase === 'completed')
const progressIsError = computed(() => /失败|放弃/.test(progress.value))

// 按钮可点状态必须与它真能不能办事一致——未完本 / 生成中都要禁用，
// 不能出现"看着能点，点了却什么都不发生"的死按钮（v55「确认发车」的教训）。
const disabledReason = computed(() => {
  if (!bookId.value) return '尚未开书'
  if (!bookCompleted.value) return '此书尚未完本，暂不能生成番外'
  if (generating.value) return '正在生成中，请稍候'
  return ''
})
const canAct = computed(() => !disabledReason.value)
const canWriteCustom = computed(() => canAct.value && customDirection.value.trim().length > 0)

function kindLabel(k: SideStoryKind): string {
  return k === 'fill' ? '补白' : 'if 线'
}

const auditSummary = computed(() => summarizeSideStoryAudits(viewingStory.value?.consistencyAudits || []))

function severityLabel(s: ConsistencyIssueSeverity): string {
  return s === 'high' ? '高危' : s === 'medium' ? '中' : '低'
}

function formatWords(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}千字` : `${n}字`
}

function splitParagraphs(content: string): string[] {
  return content.split(/\n+/).map(s => s.trim()).filter(Boolean)
}

async function refreshList() {
  sideStories.value = await loadSideStories()
}

onMounted(refreshList)

async function onPropose() {
  if (!canAct.value) return
  await proposeCandidates(kind.value)
}

async function onPickCandidate(c: SideStoryCandidate) {
  if (!canAct.value) return
  // direction 留完整描述给 prompt 用，title 单独取候选自己的 name——
  // 否则书架与导出前缀会变成「番外·老铁的工牌：十年前他从…（他选择了沉默）」一长串
  const direction = c.hook ? `${c.name}：${c.premise}（${c.hook}）` : `${c.name}：${c.premise}`
  const result = await writeSideStory(kind.value, direction, { title: c.name })
  if (result) {
    candidates.value = null
    await refreshList()
  }
}

async function onWriteCustom() {
  if (!canWriteCustom.value) return
  const direction = customDirection.value.trim()
  const result = await writeSideStory(kind.value, direction)
  if (result) {
    customDirection.value = ''
    candidates.value = null
    await refreshList()
  }
}

async function toggleView(entry: SideStoryIndexEntry) {
  if (expandedId.value === entry.id) {
    expandedId.value = null
    viewingStory.value = null
    return
  }
  expandedId.value = entry.id
  viewingStory.value = null
  loadingView.value = true
  try {
    viewingStory.value = await loadSideStory(entry.id)
  } finally {
    loadingView.value = false
  }
}

function openExportDialog(entry: SideStoryIndexEntry) {
  exportTarget.value = entry
  exportMessage.value = ''
}

function closeExportDialog() {
  if (exporting.value) return
  exportTarget.value = null
}

async function loadMainBook(id2: string): Promise<{ title: string; chapters: ExportChapter[] } | null> {
  try {
    const raw = await readSharedFile(`books/${id2}/publishing_state.json`)
    const parsed = JSON.parse(raw)
    const title = String(parsed?.outlineDataSnapshot?.title || '未命名')
    const chapters: ExportChapter[] = Array.isArray(parsed?.chapters)
      ? parsed.chapters
          .map((c: any) => ({ title: String(c?.title || ''), content: String(c?.content || '') }))
          .filter((c: ExportChapter) => c.content)
      : []
    return { title, chapters }
  } catch {
    return null
  }
}

async function doExport(scope: SideStoryExportScope) {
  const entry = exportTarget.value
  const id2 = bookId.value
  if (!entry || !id2 || exporting.value) return
  exporting.value = true
  exportMessage.value = '导出中…'
  try {
    const [full, mainBook] = await Promise.all([loadSideStory(entry.id), loadMainBook(id2)])
    if (!full) { exportMessage.value = '番外正文读取失败'; return }
    if (!mainBook) { exportMessage.value = '正文读取失败'; return }
    const book = buildExportBook(mainBook, [full], scope)
    const text = formatBookForPlatform(book, 'general')
    const suffix = scope === 'main' ? '正文' : scope === 'side' ? '番外' : '正文+番外'
    const path = await exportTextFile(`《${book.title}》-${entry.title}-${suffix}.txt`, text)
    exportMessage.value = `已导出到：${path}`
  } catch (error) {
    exportMessage.value = `导出失败：${error instanceof Error ? error.message : String(error)}`
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped>
@import '@/components/modal.css';

/* 这些类名与 RefineryControl.vue 里的同名类同源，但 scoped 样式不跨组件生效，
   这里必须各自定义一份——不能指望"同名类"隔着组件边界自动继承样式。 */
.btn-console {
  height: 32px; padding: 0 14px; border-radius: var(--radius); font-size: 12px;
  border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text);
  cursor: pointer; transition: background 0.15s, border-color 0.15s;
}
.btn-console:hover:not(:disabled) { background: var(--surface); border-color: var(--border-strong); }
.btn-console:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-console.primary { background: var(--accent); color: var(--paper); border-color: var(--accent); }
.empty-hint { padding: 10px 0; color: var(--text-muted); font-size: 12px; }
.panel-count { font-size: 11px; color: var(--text-muted); }

.side-story-panel {
  border-top: 1px solid var(--border);
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex-shrink: 0;
}
.side-story-panel .panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0 6px;
  border-bottom: 1px solid var(--border);
}
.side-story-panel .panel-header h3,
.side-story-panel .panel-header h4 {
  font-size: 13px;
  font-weight: 600;
}
.ss-progress { font-size: 11px; color: var(--text-muted); }
.ss-progress.error { color: var(--danger); }

.ss-hint {
  font-size: 12px;
  color: var(--warning);
  background: color-mix(in srgb, var(--warning) 10%, transparent);
  border: 1px solid var(--warning);
  border-radius: var(--radius);
  padding: 6px 10px;
}

.ss-kind-row { display: flex; gap: 16px; }
.ss-radio { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text); cursor: pointer; }
.ss-radio input:disabled { cursor: not-allowed; }

.ss-actions-row { display: flex; gap: 8px; }

.ss-candidates { display: flex; flex-wrap: wrap; gap: 10px; }
.ss-candidate-card {
  flex: 1 1 220px;
  min-width: 200px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--bg-tertiary);
}
.ss-candidate-card.recommended { border-color: var(--accent); }
.ss-candidate-head { display: flex; align-items: center; justify-content: space-between; }
.ss-candidate-name { font-weight: 600; font-size: 13px; color: var(--text); }
.ss-badge {
  font-size: 10px;
  color: var(--accent);
  border: 1px solid var(--accent);
  border-radius: var(--radius-full);
  padding: 1px 6px;
}
.ss-candidate-line { font-size: 12px; color: var(--text-secondary); line-height: 1.5; }
.ss-candidate-sub { color: var(--text-muted); }
.ss-pick-btn { align-self: flex-end; margin-top: 4px; }

.ss-custom-row { display: flex; gap: 8px; }
.ss-custom-input {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: 12px;
}
.ss-custom-input:disabled { opacity: 0.5; cursor: not-allowed; }

.ss-list { display: flex; flex-direction: column; gap: 6px; }
.ss-list-header { border-bottom: none; padding-bottom: 0; }
.ss-entry {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 10px;
}
.ss-entry-row { display: flex; align-items: center; gap: 10px; font-size: 12px; }
.ss-entry-title { font-weight: 600; color: var(--text); }
.ss-entry-meta { color: var(--text-muted); flex: 1; }
.ss-link-btn {
  background: none;
  border: none;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
  padding: 0;
}
.ss-link-btn:hover { color: var(--accent-hover); }
.ss-entry-body {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  max-height: 320px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.8;
  color: var(--text);
}
.ss-tag {
  font-size: 10px;
  border-radius: var(--radius-full);
  padding: 1px 6px;
  border: 1px solid currentColor;
  white-space: nowrap;
}
.ss-tag.danger { color: var(--danger); }
.ss-tag.warn { color: var(--warning); }
.ss-tag.ok { color: var(--text-muted); }

.ss-audit-block {
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--border);
  font-size: 12px;
  line-height: 1.6;
}
.ss-audit-head { color: var(--text-secondary); margin-bottom: 4px; }
.ss-audit-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-bottom: 4px; }
.ss-audit-idx { color: var(--text-muted); }
.ss-audit-note { color: var(--text-muted); font-size: 11px; }
.ss-issue-list { flex: 1 1 100%; margin: 2px 0 0; padding-left: 16px; }
.ss-issue-list li { margin-bottom: 4px; color: var(--text-secondary); }
.ss-issue-list li.sev-high { color: var(--danger); }
.ss-sev { font-weight: 600; margin-right: 4px; }
.ss-quote { display: block; color: var(--text-muted); font-size: 11px; }

.ss-chapter h5 { font-size: 13px; margin-bottom: 6px; color: var(--accent); }
.ss-chapter p { margin: 0 0 8px; }

.ss-export-panel { width: 320px; }
.ss-export-choice { width: 100%; margin-bottom: 8px; }
.ss-export-choice:last-of-type { margin-bottom: 0; }
</style>
