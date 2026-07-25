<template>
  <div class="novel-reader">
    <!-- 顶部导航 -->
    <div class="reader-header">
      <button v-if="currentView === 'reading'" class="btn-back" @click="goBack">
        ← 返回书架
      </button>
      <h1 v-if="currentView === 'bookshelf'">我的书架</h1>
      <h1 v-else>{{ currentWork?.title }} - 第{{ currentChapterIndex + 1 }}章</h1>

      <div class="header-actions">
        <button v-if="currentView === 'bookshelf'" class="btn-icon" @click="loadWorks" :disabled="isLoading" title="刷新">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>
        </button>
        <button v-if="currentView === 'reading'" class="btn-icon" @click="toggleSettings" title="阅读设置">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>
        </button>
      </div>
    </div>

    <!-- 书架视图 -->
    <div v-if="currentView === 'bookshelf'" class="bookshelf">
      <!-- G11 交付件面板：最近完本的书（NovGen 交付的是书不是聊天） -->
      <div v-if="deliverables.length" class="deliverables">
        <div class="deliverables-title">最近交付</div>
        <div class="deliverables-row">
          <div v-for="d in deliverables" :key="d.id" class="deliverable-card">
            <div class="deliverable-name">{{ d.title }}</div>
            <div class="deliverable-meta">{{ d.chapterCount }}章 · {{ d.totalWords }}字</div>
            <div class="deliverable-actions">
              <button class="btn-export" @click.stop="openWork(d)">读</button>
              <button class="btn-export" @click.stop="openExport(d)">导出</button>
            </div>
          </div>
        </div>
      </div>
      <div v-if="isLoading" class="empty-bookshelf">
        <p>加载中…</p>
      </div>
      <div v-else-if="works.length === 0" class="empty-bookshelf">
        <p>暂无作品</p>
        <p class="hint">在出版工厂中完成章节撰写后，作品将自动出现在这里</p>
      </div>

      <div v-else class="works-grid">
        <div
          v-for="work in works"
          :key="work.id"
          class="work-card"
          @click="openWork(work)"
        >
          <div class="work-cover">
            <div class="work-placeholder-cover">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>
            </div>
          </div>
          <div class="work-info">
            <h3 class="work-title">{{ work.title }}</h3>
            <p class="work-meta">{{ work.chapterCount }}章 · {{ work.totalWords }}字</p>
            <p class="work-status">已生成：{{ work.generatedChapters }}章</p>
            <button class="btn-export" @click.stop="openExport(work)">导出 TXT</button>
            <button v-if="work.file" class="btn-archive" @click.stop="archiveWork(work)">归档</button>
            <button v-if="work.file" class="btn-delete" @click.stop="deleteWork(work)">删除</button>
          </div>
        </div>
      </div>

      <!-- 已归档区：默认收起，可恢复（归档=从书架移除但不删内容） -->
      <div v-if="archivedWorks.length" class="archived-section">
        <button class="archived-toggle" @click="showArchived = !showArchived">
          已归档（{{ archivedWorks.length }}）{{ showArchived ? '▲' : '▼' }}
        </button>
        <div v-if="showArchived" class="works-grid">
          <div v-for="work in archivedWorks" :key="work.id" class="work-card work-card--archived">
            <div class="work-info">
              <h3 class="work-title">{{ work.title }}</h3>
              <p class="work-meta">{{ work.chapterCount }}章 · {{ work.totalWords }}字</p>
              <button class="btn-export" @click.stop="restoreWork(work)">恢复到书架</button>
              <button class="btn-delete" @click.stop="deleteWork(work)">彻底删除</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 导出对话框 -->
      <div v-if="exportingWork" class="export-mask" @click.self="exportingWork = null">
        <div class="export-dialog">
          <h3>导出《{{ exportingWork.title }}》· {{ exportingWork.chapters.length }}章</h3>
          <div class="export-modes">
            <label><input type="radio" value="single" v-model="exportMode" @change="onModeChange" /> 整本单文件</label>
            <label><input type="radio" value="perChapter" v-model="exportMode" @change="onModeChange" /> 每章一个 txt（推荐大部头）</label>
          </div>
          <p class="export-hint">
            <template v-if="exportMode === 'single'">填绝对路径导出到任意位置；只填文件名则落到<strong>桌面</strong>。</template>
            <template v-else>填目标<strong>文件夹</strong>（绝对路径任意位置，只填名字则建在<strong>桌面</strong>），每章一个 txt 写进去。</template>
          </p>
          <input v-model="exportPath" class="export-input" spellcheck="false" />
          <div class="export-actions">
            <button class="btn-export-confirm" :disabled="exportBusy" @click="doExport">
              {{ exportBusy ? exportProgress : '导出' }}
            </button>
            <button class="btn-export-cancel" @click="exportingWork = null">取消</button>
          </div>
          <p v-if="exportResult" class="export-result">{{ exportResult }}</p>
        </div>
      </div>
    </div>

    <!-- 阅读视图 -->
    <div v-else class="reading-view">
      <!-- 章节列表侧边栏 -->
      <div class="chapter-sidebar" :class="{ open: sidebarOpen }">
        <div class="sidebar-header">
          <h3>目录</h3>
          <button class="btn-close-sidebar" @click="sidebarOpen = false" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="chapter-list">
          <div
            v-for="(chapter, index) in currentWork?.chapters"
            :key="index"
            class="chapter-item"
            :class="{ active: index === currentChapterIndex }"
            @click="openChapter(index)"
          >
            <span class="chapter-num">第{{ index + 1 }}章</span>
            <span class="chapter-title">{{ chapter.title }}</span>
            <span v-if="chapter.status === 'approved'" class="chapter-status done" title="已通过">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
            </span>
            <span v-else class="chapter-status pending" title="待生成"></span>
          </div>
        </div>
      </div>

      <!-- 正文区域 -->
      <div 
        class="chapter-content" 
        :style="{ 
          fontSize: settings.fontSize + 'px',
          lineHeight: settings.lineHeight,
          backgroundColor: settings.bgColor,
          color: settings.textColor
        }"
        @click="toggleSidebar"
      >
        <div class="content-inner">
          <h2 class="chapter-heading">{{ currentChapter?.title }}</h2>
          <div class="chapter-body">
            <p 
              v-for="(paragraph, pIndex) in parsedContent" 
              :key="pIndex"
              class="paragraph"
            >
              {{ paragraph }}
            </p>
          </div>
        </div>

        <!-- 翻页按钮 -->
        <div class="page-nav">
          <button 
            class="btn-page btn-prev" 
            :disabled="currentChapterIndex === 0"
            @click="prevChapter"
          >
            ← 上一章
          </button>
          <span class="page-indicator">{{ currentChapterIndex + 1 }} / {{ currentWork?.chapters.length }}</span>
          <button 
            class="btn-page btn-next"
            :disabled="currentChapterIndex === currentWork?.chapters.length - 1"
            @click="nextChapter"
          >
            下一章 →
          </button>
        </div>
      </div>

      <!-- 阅读设置面板 -->
      <div v-if="showSettings" class="settings-panel">
        <div class="settings-content">
          <h3>阅读设置</h3>
          <button class="btn-close-settings" @click="showSettings = false" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
          
          <div class="setting-item">
            <label>字体大小</label>
            <input type="range" v-model.number="settings.fontSize" min="14" max="24" step="1">
            <span>{{ settings.fontSize }}px</span>
          </div>
          
          <div class="setting-item">
            <label>行间距</label>
            <select v-model="settings.lineHeight">
              <option value="1.5">紧凑</option>
              <option value="1.8">标准</option>
              <option value="2.0">宽松</option>
            </select>
          </div>
          
          <div class="setting-item">
            <label>背景色</label>
            <div class="color-options">
              <button 
                v-for="color in bgColors" 
                :key="color.value"
                class="color-btn"
                :class="{ active: settings.bgColor === color.value }"
                :style="{ backgroundColor: color.value }"
                @click="settings.bgColor = color.value"
              ></button>
            </div>
          </div>
          
          <div class="setting-item">
            <label>文字颜色</label>
            <div class="color-options">
              <button 
                v-for="color in textColors" 
                :key="color.value"
                class="color-btn"
                :class="{ active: settings.textColor === color.value }"
                :style="{ backgroundColor: color.value }"
                @click="settings.textColor = color.value"
              ></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { exportTextFile } from '@/api/ipc'

