<template>
  <div class="studio-page">
    <header class="studio-header">
      <div>
        <h1>创作中台</h1>
        <p>从灵感、设定、长纲、章节正文到 AI 漫剧提示词的总控台。</p>
      </div>
      <div class="header-actions">
        <button class="btn" @click="$router.push('/config')">模型配置</button>
        <button class="btn" @click="openWorkspace">打开工作区</button>
        <button class="btn primary" @click="refreshArtifacts" :disabled="loading">{{ loading ? '刷新中' : '刷新文件' }}</button>
      </div>
    </header>

    <section class="profile-panel">
      <div class="section-heading">
        <h2>项目生产画像</h2>
        <span>{{ profileStatus }}</span>
      </div>
      <div class="profile-grid">
        <label>
          作品名
          <input v-model="projectProfile.title" class="text-input" placeholder="未命名作品" />
        </label>
        <label>
          目标平台
          <input v-model="projectProfile.platform" class="text-input" placeholder="番茄小说 / 起点 / 自定义" />
        </label>
        <label>
          题材类型
          <input v-model="projectProfile.genre" class="text-input" placeholder="玄幻 / 都市 / 科幻 / 西幻" />
        </label>
        <label>
          更新节奏
          <input v-model="projectProfile.updateCadence" class="text-input" placeholder="日更 1-2 章" />
        </label>
        <label>
          目标总章数
          <input v-model.number="projectProfile.targetChapters" class="number-input" type="number" min="10" max="1000" step="10" />
        </label>
        <label>
          单章字数
          <input v-model.number="projectProfile.targetWordsPerChapter" class="number-input" type="number" min="1000" max="10000" step="100" />
        </label>
        <label>
          试写章数
          <input v-model.number="projectProfile.pilotChapters" class="number-input" type="number" min="1" max="50" step="1" />
        </label>
        <label>
          漫剧画风
          <input v-model="projectProfile.comicStyle" class="text-input" placeholder="国风玄幻漫剧、电影感灯光" />
        </label>
        <label class="wide">
          读者承诺
          <textarea v-model="projectProfile.readerPromise" class="textarea-input" rows="3" />
        </label>
        <label class="wide">
          写作风格
          <textarea v-model="projectProfile.styleGuide" class="textarea-input" rows="3" />
        </label>
        <label class="wide">
          禁忌与雷区
          <textarea v-model="projectProfile.taboo" class="textarea-input" rows="3" />
        </label>
      </div>
      <div class="profile-actions">
        <button class="btn" @click="resetProfile">恢复默认</button>
        <button class="btn primary" @click="saveProfile">保存项目画像</button>
      </div>
    </section>

    <StudioBibleEditor />

    <section class="studio-band">
      <div class="stage-grid">
        <article v-for="(stage, index) in stages" :key="stage.key" class="stage-panel">
          <div class="stage-index">{{ index + 1 }}</div>
          <h2>{{ stage.title }}</h2>
          <p>{{ stage.goal }}</p>
          <div class="role-strip">
            <button v-for="role in stage.roles" :key="role" class="role-chip" @click="$router.push('/config')">
              {{ roleLabel(role) }}
            </button>
          </div>
          <div class="output-line">{{ stage.outputs.join(' / ') }}</div>
          <footer>{{ stage.userGate }}</footer>
        </article>
      </div>
    </section>

    <section class="workspace-layout">
      <div class="artifact-list">
        <div class="section-heading">
          <h2>生成文件</h2>
          <span>{{ workspaceStatus || `${loadedCount}/${artifacts.length} 可读` }}</span>
        </div>
        <div
          v-for="artifact in artifactStates"
          :key="artifact.key"
          class="artifact-row"
          :class="{ active: selectedKey === artifact.key, loaded: artifact.loaded, missing: artifact.error }"
          @click="selectArtifact(artifact.key)"
        >
          <div class="artifact-main">
            <span class="artifact-name">{{ artifact.label }}</span>
            <span class="artifact-desc">{{ artifact.description }}</span>
            <span class="artifact-status">{{ artifact.loaded ? artifact.summary : artifact.error || '未读取' }}</span>
          </div>
          <button class="mini-btn" :disabled="!artifact.loaded" @click.stop="revealArtifact(artifact)">定位</button>
        </div>
      </div>

      <div class="preview-pane">
        <div class="section-heading">
          <h2>{{ selectedArtifact?.label || '文件预览' }}</h2>
          <span>{{ selectedArtifact?.filename || '' }}</span>
        </div>
        <pre v-if="selectedArtifact?.content" class="file-preview">{{ selectedArtifact.content }}</pre>
        <div v-else class="empty-preview">
          <strong>{{ selectedArtifact?.error ? '暂时读不到这个文件' : '选择一个生成文件查看内容' }}</strong>
          <p>{{ selectedArtifact?.error || '这里会显示共享工作区里的 JSON/TXT 内容，方便用户确认当前产物到底生成到了哪一步。' }}</p>
        </div>
      </div>
    </section>

    <section class="comic-panel">
      <div class="section-heading">
        <h2>AI 漫剧提示词生产</h2>
        <span>{{ comicStatus }}</span>
      </div>
      <div class="comic-controls">
        <label>
          章节来源
          <select v-model="selectedChapterKey" class="select-input">
            <option value="">选择章节</option>
            <option v-for="chapter in chapterOptions" :key="chapter.key" :value="chapter.key">
              {{ chapter.sourceLabel }} - 第{{ chapter.index + 1 }}章 {{ chapter.title || '未命名' }}
            </option>
          </select>
        </label>
        <label>
          画面风格
          <input v-model="projectProfile.comicStyle" class="text-input" placeholder="例：国风玄幻漫剧、厚涂、电影感灯光" />
        </label>
        <label>
          单章镜头数
          <input v-model.number="shotTarget" class="number-input" type="number" min="4" max="40" step="1" />
        </label>
        <button class="btn primary" :disabled="!selectedChapter || comicGenerating" @click="generateComicPrompts">
          {{ comicGenerating ? '生成中' : '生成漫剧提示词' }}
        </button>
      </div>
      <div v-if="comicError" class="comic-error">{{ comicError }}</div>
      <div v-if="comicLiveContent || comicResult" class="comic-output">
        <pre>{{ comicLiveContent || formattedComicResult }}</pre>
      </div>
    </section>

    <section class="role-summary-band">
      <div class="section-heading">
        <h2>模型角色矩阵</h2>
        <span>每个角色都应能单独换模型</span>
      </div>
      <div class="role-grid">
        <div v-for="role in roleRows" :key="role.key" class="role-row">
          <span class="role-title">{{ role.label }}</span>
          <span class="role-provider">{{ providerLabel(role.provider) }}</span>
          <span class="role-model">{{ role.model || '未设置模型' }}</span>
          <span class="role-hint">{{ role.hint }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  openSharedWorkspace,
  revealSharedFile,
  readSharedFile,
  writeSharedFile,
  loadScriptFactoryState,
  loadProductionFactoryState,
  loadRefineryState
} from '@/api/ipc'
import { PROVIDER_PRESETS, useFactoryConfigStore, type FactoryRoleKey } from '@/stores/factoryConfig'
import { useAgentStream } from '@/composables/useAgentStream'
import { createDefaultStudioProjectProfile, STUDIO_ARTIFACTS, STUDIO_STAGES, type StudioArtifact, type StudioProjectProfile } from '@/utils/novelStudioArchitecture'
import StudioBibleEditor from '@/components/StudioBibleEditor.vue'

