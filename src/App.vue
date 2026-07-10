<template>
  <div class="app-shell">
    <!-- 无边框窗口：顶部隐形拖拽条 + 右上角窗口控制钮 -->
    <div class="titlebar-drag" data-tauri-drag-region></div>
    <div class="window-controls">
      <button class="wc-btn" @click="winMinimize" title="最小化">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
      <button class="wc-btn" @click="winToggleMaximize" title="最大化/还原">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="1"/></svg>
      </button>
      <button class="wc-btn wc-close" @click="winClose" title="关闭">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
    </div>
    <!-- Mobile hamburger -->
    <button class="hamburger-btn" @click="mobileNavOpen = !mobileNavOpen" aria-label="打开菜单">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
    </button>
    <div class="sidebar-overlay" :class="{ open: mobileNavOpen }" @click="mobileNavOpen = false"></div>

    <aside class="sidebar" :class="{ open: mobileNavOpen }">
      <router-link to="/" class="sidebar-logo" @click="mobileNavOpen = false">
        <span class="logo-seal" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="22" height="22">
            <rect x="1.5" y="1.5" width="29" height="29" fill="none" stroke="currentColor" stroke-width="2.5" />
            <text x="16" y="22" text-anchor="middle" font-family="'Noto Serif SC', serif" font-size="18" font-weight="700" fill="currentColor">演</text>
          </svg>
        </span>
        <span class="logo-text-group">
          <span class="logo-text">NovGen</span>
          <span class="logo-subtext">听雪庐</span>
        </span>
      </router-link>

      <nav class="sidebar-nav">
        <div class="nav-section-label">任务</div>
        <button type="button" class="nav-item nav-item-new" @click="startNewBook">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span class="nav-label">新建</span>
        </button>
        <router-link to="/" class="nav-item" :class="{ active: route.path === '/' }" @click="mobileNavOpen = false">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <span class="nav-label">{{ currentTaskTitle }}</span>
          <span v-if="taskInProgress" class="nav-dot"></span>
        </router-link>

        <div class="nav-divider"></div>
        <div class="nav-section-label">工具</div>

        <router-link
          v-for="item in toolNav"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ active: route.path === item.path }"
          @click="mobileNavOpen = false"
        >
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" v-html="item.icon"></svg>
          <span class="nav-label">{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="sidebar-cost" v-if="projectStore.apiUsage.totalTokens > 0">
        <span class="cost-value">¥{{ projectStore.apiUsage.estimatedCost.toFixed(2) }}</span>
        <span class="cost-sep">·</span>
        <span class="cost-tokens">{{ projectStore.apiUsage.totalTokens.toLocaleString() }} tok</span>
      </div>

      <div class="sidebar-footer">
        <button class="theme-toggle" @click="toggleTheme" :title="theme === 'dark' ? '切换日间' : '切换夜读'">
          <svg v-if="theme === 'dark'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
        </button>
      </div>
    </aside>

    <main class="app-main">
      <!-- ★ keep-alive 保持组件状态，切换路由时不卸载，流式输出不会被中断 -->
      <router-view v-slot="{ Component }">
        <keep-alive :include="['AdversarialReview', 'DirectorControl', 'ChapterRenderer', 'RefineryControl', 'AgentHome']">
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProjectStore } from '@/stores/project'
import { useAutoNovel } from '@/composables/useAutoNovel'
import { getCurrentWindow } from '@tauri-apps/api/window'

// 无边框窗口控制（浏览器 dev 环境下调用会失败，静默吞掉）
function winMinimize() { try { void getCurrentWindow().minimize() } catch { /* 非 Tauri 环境 */ } }
function winToggleMaximize() { try { void getCurrentWindow().toggleMaximize() } catch { /* 非 Tauri 环境 */ } }
function winClose() { try { void getCurrentWindow().close() } catch { /* 非 Tauri 环境 */ } }
// ★ 直连 MiniMax API 后不再需要 Gateway/Agent 管理

const route = useRoute()
const router = useRouter()
const projectStore = useProjectStore()
const auto = useAutoNovel()

const mobileNavOpen = ref(false)

function startNewBook() {
  mobileNavOpen.value = false
  router.push('/')
  window.dispatchEvent(new CustomEvent('novgen:new-book'))
}

// 砚秋 navigate_view 工具：带公子去指定页面（白名单同 utils/agentActions.ts::NAVIGABLE_VIEWS）
function handleAgentNavigate(e: Event) {
  const view = (e as CustomEvent<string>).detail
  if (typeof view !== 'string' || !view) return
  router.push(`/${view}`)
}

onMounted(() => {
  window.addEventListener('novgen:navigate', handleAgentNavigate)
})
onUnmounted(() => {
  window.removeEventListener('novgen:navigate', handleAgentNavigate)
})

