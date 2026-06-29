<template>
  <div class="studio-page">
    <header class="studio-header">
      <div>
        <h1>创作中台</h1>
        <p>从灵感、设定、长纲、章节正文到 AI 漫剧提示词的总控台。</p>
      </div>
      <div class="header-actions">
        <button class="btn" @click="$router.push('/config')">模型配置</button>
        <button class="btn primary" @click="refreshArtifacts" :disabled="loading">{{ loading ? '刷新中' : '刷新文件' }}</button>
      </div>
    </header>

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
          <span>{{ loadedCount }}/{{ artifacts.length }} 可读</span>
        </div>
        <button
          v-for="artifact in artifactStates"
          :key="artifact.key"
          class="artifact-row"
          :class="{ active: selectedKey === artifact.key, loaded: artifact.loaded, missing: artifact.error }"
          @click="selectArtifact(artifact.key)"
        >
          <span class="artifact-name">{{ artifact.label }}</span>
          <span class="artifact-desc">{{ artifact.description }}</span>
          <span class="artifact-status">{{ artifact.loaded ? artifact.summary : artifact.error || '未读取' }}</span>
        </button>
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
import { invoke } from '@tauri-apps/api/core'
import { PROVIDER_PRESETS, useFactoryConfigStore, type FactoryRoleKey } from '@/stores/factoryConfig'
import { STUDIO_ARTIFACTS, STUDIO_STAGES, type StudioArtifact } from '@/utils/novelStudioArchitecture'

interface ArtifactState extends StudioArtifact {
  loaded: boolean
  error: string
  content: string
  summary: string
}

const configStore = useFactoryConfigStore()
const stages = STUDIO_STAGES
const artifacts = STUDIO_ARTIFACTS
const loading = ref(false)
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
  visualPromptDesigner: '视觉提示词'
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
  visualPromptDesigner: '产出画面/角色提示词'
}

const selectedArtifact = computed(() => artifactStates.value.find(item => item.key === selectedKey.value))
const loadedCount = computed(() => artifactStates.value.filter(item => item.loaded).length)
const roleRows = computed(() => Object.entries(configStore.config.roles).map(([key, cfg]) => ({
  key,
  label: roleLabel(key as FactoryRoleKey),
  provider: cfg.provider,
  model: cfg.model,
  hint: roleHints[key as FactoryRoleKey] || '生产角色'
})))

onMounted(async () => {
  await configStore.loadConfig()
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

async function readArtifact(artifact: StudioArtifact): Promise<string> {
  if (artifact.source === 'script') return await invoke<string>('load_script_factory_state')
  if (artifact.source === 'production') return await invoke<string>('load_production_factory_state')
  if (artifact.source === 'refinery') return await invoke<string>('load_refinery_state')
  return await invoke<string>('read_shared_file', { filename: artifact.filename })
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
  loading.value = false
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

.studio-band, .role-summary-band { margin-bottom: 18px; }
.stage-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.stage-panel { position: relative; min-height: 210px; border: 1px solid var(--border); background: var(--bg-secondary); border-radius: var(--radius); padding: 16px; }
.stage-index { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--accent); color: #fff; font-weight: 700; font-size: 13px; margin-bottom: 12px; }
.stage-panel h2 { font-size: 15px; margin-bottom: 8px; }
.stage-panel p { color: var(--text-secondary); font-size: 13px; min-height: 44px; }
.role-strip { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.role-chip { border: 1px solid var(--border); background: var(--bg-tertiary); color: var(--text); border-radius: 14px; padding: 4px 9px; font-size: 12px; cursor: pointer; }
.output-line { color: var(--accent-hover); font-size: 12px; margin-bottom: 10px; }
.stage-panel footer { color: var(--text-muted); font-size: 12px; }

.workspace-layout { display: grid; grid-template-columns: 380px 1fr; gap: 16px; margin-bottom: 18px; }
.artifact-list, .preview-pane, .role-summary-band { border: 1px solid var(--border); background: var(--bg-secondary); border-radius: var(--radius); padding: 16px; }
.section-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.section-heading h2 { font-size: 15px; }
.section-heading span { color: var(--text-muted); font-size: 12px; }
.artifact-row { width: 100%; display: grid; gap: 4px; text-align: left; border: 1px solid var(--border); background: var(--bg-tertiary); border-radius: var(--radius); padding: 10px; color: var(--text); cursor: pointer; margin-bottom: 8px; }
.artifact-row.active { border-color: var(--accent); }
.artifact-row.loaded { border-left: 3px solid var(--success); }
.artifact-row.missing { border-left: 3px solid var(--warning); }
.artifact-name { font-size: 13px; font-weight: 700; }
.artifact-desc, .artifact-status { color: var(--text-secondary); font-size: 12px; }
.file-preview { height: 430px; overflow: auto; white-space: pre-wrap; word-break: break-word; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); padding: 12px; color: var(--text); font-size: 12px; line-height: 1.55; }
.empty-preview { height: 430px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; border: 1px dashed var(--border); border-radius: var(--radius); color: var(--text-secondary); padding: 24px; }
.empty-preview strong { color: var(--text); margin-bottom: 8px; }

.role-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.role-row { display: grid; grid-template-columns: 110px 90px 1fr; gap: 8px; align-items: center; border: 1px solid var(--border); background: var(--bg-tertiary); border-radius: var(--radius); padding: 10px; }
.role-title { font-weight: 700; font-size: 13px; }
.role-provider { color: var(--accent-hover); font-size: 12px; }
.role-model { color: var(--text); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.role-hint { grid-column: 1 / -1; color: var(--text-muted); font-size: 12px; }

@media (max-width: 1280px) {
  .stage-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .workspace-layout { grid-template-columns: 1fr; }
}

@media (max-width: 760px) {
  .studio-header { align-items: flex-start; flex-direction: column; }
  .stage-grid, .role-grid { grid-template-columns: 1fr; }
  .role-row { grid-template-columns: 96px 82px 1fr; }
}
</style>
