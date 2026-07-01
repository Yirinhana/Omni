<template>
  <div class="seed-input">
    <div class="page-header">
      <h2>🌱 种子创意</h2>
      <p class="subtitle">输入一个模糊的主题或灵感，让 AI 为你展开整个世界</p>
    </div>

    <div class="input-section">
      <div class="input-card">
        <div class="profile-sync">
          <div>
            <strong>创作中台画像</strong>
            <span>{{ studioProfileStatus }}</span>
          </div>
          <button class="btn-profile" @click="applyStudioProfile" :disabled="!studioProfile">套用画像</button>
        </div>

        <div class="form-group">
          <label>小说标题</label>
          <input v-model="projectTitle" placeholder="给你的作品起个名..." class="title-input" />
        </div>

        <div class="form-group">
          <label>题材类型</label>
          <div class="genre-tags">
            <span v-for="genre in genres" :key="genre" class="genre-tag" :class="{ active: selectedGenre === genre }" @click="selectedGenre = genre">{{ genre }}</span>
          </div>
        </div>

        <div class="form-group">
          <label>核心创意 / 灵感种子</label>
          <textarea v-model="seedPrompt" placeholder="描述你的创意..." rows="6" class="seed-textarea" />
          <span class="char-count">{{ seedPrompt.length }} 字</span>
        </div>

        <div class="form-group">
          <label>期望基调</label>
          <div class="tone-options">
            <label v-for="tone in tones" :key="tone.value" class="tone-label">
              <input type="radio" v-model="selectedTone" :value="tone.value" />
              <span class="tone-text">{{ tone.emoji }} {{ tone.label }}</span>
            </label>
          </div>
        </div>

        <div class="form-group">
          <label>目标总章节数</label>
          <input v-model.number="targetChapters" type="number" min="10" max="500" placeholder="建议 50-200 章" class="title-input" />
          <span class="char-count">番茄小说建议 100 章以上</span>
        </div>

        <div class="form-group">
          <label>主题标签</label>
          <div class="theme-input">
            <input v-model="newTheme" @keyup.enter="addTheme" placeholder="输入标签后按回车..." />
          </div>
          <div class="theme-tags">
            <span v-for="(theme, idx) in themes" :key="idx" class="theme-tag">{{ theme }}<button @click="removeTheme(idx)">&times;</button></span>
          </div>
        </div>

        <button class="btn-generate" @click="generateOutline" :disabled="!canGenerate || isGenerating">
          <span v-if="isGenerating" class="spinner"></span>
          {{ isGenerating ? '✍️ 编剧构思中（实时输出）...' : '🎭 召唤编剧生成大纲' }}
        </button>
      </div>

      <!-- 流式输出区 + 解析后预览（共用同一区域） -->
      <div class="preview-card">
        <!-- 正在生成：流式实时显示 -->
        <template v-if="isStreaming">
          <h3>✍️ 编剧输出中<span class="typing-cursor">|</span></h3>
          <div class="stream-content" v-html="formattedStreamContent"></div>
        </template>

        <!-- 生成完成：有结构化结果 -->
        <template v-else-if="generatedOutline">
          <h3>📋 生成的大纲预览</h3>
          <div class="preview-content">
            <h4>{{ generatedOutline.title }}</h4>
            <p class="preview-premise">{{ generatedOutline.premise }}</p>
            <p v-if="generatedOutline.power_system" class="preview-premise"><strong>金手指：</strong>{{ generatedOutline.power_system }}</p>
            <div class="preview-acts">
              <div v-for="(act, idx) in generatedOutline.acts" :key="idx" class="preview-act">
                <h5>第 {{ idx + 1 }} 卷：{{ act.title }}</h5>
                <p>{{ act.summary }}</p>
                <div v-if="act.chapters && act.chapters.length" class="preview-chapters">
                  <div v-for="ch in act.chapters.slice(0, 5)" :key="ch.number" class="preview-chapter">
                    <span class="ch-num">第{{ ch.number }}章</span>
                    <span class="ch-title">{{ ch.title }}</span>
                    <span v-if="ch.hook" class="ch-hook">🪝 {{ ch.hook }}</span>
                  </div>
                  <div v-if="act.chapters.length > 5" class="ch-more">...还有 {{ act.chapters.length - 5 }} 章</div>
                </div>
              </div>
            </div>
          </div>
          <div class="preview-actions">
            <button class="btn-secondary" @click="regenerate">🔄 重新生成</button>
            <button class="btn-primary" @click="proceedToReview">进入对抗审阅 →</button>
          </div>
        </template>

        <!-- 空状态 -->
        <template v-else>
          <h3>📋 大纲预览</h3>
          <div class="empty-state">
            <p>点击上方按钮，AI 将实时生成大纲</p>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useProjectStore } from '@/stores/project'