interface ArtifactState extends StudioArtifact {
  loaded: boolean
  error: string
  content: string
  summary: string
}

interface ChapterOption {
  key: string
  source: 'publishing' | 'refinery'
  sourceLabel: string
  index: number
  title: string
  content: string
  summary: string
}

interface ComicPromptState {
  generatedAt: string
  style: string
  shotTarget: number
  sourceChapter: {
    source: string
    index: number
    title: string
    summary: string
  }
  sceneScript: string
  storyboard: string
  visualPrompts: string
}

const configStore = useFactoryConfigStore()
const comicStream = useAgentStream()
const stages = STUDIO_STAGES
const artifacts = STUDIO_ARTIFACTS
const loading = ref(false)
const comicGenerating = ref(false)
const comicStatus = ref('等待选择章节')
const comicError = ref('')
const workspaceStatus = ref('')
const profileStatus = ref('未保存')
const projectProfile = ref<StudioProjectProfile>(createDefaultStudioProjectProfile())
const shotTarget = ref(12)
const selectedChapterKey = ref('')
const chapterOptions = ref<ChapterOption[]>([])
const comicResult = ref<ComicPromptState | null>(null)
const selectedKey = ref(artifacts[0]?.key || '')
const artifactStates = ref<ArtifactState[]>(artifacts.map(artifact => ({
  ...artifact,
  loaded: false,
  error: '',
  content: '',
  summary: ''
})))