// 当前视图：bookshelf | reading
const currentView = ref('bookshelf')

// 作品列表
const works = ref<WorkItem[]>([])
const deliverables = computed(() => works.value.filter(w => !w.title.includes('（未完本）')).slice(0, 3))
const archivedWorks = ref<WorkItem[]>([])
const showArchived = ref(false)

/** 归档/恢复：只改 library_index 的 archived 标记，内容不动（归档=收起，可恢复）。 */
const setWorkArchived = async (work: any, archived: boolean) => {
  if (!work.file) return
  try {
    const { readSharedFile, writeSharedFile } = await import('@/api/ipc')
    let index: any[] = []
    try { index = JSON.parse(await readSharedFile('library_index.json')) } catch { /* 无索引 */ }
    if (!Array.isArray(index)) return
    index = index.map(e => (e?.id === work.id ? { ...e, archived: archived || undefined } : e))
    await writeSharedFile('library_index.json', JSON.stringify(index, null, 2))
    await loadWorks()
  } catch (e) { console.error('归档操作失败:', e) }
}
const archiveWork = (work: any) => setWorkArchived(work, true)
const restoreWork = (work: any) => setWorkArchived(work, false)

// 刷新状态
const isLoading = ref(false)

// 作品类型
interface ChapterItem {
  title: string
  content: string
  status: string
  index: number
  plan?: { title: string; scenes?: Array<{ location: string; action: string }> }
}

