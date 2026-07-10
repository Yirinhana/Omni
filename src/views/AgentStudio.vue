<template>
  <div class="agent-studio">
    <!-- 左栏：书架 -->
    <aside class="shelf">
      <h3>书架</h3>
      <div class="book current" v-if="state.seed">
        <div class="book-title">{{ state.outline?.title || state.seed.title || '进行中' }}</div>
        <div class="book-meta">{{ state.chapters.length }}/{{ state.totalChapters || '?' }} 章 · {{ phaseText }}</div>
      </div>
      <div class="book empty" v-else>还没开书 · 跟主理人说一句话就行</div>
      <div class="book archived" v-for="b in libraryBooks" :key="b.id || b.title" @click="$router.push('/reader')">
        <div class="book-title">{{ b.title || '未命名' }}</div>
        <div class="book-meta">藏本 · 点击去阅读器</div>
      </div>
    </aside>

    <!-- 中栏：对话流 -->
    <main class="chat">
      <!-- 跑批常驻进度条 -->
      <div class="progress-strip" v-if="showProgress">
        <span class="phase">{{ phaseText }}</span>
        <div class="bar"><div class="fill" :style="{ width: Math.round(state.progress * 100) + '%' }"></div></div>
        <span class="nums">{{ state.chapters.length }}/{{ state.totalChapters }} 章</span>
        <button v-if="isRunning" @click="auto.pause()">暂停</button>
        <button v-else-if="canResume" @click="auto.resume()">继续</button>
      </div>

      <!-- 资产预览覆盖层 -->
      <div class="preview" v-if="previewTitle">
        <div class="preview-head">
          <strong>{{ previewTitle }}</strong>
          <button @click="previewTitle = ''; previewText = ''">关闭</button>
        </div>
        <pre class="preview-body">{{ previewText }}</pre>
      </div>

      <div class="messages" ref="messagesEl" v-show="!previewTitle">
        <div v-for="m in chat.messages.value" :key="m.id" class="msg" :class="m.role">
          <div class="bubble">
            <div class="text">{{ m.text }}</div>
            <!-- seed 确认卡 -->
            <div class="seed-card" v-if="m.seedDraft">
              <div class="seed-row"><span>种子句</span><b>{{ m.seedDraft.seedSentence }}</b></div>
              <div class="seed-row"><span>题材</span><b>{{ m.seedDraft.genre }}</b></div>
              <div class="seed-row"><span>章数</span><b>{{ m.seedDraft.targetChapters }}</b></div>
              <div class="seed-row"><span>每章字数</span><b>{{ m.seedDraft.targetWordsPerChapter || 2500 }}</b></div>
              <div class="seed-row"><span>风格档</span><b>{{ m.seedDraft.marketStyle || 'tomato' }}</b></div>
              <div class="seed-actions" v-if="chat.pendingSeed.value">
                <button class="primary" @click="chat.confirmSeed()">确认发车</button>
                <button @click="chat.sendUserMessage('种子还要改一下')">还要改</button>
              </div>
            </div>
            <div class="opts" v-if="m.options?.length && isLastMessage(m.id)">
              <button v-for="o in m.options" :key="o.label" @click="chat.clickOption(o)">{{ o.label }}</button>
            </div>
          </div>
        </div>
        <div class="msg assistant" v-if="chat.busy.value"><div class="bubble thinking">主理人思考中…</div></div>
      </div>

      <div class="composer" v-show="!previewTitle">
        <textarea
          v-model="draft"
          rows="2"
          placeholder="跟主理人说点什么…（Enter 发送，Shift+Enter 换行）"
          @keydown.enter.exact.prevent="send"
        ></textarea>
        <button class="send" :disabled="chat.busy.value || !draft.trim()" @click="send">发送</button>
      </div>
    </main>

    <!-- 右栏：作品资产 -->
    <aside class="assets">
      <h3>作品资产</h3>
      <div class="asset" @click="openBible">设定圣经</div>
      <div class="asset" v-if="state.canon" @click="openCanon">故事圣经（{{ state.canon.cards.length }} 卡）</div>
      <div class="asset" v-if="state.worldState" @click="openWorldState">世界状态</div>
      <details v-if="state.volumes.length" open>
        <summary>卷纲（{{ state.volumes.length }} 卷）</summary>
        <div class="asset sub" v-for="(v, i) in state.volumes" :key="v.number" @click="openVolume(i)">
          第 {{ v.number }} 卷 {{ v.title }}{{ v.chapters?.length ? '' : ' · 未展开' }}
        </div>
      </details>
      <details v-if="state.chapters.length">
        <summary>章节（{{ state.chapters.length }}）</summary>
        <div class="asset sub" v-for="c in recentChapters" :key="c.index" @click="openChapter(c.index)">
          第 {{ c.index + 1 }} 章 {{ c.title }}
        </div>
        <div class="asset sub hint" v-if="state.chapters.length > 30" @click="$router.push('/reader')">全部章节去藏本看…</div>
      </details>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useAutoNovel } from '@/composables/useAutoNovel'