const theme = ref<'light' | 'dark'>(
  (document.documentElement.getAttribute('data-theme') as 'light' | 'dark') || 'light'
)

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', theme.value)
  try { localStorage.setItem('omni-theme', theme.value) } catch (e) { /* ignore */ }
}

const currentTaskTitle = computed(() => {
  const s = auto.state.value
  if (!s.seed) return '新建任务'
  return s.outline?.title || s.seed.title || s.seed.seedSentence?.slice(0, 12) || '进行中'
})

const taskInProgress = computed(() => {
  const p = auto.state.value.phase
  return p !== 'idle' && p !== 'completed'
})

const toolNav = [
  {
    path: '/reader',
    label: '藏本',
    icon: '<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>'
  },
  {
    path: '/refinery',
    label: '精修',
    icon: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>'
  },
  {
    path: '/health',
    label: '校勘',
    icon: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>'
  },
  {
    path: '/config',
    label: '设色',
    icon: '<circle cx="13.5" cy="6.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="10.5" r="0.5" fill="currentColor"/><circle cx="8.5" cy="7.5" r="0.5" fill="currentColor"/><circle cx="6.5" cy="12.5" r="0.5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 011.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>'
  },
  {
    path: '/settings',
    label: '设置',
    icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>'
  }
]
</script>

<style>
/* 文人书斋 · 日间 —— 宣纸 + 松烟墨 + 朱砂 */
:root,
:root[data-theme='light'] {
  --bg:            #f6f1e6;   /* 宣纸底 */
  --bg-secondary:  #efe8d8;   /* 次级面 */
  --bg-tertiary:   #e6dcc4;   /* 卡片凹陷 */
  --surface:       #ede4cd;
  --border:        #cbbf9f;   /* 界格线 */
  --border-strong: #a8996f;
  --text:          #1a1613;   /* 松烟墨 */
  --text-secondary:#453b30;
  --text-muted:    #8a7d68;
  --accent:        #8c2a1a;   /* 朱砂 */
  --accent-hover:  #a83c2a;   /* 印章红 */
  --accent-subtle: rgba(140,42,26,0.08);
  --success:       #4a6b5c;   /* 青瓷 */
  --warning:       #a86a20;   /* 赭黄 */
  --danger:        #7a2118;   /* 深绛 */
  --radius:        6px;
  --radius-lg:     10px;
  --radius-full:   9999px;

  --shadow-sm: 0 1px 3px rgba(26,22,19,0.06);
  --shadow-md: 0 2px 8px rgba(26,22,19,0.08);
  --shadow-lg: 0 8px 24px rgba(26,22,19,0.10);

  --chat-user-bg: var(--accent);
  --chat-user-text: #f5f0e8;
  --chat-agent-bg: #ffffff;
  --chat-agent-border: var(--border);
  --input-bg: var(--bg-tertiary);
  --sidebar-width: 200px;
  --assets-width: 260px;

  --font-serif:    'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'SimSun', serif;
  --font-sans:     'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --font-mono:     'JetBrains Mono', 'SF Mono', Consolas, monospace;

  /* 旧 token 名沿用（旧页面仍在用），值保持一致 */
  --paper: var(--bg);
  --paper-deep: var(--bg-tertiary);
  --ink: var(--text);
  --ink-muted: var(--text-muted);
}

/* 夜读 · 烛下抄书 —— 深墨 + 暖米 + 提亮朱砂 */
:root[data-theme='dark'] {
  --bg:            #1a1712;   /* 松烟墨底 */
  --bg-secondary:  #221d17;   /* 稍抬起 */
  --bg-tertiary:   #12100c;   /* 凹入（如砚池）*/
  --surface:       #2a241c;
  --border:        #3d3529;   /* 暗界格 */
  --border-strong: #5b4f3d;
  --text:          #ede4d0;   /* 烛下暖白 */
  --text-secondary:#b8a884;   /* 陈竹色 */
  --text-muted:    #6e6250;
  --accent:        #c14028;   /* 提亮朱砂 */
  --accent-hover:  #d55238;
  --accent-subtle: rgba(193,64,40,0.12);
  --success:       #7a9b8a;
  --warning:       #d19244;
  --danger:        #b8402f;

  --shadow-sm: 0 1px 3px rgba(0,0,0,0.15);
  --shadow-md: 0 2px 8px rgba(0,0,0,0.2);
  --shadow-lg: 0 8px 24px rgba(0,0,0,0.25);

  --chat-user-bg: var(--accent);
  --chat-user-text: #ede4d0;
  --chat-agent-bg: var(--surface);
  --chat-agent-border: var(--border);
  --input-bg: var(--bg-tertiary);

  --paper: var(--bg);
  --paper-deep: var(--bg-tertiary);
  --ink: var(--text);
  --ink-muted: var(--text-muted);
}