const roleNames: Record<FactoryRoleKey, string> = {
  analyst: '题材分析师',
  worldbuilder: '设定师',
  planner: '细纲师',
  continuity: '连续性序监',
  chronicler: '史官',
  editor: '编辑',
  auditor: '监制',
  comicAdapter: '漫剧改编',
  storyboarder: '分镜师',
  visualPromptDesigner: '视觉提示词',
  concierge: '主理人'
}

const roleHints: Record<FactoryRoleKey, string> = {
  analyst: '判断题材、卖点、风险',
  worldbuilder: '沉淀世界观和人物圣经',
  planner: '拆卷纲、章纲和节奏',
  continuity: '守连续性、伏笔和顺序',
  chronicler: '生成章节正文',
  editor: '精修语言和平台风格',
  auditor: '审核质量和 AI 痕迹',
  comicAdapter: '把章节改成漫剧分场',
  storyboarder: '拆镜头、景别和动作',
  visualPromptDesigner: '产出画面/角色提示词',
  concierge: '统筹对外沟通与决策'
}

const selectedArtifact = computed(() => artifactStates.value.find(item => item.key === selectedKey.value))
const loadedCount = computed(() => artifactStates.value.filter(item => item.loaded).length)
const selectedChapter = computed(() => chapterOptions.value.find(chapter => chapter.key === selectedChapterKey.value) || null)
const comicLiveContent = computed(() => comicStream.isStreaming.value ? comicStream.content.value : '')
const formattedComicResult = computed(() => comicResult.value ? JSON.stringify(comicResult.value, null, 2) : '')
const roleRows = computed(() => Object.entries(configStore.config.roles).map(([key, cfg]) => ({
  key,
  label: roleLabel(key as FactoryRoleKey),
  provider: cfg.provider,
  model: cfg.model,
  hint: roleHints[key as FactoryRoleKey] || '生产角色'
})))

onMounted(async () => {
  await configStore.loadConfig()
  await loadProfile()
  await refreshArtifacts()
})

function roleLabel(role: FactoryRoleKey): string {
  return roleNames[role] || role
}

function providerLabel(provider: string): string {
  return PROVIDER_PRESETS[provider]?.label || provider
}

function selectArtifact(key: string) {
  selectedKey.value = key
}

async function openWorkspace() {
  workspaceStatus.value = ''
  try {
    await openSharedWorkspace()
  } catch (error) {
    workspaceStatus.value = error instanceof Error ? error.message : String(error)
  }
}

async function revealArtifact(artifact: ArtifactState) {
  workspaceStatus.value = ''
  try {
    await revealSharedFile(artifact.filename)
  } catch (error) {
    workspaceStatus.value = error instanceof Error ? error.message : String(error)
  }
}

async function readArtifact(artifact: StudioArtifact): Promise<string> {
  if (artifact.source === 'script') return await loadScriptFactoryState()
  if (artifact.source === 'production') return await loadProductionFactoryState()
  if (artifact.source === 'refinery') return await loadRefineryState()
  return await readSharedFile(artifact.filename)
}

function summarizeContent(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '{}') return '空状态'
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) return `${parsed.length} 项`
    if (parsed && typeof parsed === 'object') return `${Object.keys(parsed).length} 个字段`
  } catch {}
  return `${trimmed.length} 字符`
}

function formatPreview(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2).slice(0, 30000)
  } catch {
    return raw.slice(0, 30000)
  }
}

async function refreshArtifacts() {
  loading.value = true
  await Promise.all(artifactStates.value.map(async (artifact) => {
    artifact.loaded = false
    artifact.error = ''
    artifact.content = ''
    artifact.summary = ''
    try {
      const raw = await readArtifact(artifact)
      artifact.content = formatPreview(raw || '{}')
      artifact.summary = summarizeContent(raw || '{}')
      artifact.loaded = true
    } catch (error) {
      artifact.error = error instanceof Error ? error.message : String(error)
    }
  }))
  rebuildChapterOptions()
  loading.value = false
}

async function loadProfile() {
  try {
    const raw = await readSharedFile('studio_project_profile.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      projectProfile.value = { ...createDefaultStudioProjectProfile(), ...JSON.parse(raw) }
      profileStatus.value = '已加载'
      return
    }
  } catch {
    // 首次使用时文件不存在是正常状态。
  }
  projectProfile.value = createDefaultStudioProjectProfile()
  profileStatus.value = '使用默认画像'
}