import { useAgentChat } from '@/composables/useAgentChat'
import { readSharedFile } from '@/api/ipc'

const auto = useAutoNovel()
const chat = useAgentChat()
const state = auto.state
const isRunning = auto.isRunning
const canResume = auto.canResume

const draft = ref('')
const previewTitle = ref('')
const previewText = ref('')
const libraryBooks = ref<Array<{ id?: string; title?: string }>>([])
const messagesEl = ref<HTMLElement | null>(null)

const PHASE_TEXT: Record<string, string> = {
  idle: '空闲', 'building-world': '构建世界', 'building-canon': '定稿圣经',
  'awaiting-canon-review': '圣经待检阅', 'planning-outline': '规划卷纲',
  'expanding-volume': '展开章纲', 'writing-chapters': '逐章写作',
  'awaiting-volume-review': '本卷待检阅', completed: '已完本',
  error: '出错', 'insufficient-balance': '余额不足', paused: '已暂停'
}
const phaseText = computed(() => PHASE_TEXT[state.value.phase] || state.value.phase)
const showProgress = computed(() => state.value.phase !== 'idle' && state.value.phase !== 'completed')
const recentChapters = computed(() => state.value.chapters.slice(-30))

function isLastMessage(id: string): boolean {
  const list = chat.messages.value
  return list.length > 0 && list[list.length - 1].id === id
}

function send() {
  const t = draft.value.trim()
  if (!t) return
  draft.value = ''
  void chat.sendUserMessage(t)
}

async function openBible() {
  try {
    const raw = await readSharedFile('studio_bible.json')
    previewTitle.value = '设定圣经'
    previewText.value = raw && raw.trim() !== '{}' ? raw : '（还没有设定圣经）'
  } catch { previewTitle.value = '设定圣经'; previewText.value = '（读取失败）' }
}
function openCanon() {
  previewTitle.value = '故事圣经'
  previewText.value = JSON.stringify(state.value.canon, null, 2)
}
function openWorldState() {
  previewTitle.value = '世界状态'
  previewText.value = JSON.stringify(state.value.worldState, null, 2)
}
function openVolume(i: number) {
  const v = state.value.volumes[i]
  previewTitle.value = `第 ${v.number} 卷《${v.title}》卷纲`
  previewText.value = [
    `开篇：${v.opening}`, `中转：${v.midpoint}`, `高潮：${v.climax}`, `卷末钩子：${v.hook_to_next}`,
    `关键角色：${v.key_characters.join('、')}`, `核心冲突：${v.key_conflicts.join('、')}`,
    v.chapters?.length ? `\n已展开 ${v.chapters.length} 章：\n${v.chapters.map((c: any) => `${c.number}. ${c.title}`).join('\n')}` : '\n（章纲未展开）'
  ].join('\n')
}
function openChapter(index: number) {
  const c = state.value.chapters.find((x: any) => x.index === index)
  if (!c) return
  previewTitle.value = `第 ${index + 1} 章《${c.title}》（${c.wordCount} 字）`
  previewText.value = c.content || '（本章生成失败，无正文）'
}

watch(() => chat.messages.value.length, async () => {
  await nextTick()
  messagesEl.value?.scrollTo({ top: messagesEl.value.scrollHeight })
})

onMounted(async () => {
  await auto.loadPersistedState()
  await chat.loadChatState()
  try {
    const raw = await readSharedFile('library_index.json')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) libraryBooks.value = parsed
    else if (Array.isArray(parsed?.books)) libraryBooks.value = parsed.books
  } catch { /* 没有藏本索引是正常状态 */ }
})
</script>