import { useAgentStore } from '@/stores/agent'
import { useAgentStream } from '@/composables/useAgentStream'
import { buildArchitectUserPrompt, buildArchitectSystemPrompt } from '@/prompts/agents/seed'
import {
  createDefaultStudioProjectProfile,
  formatStudioProjectProfile,
  formatStudioBibleForPrompt,
  normalizeStudioBible,
  type StudioBible,
  type StudioProjectProfile
} from '@/utils/novelStudioArchitecture'
import { readSharedFile } from '@/api/ipc'

const router = useRouter()
const projectStore = useProjectStore()
const agentStore = useAgentStore()
const { content: streamContent, isStreaming, error: streamError, invokeStream, cleanup } = useAgentStream()

const projectTitle = ref('')
const selectedGenre = ref('')
const seedPrompt = ref('')
const selectedTone = ref('serious')
const targetChapters = ref(100)
const newTheme = ref('')
const themes = ref<string[]>([])
const isGenerating = ref(false)
const generatedOutline = ref<any>(null)
const studioProfile = ref<StudioProjectProfile | null>(null)
const studioProfileStatus = ref('未发现已保存画像')
const studioBible = ref<StudioBible | null>(null)

const genres = ['玄幻', '仙侠', '科幻', '都市', '历史', '悬疑', '言情', '无限流', '末日', '其他']

const tones = [
  { value: 'dark', label: '黑暗深沉', emoji: '🌑' },
  { value: 'serious', label: '严肃正剧', emoji: '📜' },
  { value: 'balanced', label: '平衡写实', emoji: '⚖️' },
  { value: 'light', label: '轻松明快', emoji: '☀️' },
  { value: 'epic', label: '史诗宏大', emoji: '🏔️' }
]

const studioProfilePrompt = computed(() => studioProfile.value ? formatStudioProjectProfile(studioProfile.value) : '')
const studioBiblePrompt = computed(() => studioBible.value ? formatStudioBibleForPrompt(studioBible.value) : '')

const canGenerate = computed(() => {
  return projectTitle.value && selectedGenre.value && seedPrompt.value.length >= 10
})

// 流式内容带打字机光标
const formattedStreamContent = computed(() => {
  return streamContent.value.replace(/\n/g, '<br>') + '<span class="blink">▊</span>'
})

function normalizeActs(rawActs: any[]): any[] {
  return rawActs.map((act: any, i: number) => {
    const chapters = Array.isArray(act.chapters)
      ? act.chapters.map((ch: any, j: number) => ({
          number: ch.number || j + 1,
          title: ch.title || `第${j + 1}章`,
          summary: ch.summary || '',
          hook: ch.hook || '',
          cool_point: ch.cool_point || '',
        }))
      : []
    return {
      id: String(i + 1),
      number: i + 1,
      title: act.title || `第${i + 1}幕`,
      summary: act.summary || (chapters.length ? `共 ${chapters.length} 章` : ''),
      detail: act.detail || '',
      chapters,
      scenes: [],
    }
  })
}

function buildOutlinePrompt() {
  const genre = selectedGenre.value || '都市'
  const tone = tones.find(t => t.value === selectedTone.value)?.label || '严肃正剧'
  const themeText = themes.value.length ? themes.value.join('、') : '无'

  return buildArchitectUserPrompt({
    title: projectTitle.value,
    genre,
    tone,
    themes: themeText,
    targetChapters: targetChapters.value,
    seedPrompt: seedPrompt.value,
    projectProfile: studioProfilePrompt.value,
    bible: studioBiblePrompt.value
  })
}

async function loadStudioProfile() {
  try {
    const raw = await readSharedFile('studio_project_profile.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioProfile.value = { ...createDefaultStudioProjectProfile(), ...JSON.parse(raw) }
      studioProfileStatus.value = '已加载，生成时会自动注入'
      return
    }
  } catch {
    // 初次使用可能还没有保存画像。
  }
  studioProfile.value = null
  studioProfileStatus.value = '未发现已保存画像'
}

async function loadStudioBible() {
  try {
    const raw = await readSharedFile('studio_bible.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioBible.value = normalizeStudioBible(JSON.parse(raw))
      return
    }
  } catch { /* 未创建设定圣经是正常状态 */ }
  studioBible.value = null
}

function applyStudioProfile() {
  const profile = studioProfile.value
  if (!profile) return
  if (profile.title) projectTitle.value = profile.title
  if (profile.genre) {
    const matchedGenre = genres.find(genre => profile.genre.includes(genre))
    selectedGenre.value = matchedGenre || '其他'
    if (!matchedGenre && !themes.value.includes(profile.genre)) themes.value.push(profile.genre)
  }
  if (profile.targetChapters) targetChapters.value = profile.targetChapters
  if (profile.styleGuide && !themes.value.includes(profile.styleGuide)) themes.value.push(profile.styleGuide)
  if (profile.readerPromise && !seedPrompt.value.includes(profile.readerPromise)) {
    seedPrompt.value = seedPrompt.value.trim()
      ? `${seedPrompt.value.trim()}\n\n读者承诺：${profile.readerPromise}`
      : profile.readerPromise
  }
  studioProfileStatus.value = '已套用到当前表单'
}