async function saveProfile() {
  await writeSharedFile(
    'studio_project_profile.json',
    JSON.stringify(projectProfile.value, null, 2)
  )
  profileStatus.value = '已保存 studio_project_profile.json'
  await refreshArtifacts()
  selectedKey.value = 'studioProfile'
}

async function resetProfile() {
  projectProfile.value = createDefaultStudioProjectProfile()
  profileStatus.value = '已恢复默认，尚未保存'
}

function rebuildChapterOptions() {
  const options: ChapterOption[] = []
  const publishing = artifactStates.value.find(item => item.key === 'publishing')
  const refinery = artifactStates.value.find(item => item.key === 'refinery')

  for (const chapter of extractChapters(publishing?.content || '', 'publishing')) {
    options.push(chapter)
  }
  for (const chapter of extractChapters(refinery?.content || '', 'refinery')) {
    options.push(chapter)
  }

  chapterOptions.value = options
  if (!selectedChapterKey.value && options.length > 0) selectedChapterKey.value = options[0].key
  comicStatus.value = options.length > 0 ? `可生成 ${options.length} 个章节` : '未找到可用章节'
}

function extractChapters(raw: string, source: 'publishing' | 'refinery'): ChapterOption[] {
  if (!raw.trim()) return []
  try {
    const state = JSON.parse(raw)
    const candidates = source === 'publishing'
      ? Array.isArray(state.chapters) ? state.chapters : []
      : Array.isArray(state.refinedChapters) ? state.refinedChapters : Array.isArray(state.importedChapters) ? state.importedChapters : []

    return candidates
      .map((chapter: any, fallbackIndex: number) => {
        const index = Number.isFinite(Number(chapter.index)) ? Number(chapter.index) : fallbackIndex
        const content = typeof chapter.content === 'string'
          ? chapter.content
          : typeof chapter.refinedContent === 'string'
            ? chapter.refinedContent
            : ''
        return {
          key: `${source}:${index}:${chapter.title || fallbackIndex}`,
          source,
          sourceLabel: source === 'publishing' ? '出版工厂' : '精修工厂',
          index,
          title: typeof chapter.title === 'string' ? chapter.title : '',
          content,
          summary: typeof chapter.summary === 'string' ? chapter.summary : ''
        } satisfies ChapterOption
      })
      .filter((chapter: ChapterOption) => chapter.content.trim().length > 0)
  } catch {
    return []
  }
}

async function generateComicPrompts() {
  const chapter = selectedChapter.value
  if (!chapter) return
  comicGenerating.value = true
  comicError.value = ''
  comicResult.value = null

  try {
    comicStatus.value = '漫剧改编中'
    const sceneScript = await runComicStep('comicAdapter', buildComicAdapterPrompt(chapter), 0.65, 32768)

    comicStatus.value = '分镜拆解中'
    const storyboard = await runComicStep('storyboarder', buildStoryboardPrompt(chapter, sceneScript), 0.55, 32768)

    comicStatus.value = '视觉提示词生成中'
    const visualPrompts = await runComicStep('visualPromptDesigner', buildVisualPromptPrompt(chapter, sceneScript, storyboard), 0.5, 32768)

    const state: ComicPromptState = {
      generatedAt: new Date().toISOString(),
      style: projectProfile.value.comicStyle,
      shotTarget: shotTarget.value,
      sourceChapter: {
        source: chapter.source,
        index: chapter.index,
        title: chapter.title,
        summary: chapter.summary
      },
      sceneScript,
      storyboard,
      visualPrompts
    }

    await writeSharedFile('comic_prompt_state.json', JSON.stringify(state, null, 2))
    comicResult.value = state
    comicStatus.value = '已保存 comic_prompt_state.json'
    await refreshArtifacts()
    selectedKey.value = 'comicPrompts'
  } catch (error) {
    comicError.value = error instanceof Error ? error.message : String(error)
    comicStatus.value = '生成失败'
  } finally {
    comicGenerating.value = false
  }
}