interface WorkItem {
  id: string
  title: string
  chapterCount: number
  totalWords: number
  generatedChapters: number
  chapters: ChapterItem[]
  file?: string   // 归档书的存储文件（library_<id>.json），章节惰性加载
}

// 当前打开的作品
const currentWork = ref<any>(null)

// 导出对话框
const exportingWork = ref<WorkItem | null>(null)
const exportPath = ref('')
const exportMode = ref<'single' | 'perChapter'>('single')
const exportBusy = ref(false)
const exportResult = ref('')
const exportProgress = ref('导出中…')

// Windows 文件名非法字符 \ / : * ? " < > | → 下划线
function safeName(s: string): string {
  return (s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || '未命名'
}

function openExport(work: WorkItem) {
  exportingWork.value = work
  exportResult.value = ''
  onModeChange()
}

function onModeChange() {
  const t = exportingWork.value?.title || '未命名'
  exportPath.value = exportMode.value === 'single' ? `《${t}》.txt` : `《${t}》`
}

async function doExport() {
  const work = exportingWork.value
  if (!work || exportBusy.value) return
  exportBusy.value = true
  exportResult.value = ''
  try {
    if (exportMode.value === 'single') {
      const text = [
        `《${work.title}》`,
        `共 ${work.chapters.length} 章 · ${work.totalWords} 字`,
        '',
        ...work.chapters.map((c, i) => `第${i + 1}章 ${c.title}\n\n${c.content || '（本章无内容）'}\n`)
      ].join('\n')
      const finalPath = await exportTextFile(exportPath.value.trim(), text)
      exportResult.value = `已导出到：${finalPath}`
    } else {
      const dir = exportPath.value.trim().replace(/[\\/]+$/, '')
      const pad = String(work.chapters.length).length
      let lastPath = ''
      for (let i = 0; i < work.chapters.length; i++) {
        const c = work.chapters[i]
        exportProgress.value = `导出中… ${i + 1}/${work.chapters.length}`
        const num = String(i + 1).padStart(pad, '0')
        const fname = `第${num}章 ${safeName(c.title)}.txt`
        const body = `第${i + 1}章 ${c.title}\n\n${c.content || '（本章无内容）'}\n`
        lastPath = await exportTextFile(`${dir}/${fname}`, body)
      }
      const folder = lastPath.replace(/[\\/][^\\/]*$/, '')
      exportResult.value = `已导出 ${work.chapters.length} 个 txt 到：${folder}`
    }
  } catch (e: any) {
    exportResult.value = `导出失败：${e?.message || e}`
  } finally {
    exportBusy.value = false
    exportProgress.value = '导出中…'
  }
}

// 当前章节索引
const currentChapterIndex = ref(0)

// 侧边栏状态
const sidebarOpen = ref(false)

// 设置面板
const showSettings = ref(false)
const settings = ref({
  fontSize: 18,
  lineHeight: '1.8',
  bgColor: '#f5f0e8',  // 纸质感背景
  textColor: '#333333'
})

// 背景色选项
const bgColors = [
  { name: '纸质', value: '#f5f0e8' },
  { name: '纯白', value: '#ffffff' },
  { name: '护眼', value: '#e8f5e8' },
  { name: '夜间', value: '#1a1a1a' }
]

// 文字颜色选项
const textColors = [
  { name: '深灰', value: '#333333' },
  { name: '纯黑', value: '#000000' },
  { name: '深蓝', value: '#1a237e' },
  { name: '浅灰', value: '#cccccc' }
]

// 当前章节
const currentChapter = computed(() => {
  if (!currentWork.value || !currentWork.value.chapters) return null
  return currentWork.value.chapters[currentChapterIndex.value]
})

// 解析章节内容为段落数组
const parsedContent = computed(() => {
  if (!currentChapter.value?.content) return []
  return currentChapter.value.content
    .split('\n')
    .filter((p: string) => p.trim().length > 0)
})

// 把 publishing 形状的 JSON 解析为 WorkItem
function parsePublishingWork(state: any, id: string, titleSuffix = ''): WorkItem | null {
  if (!state?.chapters || state.chapters.length === 0) return null
  const planTitles: Record<number, string> = {}
  if (state.allChapterPlans) {
    state.allChapterPlans.forEach((plan: any, idx: number) => {
      if (plan && plan.title) planTitles[idx] = plan.title
    })
  }
  const chapters: ChapterItem[] = state.chapters.map((ch: any) => ({
    title: ch.title || planTitles[ch.index] || `第${ch.index + 1}章`,
    content: ch.content || '',
    status: ch.status || 'pending',
    index: ch.index,
    plan: ch.plan || null
  }))
  const approvedCount = chapters.filter(c => c.status === 'approved').length
  const totalWords = chapters.reduce((sum: number, c: ChapterItem) => sum + (c.content?.length || 0), 0)
  return {
    id,
    title: (state.outlineDataSnapshot?.title || '未命名作品') + titleSuffix,
    chapterCount: chapters.length,
    totalWords,
    generatedChapters: approvedCount,
    chapters
  }
}

// 加载书架：当前书（publishing_state）+ 书库全部归档书（library_index），按 libraryId 去重
const loadWorks = async () => {
  isLoading.value = true
  try {
    const { readSharedFile } = await import('@/api/ipc')
    const list: WorkItem[] = []
    const archivedList: WorkItem[] = []
    let currentLibraryId = ''
    // 1) 当前书
    try {
      const cur = JSON.parse(await readSharedFile('publishing_state.json'))
      currentLibraryId = cur?.libraryId || ''
      const w = parsePublishingWork(cur, currentLibraryId || 'current')
      if (w) list.push(w)
    } catch { /* 没有当前书 */ }
    // 2) 书库归档（惰性：章节等打开时才读）
    try {
      const raw = await readSharedFile('library_index.json')
      const index = JSON.parse(raw)
      if (Array.isArray(index)) {
        for (const e of [...index].reverse()) {   // 新书在前
          if (!e?.id || !e?.file) continue
          if (currentLibraryId && e.id === currentLibraryId) continue   // 与当前书同一本 → 去重
          const item = {
            id: e.id,
            title: (e.title || '未命名') + (e.completed ? '' : '（未完本）'),
            chapterCount: e.chapterCount || 0,
            totalWords: e.totalWords || 0,
            generatedChapters: e.chapterCount || 0,
            chapters: [],           // 惰性加载
            file: e.file
          } as WorkItem
          // 归档=从书架移除但不删内容（可恢复）；归档书收进已归档区
          if (e.archived) archivedList.push(item)
          else list.push(item)
        }
      }
    } catch { /* 没有书库索引 */ }
    works.value = list
    archivedWorks.value = archivedList
  } catch (e) {
    console.error('加载作品失败:', e)
    works.value = []
  } finally {
    isLoading.value = false
  }
}

// 删除归档书：出索引 + 清空存档文件 + 级联删除名下项目对话（删除=全删，Codex 式项目语义）
const deleteWork = async (work: any) => {
  if (!work.file) return
  if (!confirm(`删除《${work.title}》（${work.chapterCount} 章）？存档与名下项目对话将被清空，不可恢复。`)) return
  try {
    const { readSharedFile, writeSharedFile } = await import('@/api/ipc')
    let index: any[] = []
    try { index = JSON.parse(await readSharedFile('library_index.json')) } catch { /* 无索引 */ }
    if (Array.isArray(index)) {
      await writeSharedFile('library_index.json', JSON.stringify(index.filter(e => e?.id !== work.id), null, 2))
    }
    await writeSharedFile(work.file, '{}')
    // 级联：该书名下项目对话一并删除（出会话索引+清会话文件）
    try {
      let chats: any[] = []
      try { chats = JSON.parse(await readSharedFile('agent_chats_index.json')) } catch { /* 无会话索引 */ }
      if (Array.isArray(chats)) {
        const doomed = chats.filter(c => c?.bookId === work.id)
        if (doomed.length) {
          await writeSharedFile('agent_chats_index.json', JSON.stringify(chats.filter(c => c?.bookId !== work.id), null, 2))
          for (const c of doomed) {
            try { await writeSharedFile(`agent_chat_${c.id}.json`, '{}') } catch { /* 清单个会话失败不拦其余 */ }
          }
        }
      }
    } catch { /* 会话级联失败不拦主删除 */ }
    await loadWorks()
  } catch (e) {
    console.error('删除藏本失败:', e)
  }
}

// 打开作品（归档书首次打开时才读正文文件）
const openWork = async (work: any) => {
  if ((!work.chapters || work.chapters.length === 0) && work.file) {
    try {
      const { readSharedFile } = await import('@/api/ipc')
      const parsed = parsePublishingWork(JSON.parse(await readSharedFile(work.file)), work.id)
      if (parsed) work.chapters = parsed.chapters
    } catch (e) {
      console.error('读取归档书失败:', e)
      return
    }
  }
  currentWork.value = work
  currentChapterIndex.value = 0
  currentView.value = 'reading'
}

// 打开指定章节
const openChapter = (index: number) => {
  currentChapterIndex.value = index
  sidebarOpen.value = false
}

// 上一章
const prevChapter = () => {
  if (currentChapterIndex.value > 0) {
    currentChapterIndex.value--
  }
}

// 下一章
const nextChapter = () => {
  if (currentWork.value && currentChapterIndex.value < currentWork.value.chapters.length - 1) {
    currentChapterIndex.value++
  }
}

// 返回书架
const goBack = () => {
  currentView.value = 'bookshelf'
  currentWork.value = null
  currentChapterIndex.value = 0
}

// 切换侧边栏
const toggleSidebar = () => {
  sidebarOpen.value = !sidebarOpen.value
}

// 切换设置面板
const toggleSettings = () => {
  showSettings.value = !showSettings.value
}

onMounted(() => {
  loadWorks()
})
</script>

<style scoped>
.novel-reader {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg);
}