function addTheme() {
  if (newTheme.value && !themes.value.includes(newTheme.value)) {
    themes.value.push(newTheme.value)
    newTheme.value = ''
  }
}

function removeTheme(idx: number) {
  themes.value.splice(idx, 1)
}

async function generateOutline() {
  if (!canGenerate.value) return
  isGenerating.value = true
  generatedOutline.value = null
  agentStore.setAgentStatus('architect', 'working')
  projectStore.setProcessing(true, '编剧正在构思世界观...')

  try {
    projectStore.createProject(projectTitle.value, selectedGenre.value)

    // 组装网文专用 prompt：把题材、基调、标签都注入，让模型按番茄风格出大纲
    const enrichedPrompt = buildOutlinePrompt()

    // invokeStream 现在会等到流结束后才 resolve，同时 isStreaming 自动管理
    const result = await invokeStream('Architect', {
      system: buildArchitectSystemPrompt(),
      messages: [{ role: 'user', content: enrichedPrompt }],
      temperature: 0.8,
      maxTokens: 4000
    })

    if (result.usage) projectStore.addApiUsage(result.usage)

    if (!result.success) {
      console.error('[SeedInput] 流式调用失败:', result.error)
      projectStore.setProcessing(false)
      return
    }

    // 流已结束，直接取完整内容
    const raw = streamContent.value.trim()
    // 去掉可能的 markdown 代码块
    const jsonStr = raw.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim()

    try {
      const parsed = JSON.parse(jsonStr)
      generatedOutline.value = parsed

      // 同步到 projectStore，让后续流程能拿到 genre/tone/themes/power_system
      projectStore.updateOutline({
        title: parsed.title || projectTitle.value,
        premise: parsed.premise || seedPrompt.value,
        genre: parsed.genre || selectedGenre.value,
        tone: parsed.tone || selectedTone.value,
        themes: Array.isArray(parsed.themes) ? parsed.themes : themes.value,
        power_system: parsed.power_system || '',
        target_chapters: parsed.target_chapters || targetChapters.value,
        acts: normalizeActs(parsed.acts || []),
        version: 1,
      })
    } catch {
      // JSON 解析失败，展示原文
      generatedOutline.value = {
        title: projectTitle.value,
        premise: seedPrompt.value,
        acts: [
          { id: '1', number: 1, title: '输出', summary: jsonStr.substring(0, 200) + '...' }
        ]
      }
    }

    projectStore.setProcessing(false)
  } catch (error: any) {
    console.error('[SeedInput] 调用异常:', error)
    projectStore.setProcessing(false)
  } finally {
    isGenerating.value = false
    // isStreaming 已由 useAgentStream 内部的 done/error 事件管理，不在此处强制改
    agentStore.setAgentStatus('architect', 'idle')
  }
}

function regenerate() {
  generatedOutline.value = null
  generateOutline()
}

function proceedToReview() {
  router.push('/phase1/adversarial')
}

onMounted(() => {
  loadStudioProfile()
  loadStudioBible()
})

onUnmounted(() => {
  cleanup()
})
</script>

<style scoped>
.seed-input { max-width: 900px; margin: 0 auto; }
.page-header { text-align: center; margin-bottom: 32px; }
.page-header h2 { font-size: 24px; font-weight: 700; color: var(--text); margin-bottom: 8px; }
.subtitle { color: var(--text-secondary); font-size: 14px; }