async function runComicStep(role: FactoryRoleKey, prompt: string, temperature: number, maxTokens: number): Promise<string> {
  const result = await comicStream.invokeStream(role, {
    system: '你是网文转 AI 漫剧生产链中的专业角色。严格按用户要求输出可保存、可复用的结构化内容，不要解释你在做什么。',
    messages: [{ role: 'user', content: prompt }],
    temperature,
    maxTokens,
    thinking: { type: 'disabled' }
  }, 7_200_000)

  if (!result.success || !result.content.trim()) {
    throw new Error(result.error || `${roleLabel(role)} 没有生成有效内容`)
  }
  return result.content.trim()
}

function buildComicAdapterPrompt(chapter: ChapterOption): string {
  return `请把以下网文章节改编成 AI 漫剧分场脚本。

【项目画像】
作品名：${projectProfile.value.title || '未命名'}
平台：${projectProfile.value.platform}
题材：${projectProfile.value.genre}
读者承诺：${projectProfile.value.readerPromise}
写作风格：${projectProfile.value.styleGuide}
禁忌雷区：${projectProfile.value.taboo}

【章节标题】
第${chapter.index + 1}章 ${chapter.title}

【章节摘要】
${chapter.summary || '无'}

【画面风格】
${projectProfile.value.comicStyle}

【要求】
1. 保留章节主线、人物动机、关键反转和爽点。
2. 拆成 4-8 个连续分场，每个分场要有地点、出场角色、冲突、情绪、画面重点。
3. 对白要短，适合短视频漫剧字幕。
4. 不要新增会破坏原文连续性的剧情。
5. 输出 JSON，字段为 scenes；每个 scene 包含 title/location/characters/conflict/emotion/dialogue/visual_focus。

【章节正文】
${chapter.content.slice(0, 24000)}`
}

function buildStoryboardPrompt(chapter: ChapterOption, sceneScript: string): string {
  return `请根据漫剧分场脚本拆成镜头表。

【章节】
第${chapter.index + 1}章 ${chapter.title}

【目标镜头数】
约 ${shotTarget.value} 个镜头。

【画面风格】
${projectProfile.value.comicStyle}

【要求】
1. 每个镜头写清：镜头编号、所属分场、景别、人物、动作、表情、机位、运镜、画面情绪、字幕/旁白。
2. 镜头之间要有因果推进，不要只是插画清单。
3. 高潮镜头要给出更强视觉指令。
4. 输出 JSON，字段为 shots。

【漫剧分场脚本】
${sceneScript}`
}

function buildVisualPromptPrompt(chapter: ChapterOption, sceneScript: string, storyboard: string): string {
  return `请为 AI 绘图/视频模型生成可直接使用的漫剧提示词包。

【章节】
第${chapter.index + 1}章 ${chapter.title}

【统一画风】
${projectProfile.value.comicStyle}

【要求】
1. 先输出 character_prompts：主要角色的外观、服饰、发型、气质、稳定识别词。
2. 再输出 scene_style：场景材质、时代感、色彩、灯光、构图风格。
3. 再输出 shot_prompts：每个镜头一条中文提示词和一条英文提示词。
4. 每条提示词包含角色、动作、景别、构图、光线、情绪、背景、风格。
5. 提供 negative_prompt，避免多手指、脸崩、文字水印、角色错乱。
6. 输出 JSON，字段为 character_prompts/scene_style/shot_prompts/negative_prompt。

【漫剧分场】
${sceneScript}

【镜头表】
${storyboard}`
}
</script>

<style scoped>
.studio-page { height: 100%; overflow-y: auto; padding: 24px; background: var(--bg); }
.studio-header { display: flex; justify-content: space-between; align-items: center; gap: 20px; margin-bottom: 20px; }
.studio-header h1 { font-size: 26px; margin-bottom: 4px; }
.studio-header p { color: var(--text-secondary); font-size: 14px; }
.header-actions { display: flex; gap: 10px; }
.btn { border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); border-radius: var(--radius); padding: 9px 14px; cursor: pointer; font-size: 13px; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn:disabled { opacity: 0.5; cursor: wait; }

.studio-band, .role-summary-band, .comic-panel, .profile-panel { margin-bottom: 18px; }
.stage-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.stage-panel { position: relative; min-height: 210px; border: 1px solid var(--border); background: var(--bg-secondary); border-radius: var(--radius); padding: 16px; }
.stage-index { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--accent); color: #fff; font-weight: 700; font-size: 13px; margin-bottom: 12px; }
.stage-panel h2 { font-size: 15px; margin-bottom: 8px; }
.stage-panel p { color: var(--text-secondary); font-size: 13px; min-height: 44px; }
.role-strip { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.role-chip { border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); border-radius: var(--radius); padding: 4px 9px; font-size: 12px; cursor: pointer; font-family: var(--font-serif); letter-spacing: 0.05em; }
.output-line { color: var(--accent-hover); font-size: 12px; margin-bottom: 10px; }
.stage-panel footer { color: var(--text-muted); font-size: 12px; }