/* 顶部导航 */
.reader-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
}

.reader-header h1 {
  font-size: 18px;
  margin: 0;
  flex: 1;
  text-align: center;
}

.btn-back {
  background: none;
  border: 1px solid var(--border);
  padding: 6px 12px;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 14px;
  color: var(--text);
}

.btn-back:hover {
  background: var(--accent-subtle);
}

.header-actions {
  display: flex;
  gap: 8px;
}

.btn-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: none;
  border: 1px solid transparent;
  border-radius: var(--radius);
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.btn-icon svg {
  width: 18px;
  height: 18px;
}

.btn-icon:hover:not(:disabled) {
  background: var(--accent-subtle);
  border-color: var(--border);
  color: var(--text);
}

.btn-icon:disabled {
  opacity: 0.5;
  cursor: wait;
}

/* 书架视图 */
.bookshelf {
  flex: 1;
  padding: 20px;
  overflow-y: auto;
}

.empty-bookshelf {
  text-align: center;
  padding: 100px 20px;
  color: var(--text-muted);
}

.empty-bookshelf p:first-child {
  font-family: var(--font-serif);
  font-size: 18px;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.hint {
  font-size: 14px;
  color: var(--text-muted);
}

.deliverables { margin-bottom: 18px; }
.deliverables-title { font-size: 12px; color: var(--text-muted); margin-bottom: 8px; }
.deliverables-row { display: flex; gap: 10px; }
.deliverable-card {
  flex: 1; max-width: 220px; border: 1px solid var(--border); border-radius: 10px;
  padding: 10px 12px; background: var(--paper);
}
.deliverable-name { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.deliverable-meta { font-size: 11px; color: var(--text-muted); margin-bottom: 8px; }
.deliverable-actions { display: flex; gap: 6px; }

.works-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 20px;
}

.work-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
  box-shadow: var(--shadow-sm);
}