.input-section { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
@media (max-width: 900px) { .input-section { grid-template-columns: 1fr; } }

.input-card, .preview-card { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 24px; }
.preview-card { max-height: 600px; overflow-y: auto; }

.profile-sync {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
  padding: 12px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.profile-sync strong { display: block; color: var(--text); font-size: 13px; margin-bottom: 4px; }
.profile-sync span { color: var(--text-muted); font-size: 12px; line-height: 1.4; }
.btn-profile {
  flex: 0 0 auto;
  padding: 8px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
}
.btn-profile:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-profile:hover:not(:disabled) { background: var(--accent); color: white; }

.form-group { margin-bottom: 20px; }
.form-group label { display: block; font-size: 13px; font-weight: 500; color: var(--text); margin-bottom: 8px; }

.title-input, .seed-textarea, .theme-input input { width: 100%; padding: 12px; background: var(--bg-tertiary); border: 1px solid var(--border); border-radius: var(--radius); color: var(--text); font-size: 14px; transition: border-color 0.15s; font-family: inherit; }
.title-input:focus, .seed-textarea:focus, .theme-input input:focus { outline: none; border-color: var(--accent); }
.seed-textarea { resize: vertical; min-height: 120px; line-height: 1.6; }
.char-count { display: block; text-align: right; font-size: 12px; color: var(--text-muted); margin-top: 4px; }

.genre-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.genre-tag { padding: 6px 14px; background: var(--bg-tertiary); border: 1px solid var(--border); border-radius: var(--radius); font-size: 13px; color: var(--text-secondary); cursor: pointer; transition: border-color 0.15s, color 0.15s; font-family: var(--font-serif); letter-spacing: 0.05em; }
.genre-tag:hover { border-color: var(--accent); }
.genre-tag.active { background: var(--accent); border-color: var(--accent); color: white; }

.tone-options { display: flex; flex-wrap: wrap; gap: 12px; }
.tone-label { display: flex; align-items: center; gap: 6px; padding: 8px 12px; background: var(--bg-tertiary); border: 1px solid var(--border); border-radius: var(--radius); cursor: pointer; }
.tone-label:hover { border-color: var(--accent); }
.tone-label input { display: none; }
.tone-label input:checked + .tone-text { color: var(--accent); }
.tone-text { font-size: 13px; color: var(--text-secondary); }

.theme-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.theme-tag { display: flex; align-items: center; gap: 4px; padding: 4px 10px; background: var(--accent); border-radius: var(--radius); font-size: 12px; color: var(--paper, #f6f1e6); }
.theme-tag button { background: none; border: none; color: inherit; cursor: pointer; font-size: 14px; padding: 0; }

.btn-generate { width: 100%; padding: 14px; background: var(--accent); border: none; border-radius: var(--radius); color: var(--paper, #f6f1e6); font-size: 15px; font-weight: 500; cursor: pointer; transition: background 0.15s; display: flex; align-items: center; justify-content: center; gap: 8px; font-family: var(--font-serif); letter-spacing: 0.1em; }
.btn-generate:hover:not(:disabled) { background: var(--accent-hover); }
.btn-generate:disabled { opacity: 0.6; cursor: not-allowed; }

.spinner { width: 16px; height: 16px; border: 2px solid rgba(255,255,255,0.3); border-top-color: white; border-radius: 50%; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* 流式输出样式 */
.stream-content {
  font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace;
  font-size: 13px;
  line-height: 1.8;
  color: var(--architect, #f59e0b);
  background: var(--bg-tertiary);
  border-radius: var(--radius);
  padding: 16px;
  min-height: 200px;
  white-space: pre-wrap;
  word-break: break-all;
}

.typing-cursor {
  display: inline-block;
  animation: blink 1s step-end infinite;
  color: var(--architect, #f59e0b);
  margin-left: 2px;
}

.blink {
  display: inline-block;
  animation: blink 0.7s step-end infinite;
  color: var(--architect, #f59e0b);
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

/* 预览样式 */
.preview-card h3 { font-size: 14px; color: var(--text); margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 8px; }
.preview-content h4 { font-size: 18px; color: var(--text); margin-bottom: 12px; }
.preview-premise { color: var(--text-secondary); font-size: 14px; line-height: 1.6; margin-bottom: 20px; padding: 12px; background: var(--bg-tertiary); border-radius: var(--radius); }
.preview-act { margin-bottom: 16px; padding: 12px; background: var(--bg-tertiary); border-radius: var(--radius); }
.preview-act h5 { font-size: 13px; color: var(--accent); margin-bottom: 6px; }
.preview-act p { font-size: 12px; color: var(--text-secondary); line-height: 1.5; }
.preview-chapters { margin-top: 8px; padding-left: 12px; border-left: 2px solid var(--border); }
.preview-chapter { display: flex; gap: 8px; font-size: 12px; margin-bottom: 4px; flex-wrap: wrap; }
.ch-num { color: var(--text-muted); white-space: nowrap; }
.ch-title { color: var(--text); }
.ch-hook { color: var(--accent); font-size: 11px; }
.ch-more { font-size: 11px; color: var(--text-muted); margin-top: 4px; }

.preview-actions { display: flex; gap: 12px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
.btn-secondary, .btn-primary { flex: 1; padding: 10px; border-radius: var(--radius); font-size: 13px; cursor: pointer; }
.btn-secondary { background: var(--bg-terary); border: 1px solid var(--border); color: var(--text); }
.btn-primary { background: var(--accent); border: none; color: white; }
.btn-primary:hover { background: var(--accent-hover); }

.empty-state { display: flex; align-items: center; justify-content: center; min-height: 200px; }
.empty-state p { color: var(--text-muted); font-size: 14px; }
</style>