.workspace-layout { display: grid; grid-template-columns: 380px 1fr; gap: 16px; margin-bottom: 18px; }
.artifact-list, .preview-pane, .role-summary-band, .comic-panel, .profile-panel { border: 1px solid var(--border); background: var(--bg-secondary); border-radius: var(--radius); padding: 16px; }
.section-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.section-heading h2 { font-size: 15px; }
.section-heading span { color: var(--text-muted); font-size: 12px; }
.artifact-row { width: 100%; display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; text-align: left; border: 1px solid var(--border); background: var(--bg-tertiary); border-radius: var(--radius); padding: 10px; color: var(--text); cursor: pointer; margin-bottom: 8px; }
.artifact-row.active { border-color: var(--accent); }
.artifact-row.loaded { border-left: 3px solid var(--success); }
.artifact-row.missing { border-left: 3px solid var(--warning); }
.artifact-main { display: grid; gap: 4px; min-width: 0; }
.artifact-name { font-size: 13px; font-weight: 700; }
.artifact-desc, .artifact-status { color: var(--text-secondary); font-size: 12px; }
.mini-btn { border: 1px solid var(--border); background: var(--bg); color: var(--text-secondary); border-radius: var(--radius); padding: 6px 9px; cursor: pointer; font-size: 12px; }
.mini-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--text); }
.mini-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.file-preview { height: 430px; overflow: auto; white-space: pre-wrap; word-break: break-word; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); padding: 12px; color: var(--text); font-size: 12px; line-height: 1.55; }
.empty-preview { height: 430px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; border: 1px dashed var(--border); border-radius: var(--radius); color: var(--text-secondary); padding: 24px; }
.empty-preview strong { color: var(--text); margin-bottom: 8px; }

.profile-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.profile-grid label { display: flex; flex-direction: column; gap: 6px; color: var(--text-secondary); font-size: 12px; min-width: 0; }
.profile-grid .wide { grid-column: span 2; }
.textarea-input { width: 100%; border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); border-radius: var(--radius); padding: 9px 10px; font-size: 13px; resize: vertical; line-height: 1.5; }
.textarea-input:focus { outline: none; border-color: var(--accent); }
.profile-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.comic-controls { display: grid; grid-template-columns: 1.5fr 1.5fr 120px auto; gap: 12px; align-items: end; }
.comic-controls label { display: flex; flex-direction: column; gap: 6px; color: var(--text-secondary); font-size: 12px; min-width: 0; }
.select-input, .text-input, .number-input { width: 100%; border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); border-radius: var(--radius); padding: 9px 10px; font-size: 13px; }
.select-input:focus, .text-input:focus, .number-input:focus { outline: none; border-color: var(--accent); }
.comic-error { margin-top: 10px; color: var(--danger); font-size: 13px; }
.comic-output { margin-top: 12px; }
.comic-output pre { max-height: 360px; overflow: auto; white-space: pre-wrap; word-break: break-word; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); padding: 12px; color: var(--text); font-size: 12px; line-height: 1.55; }

.role-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.role-row { display: grid; grid-template-columns: 110px 90px 1fr; gap: 8px; align-items: center; border: 1px solid var(--border); background: var(--bg-tertiary); border-radius: var(--radius); padding: 10px; }
.role-title { font-weight: 700; font-size: 13px; }
.role-provider { color: var(--accent-hover); font-size: 12px; }
.role-model { color: var(--text); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.role-hint { grid-column: 1 / -1; color: var(--text-muted); font-size: 12px; }

@media (max-width: 1280px) {
  .stage-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .workspace-layout { grid-template-columns: 1fr; }
  .comic-controls { grid-template-columns: 1fr 1fr; }
  .profile-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 760px) {
  .studio-header { align-items: flex-start; flex-direction: column; }
  .stage-grid, .role-grid { grid-template-columns: 1fr; }
  .role-row { grid-template-columns: 96px 82px 1fr; }
  .comic-controls { grid-template-columns: 1fr; }
  .profile-grid { grid-template-columns: 1fr; }
  .profile-grid .wide { grid-column: span 1; }
}
</style>