.work-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
  border-color: var(--border-strong);
}

.work-cover {
  aspect-ratio: 3/4;
  background: var(--paper-sunk, var(--bg-tertiary));
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.work-placeholder-cover {
  color: var(--text-muted);
}

.work-placeholder-cover svg {
  width: 48px;
  height: 48px;
}

.work-info {
  padding: 14px;
}

.work-title {
  font-family: var(--font-serif);
  font-size: 16px;
  margin: 0 0 8px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.work-meta {
  font-size: 12px;
  color: var(--text-muted);
  margin: 0 0 4px 0;
}

.work-status {
  font-size: 12px;
  color: var(--success);
  margin: 0;
}

.btn-export {
  margin-top: 8px;
  padding: 4px 12px;
  font-size: 12px;
  background: transparent;
  color: var(--accent);
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  cursor: pointer;
}
.btn-export:hover { background: var(--accent); color: var(--paper); }

.btn-delete {
  margin-top: 8px; margin-left: 6px;
  padding: 4px 12px; font-size: 12px;
  background: transparent; color: var(--danger);
  border: 1px solid var(--danger); border-radius: var(--radius);
  cursor: pointer;
}

.btn-archive {
  margin-top: 4px;
  padding: 4px 10px;
  font-size: 12px;
  border: 1px solid var(--border, #d0d0d0);
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
}
.btn-archive:hover { border-color: var(--accent, #888); }

.archived-section { margin-top: 24px; }
.archived-toggle {
  padding: 6px 12px;
  font-size: 13px;
  border: 1px dashed var(--border, #d0d0d0);
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  opacity: 0.8;
}
.work-card--archived { opacity: 0.75; }
.btn-delete:hover { background: var(--danger); color: var(--paper); }

.export-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}
.export-dialog {
  width: 520px;
  max-width: 90vw;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px 24px;
}
.export-dialog h3 { margin: 0 0 8px; font-family: var(--font-serif); color: var(--text); }
.export-modes { display: flex; gap: 16px; margin: 4px 0 10px; font-size: 13px; color: var(--text); }
.export-modes label { display: flex; align-items: center; gap: 5px; cursor: pointer; }
.export-hint { font-size: 12px; color: var(--text-secondary); margin: 0 0 10px; }
.export-input {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 13px;
  background: var(--paper);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 12px;
}
.export-actions { display: flex; gap: 10px; }
.btn-export-confirm {
  padding: 6px 18px;
  background: var(--accent);
  color: var(--paper);
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
}
.btn-export-confirm:disabled { opacity: 0.5; cursor: default; }
.btn-export-cancel {
  padding: 6px 18px;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}
.export-result { font-size: 12px; color: var(--text-secondary); margin: 10px 0 0; word-break: break-all; }

/* 阅读视图 */
.reading-view {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
}

/* 章节侧边栏 */
.chapter-sidebar {
  width: 280px;
  background: var(--bg-secondary);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  transform: translateX(-100%);
  transition: transform 0.3s;
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 10;
}

.chapter-sidebar.open {
  transform: translateX(0);
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}

.sidebar-header h3 {
  margin: 0;
  font-size: 16px;
  color: var(--text);
}

.btn-close-sidebar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
}

.btn-close-sidebar svg {
  width: 16px;
  height: 16px;
}

.chapter-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.chapter-item {
  padding: 11px 12px;
  cursor: pointer;
  border-radius: var(--radius);
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  gap: 8px;
  line-height: 1.4;
  transition: background 0.15s;
  color: var(--text-secondary);
}

.chapter-item:hover {
  background: var(--accent-subtle);
}

.chapter-item.active {
  background: var(--accent-subtle);
  color: var(--text);
  font-weight: bold;
}

.chapter-num {
  font-size: 12px;
  color: var(--text-muted);
  flex-shrink: 0;
}

.chapter-title {
  flex: 1;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chapter-status {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

.chapter-status.done {
  color: var(--success);
}

.chapter-status.done svg {
  width: 14px;
  height: 14px;
}

.chapter-status.pending {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
  opacity: 0.5;
}

/* 正文区域 */
.chapter-content {
  flex: 1;
  overflow-y: auto;
  padding: 48px 24px;
  cursor: pointer;
}

.content-inner {
  max-width: 720px;
  margin: 0 auto;
}

.chapter-heading {
  font-family: var(--font-serif);
  font-size: 24px;
  margin-bottom: 32px;
  text-align: center;
}

.chapter-body {
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 1.9;
}

.paragraph {
  margin-bottom: 20px;
  text-indent: 2em;
}

/* 翻页按钮 */
.page-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 800px;
  margin: 40px auto 0;
  padding: 20px 0;
}

.btn-page {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  padding: 8px 16px;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
  color: var(--text);
}

.btn-page:hover:not(:disabled) {
  background: var(--accent-subtle);
}

.btn-page:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.page-indicator {
  font-size: 14px;
  color: var(--text-muted);
}

/* 设置面板 */
.settings-panel {
  position: fixed;
  right: 0;
  top: 0;
  bottom: 0;
  width: 320px;
  background: var(--bg-secondary);
  box-shadow: var(--shadow-lg);
  z-index: 100;
}

.settings-content {
  padding: 20px;
}

.settings-content h3 {
  margin: 0 0 20px 0;
  font-size: 18px;
  color: var(--text);
}

.btn-close-settings {
  position: absolute;
  right: 16px;
  top: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
}

.btn-close-settings svg {
  width: 16px;
  height: 16px;
}

.setting-item {
  margin-bottom: 20px;
}

.setting-item label {
  display: block;
  font-size: 14px;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.setting-item input[type="range"] {
  width: 100%;
}

.setting-item select {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.color-options {
  display: flex;
  gap: 8px;
}

.color-btn {
  width: 40px;
  height: 40px;
  border: 2px solid var(--border);
  border-radius: var(--radius-full);
  cursor: pointer;
  transition: all 0.2s;
}

.color-btn.active {
  border-color: var(--accent);
  transform: scale(1.1);
}
</style>