<style scoped>
.agent-studio {
  display: grid;
  grid-template-columns: 200px 1fr 240px;
  gap: 12px;
  height: calc(100vh - 90px);
  padding: 12px;
}
.shelf, .assets {
  background: var(--paper, var(--bg));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 12px;
  overflow-y: auto;
}
.shelf h3, .assets h3 {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 14px;
  color: var(--ink, var(--text));
}
.book {
  padding: 8px;
  border-radius: var(--radius);
  margin-bottom: 8px;
  border: 1px solid transparent;
}
.book.current { border-color: var(--accent); }
.book.archived { cursor: pointer; opacity: 0.8; }
.book.empty { color: var(--ink-muted, var(--text-muted)); font-size: 12px; opacity: 0.7; }
.book-title { font-size: 13px; color: var(--ink, var(--text)); }
.book-meta { font-size: 11px; color: var(--ink-muted, var(--text-muted)); opacity: 0.7; margin-top: 2px; }
.chat {
  display: flex;
  flex-direction: column;
  background: var(--paper, var(--bg));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.progress-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
  color: var(--ink, var(--text));
}
.progress-strip .bar {
  flex: 1;
  height: 4px;
  background: var(--paper-deep, var(--bg-tertiary));
  border-radius: var(--radius);
  overflow: hidden;
}
.progress-strip .fill { height: 100%; background: var(--accent); }
.progress-strip button {
  font-size: 12px;
  padding: 2px 10px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}
.messages { flex: 1; overflow-y: auto; padding: 16px; }
.msg { display: flex; margin-bottom: 12px; }
.msg.user { justify-content: flex-end; }
.msg .bubble {
  max-width: 78%;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink, var(--text));
  background: var(--paper-deep, var(--bg-tertiary));
  border: 1px solid var(--border);
  white-space: pre-wrap;
}
.msg.user .bubble { background: var(--accent); color: var(--paper, var(--bg)); border-color: var(--accent); }
.msg.note .bubble { font-size: 12px; opacity: 0.75; border-style: dashed; }
.bubble.thinking { opacity: 0.6; font-style: italic; }
.opts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.opts button, .seed-actions button {
  font-size: 12px;
  padding: 4px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}
.seed-actions button.primary { background: var(--accent); color: var(--paper, var(--bg)); }
.seed-card {
  margin-top: 8px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 12px;
}
.seed-row { display: flex; gap: 8px; margin-bottom: 4px; }
.seed-row span { opacity: 0.6; min-width: 60px; }
.seed-actions { display: flex; gap: 8px; margin-top: 8px; }
.composer {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--border);
}
.composer textarea {
  flex: 1;
  resize: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--paper, var(--bg));
  color: var(--ink, var(--text));
  font-family: var(--font-sans);
  font-size: 14px;
  padding: 8px;
}
.composer .send {
  align-self: flex-end;
  padding: 8px 18px;
  border: none;
  border-radius: var(--radius);
  background: var(--accent);
  color: var(--paper, var(--bg));
  cursor: pointer;
}
.composer .send:disabled { opacity: 0.4; cursor: default; }
.preview { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  color: var(--ink, var(--text));
}
.preview-head button {
  font-size: 12px;
  padding: 2px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink, var(--text));
  cursor: pointer;
}
.preview-body {
  flex: 1;
  overflow-y: auto;
  margin: 0;
  padding: 12px;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.8;
  color: var(--ink, var(--text));
  white-space: pre-wrap;
}
.asset {
  padding: 6px 8px;
  font-size: 13px;
  color: var(--ink, var(--text));
  border-radius: var(--radius);
  cursor: pointer;
}
.asset:hover { background: var(--paper-deep, var(--bg-tertiary)); }
.asset.sub { font-size: 12px; padding-left: 16px; }
.asset.hint { opacity: 0.6; }
.assets details summary {
  font-size: 13px;
  color: var(--ink, var(--text));
  cursor: pointer;
  padding: 6px 8px;
}
@media (max-width: 1100px) {
  .agent-studio { grid-template-columns: 1fr; }
  .shelf, .assets { display: none; }
}
</style>