* { margin: 0; padding: 0; box-sizing: border-box; }
html, body {
  height: 100%;
}
body {
  font-family: var(--font-sans);
  background: var(--bg);
  color: var(--text);
  line-height: 1.55;
  font-feature-settings: 'palt' 1;
  -webkit-font-smoothing: antialiased;
  transition: background 0.2s, color 0.2s;
  overflow: hidden;
}
h1, h2, h3, h4, h5, h6 { font-family: var(--font-serif); font-weight: 500; letter-spacing: 0.02em; }
code, pre, .mono { font-family: var(--font-mono); }

/* ===== APP SHELL ===== */
.app-shell {
  display: flex;
  height: 100vh;
  width: 100vw;
}

/* ===== FRAMELESS WINDOW CHROME ===== */
.titlebar-drag {
  position: fixed;
  top: 0;
  left: 0;
  right: 132px; /* 给窗口控制钮留出可点区域 */
  height: 14px;
  z-index: 900;
}
.window-controls {
  position: fixed;
  top: 0;
  right: 0;
  display: flex;
  z-index: 901;
}
.wc-btn {
  width: 40px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s;
}
.wc-btn svg { width: 14px; height: 14px; }
.wc-btn:hover { background: var(--accent-subtle); color: var(--text); }
.wc-btn.wc-close:hover { background: var(--danger); color: var(--chat-user-text); }

/* ===== LEFT SIDEBAR ===== */
.sidebar {
  width: var(--sidebar-width);
  min-width: var(--sidebar-width);
  background: var(--bg-secondary);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  z-index: 10;
  transition: transform 0.25s ease;
}

.sidebar-logo {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 16px 14px;
  border-bottom: 1px solid var(--border);
  text-decoration: none;
  color: inherit;
}
.logo-seal {
  color: var(--accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.logo-text-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.logo-text {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: 0.12em;
  white-space: nowrap;
}
.logo-subtext {
  font-family: var(--font-serif);
  font-size: 11px;
  color: var(--text-muted);
  letter-spacing: 0.3em;
  white-space: nowrap;
}

.sidebar-nav {
  flex: 1;
  overflow-y: auto;
  padding: 8px 0;
}

.nav-section-label {
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 16px 16px 6px;
  user-select: none;
}

.nav-divider {
  height: 1px;
  background: var(--border);
  margin: 8px 12px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 16px;
  margin: 0;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  border: none;
  border-left: 3px solid transparent;
  background: transparent;
  font-family: var(--font-sans);
  font-size: 13px;
  user-select: none;
  position: relative;
  text-decoration: none;
  text-align: left;
}

.nav-item:hover {
  background: var(--accent-subtle);
  color: var(--text);
}

.nav-item-new {
  color: var(--accent);
  font-weight: 500;
}

.nav-item-new:hover {
  color: var(--accent-hover);
}

.nav-item.active {
  background: var(--accent-subtle);
  border-left-color: var(--accent);
  color: var(--accent);
  font-weight: 500;
}

.nav-item .nav-icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  opacity: 0.7;
}

.nav-item.active .nav-icon {
  opacity: 1;
}

.nav-item .nav-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-item .nav-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  margin-left: auto;
  flex-shrink: 0;
  animation: pulse-dot 2s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(0.7); }
}

.sidebar-cost {
  padding: 8px 16px;
  border-top: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.sidebar-cost .cost-value { color: var(--accent); font-weight: 500; }
.sidebar-cost .cost-sep { opacity: 0.5; }

.sidebar-footer {
  padding: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.theme-toggle {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.theme-toggle:hover {
  background: var(--accent-subtle);
  color: var(--accent);
  border-color: var(--accent);
}
.theme-toggle svg {
  width: 16px;
  height: 16px;
}

/* ===== MOBILE HAMBURGER ===== */
.hamburger-btn {
  display: none;
  position: fixed;
  top: 12px;
  left: 12px;
  z-index: 100;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-secondary);
  color: var(--text);
  cursor: pointer;
  align-items: center;
  justify-content: center;
}
.hamburger-btn svg {
  width: 20px;
  height: 20px;
}

.sidebar-overlay {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.3);
  z-index: 9;
}

/* ===== MAIN AREA ===== */
.app-main {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

@media (max-width: 767px) {
  .sidebar {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    transform: translateX(-100%);
    box-shadow: var(--shadow-lg);
    z-index: 20;
  }
  .sidebar.open {
    transform: translateX(0);
  }
  .sidebar-overlay.open {
    display: block;
  }
  .hamburger-btn {
    display: flex;
  }
}
</style>
