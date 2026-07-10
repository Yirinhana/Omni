import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'agent-home', component: () => import('@/views/AgentStudio.vue'), meta: { title: '主理人', icon: '◈' } },
    { path: '/agent', redirect: '/' },
    { path: '/desk', name: 'dashboard', component: () => import('@/views/Dashboard.vue'), meta: { title: '案头', icon: '🏠' } },
    { path: '/auto', name: 'auto', component: () => import('@/views/AutoNovel.vue'), meta: { title: '一键生成', icon: '⚡' } },
    { path: '/studio', name: 'studio', component: () => import('@/views/NovelStudio.vue'), meta: { title: '创作中台', icon: '🧩' } },
    { path: '/script', name: 'script', component: () => import('@/views/phase1/AdversarialReview.vue'), meta: { title: '剧本工厂', icon: '📜' } },
    { path: '/production', name: 'production', component: () => import('@/views/phase3/DirectorControl.vue'), meta: { title: '演绎工厂', icon: '🎬' } },
    { path: '/publishing', name: 'publishing', component: () => import('@/views/rendering/ChapterRenderer.vue'), meta: { title: '出版工厂', icon: '📖' } },
    { path: '/refinery', name: 'refinery', component: () => import('@/views/refinery/RefineryControl.vue'), meta: { title: '精修工厂', icon: '🔧' } },
    { path: '/reader', name: 'reader', component: () => import('@/views/reader/NovelReader.vue'), meta: { title: '阅读器', icon: '📚' } },
    { path: '/health', name: 'health', component: () => import('@/views/ProjectHealth.vue'), meta: { title: '健康度', icon: '🧭' } },
    { path: '/config', name: 'config', component: () => import('@/views/FactoryConfig.vue'), meta: { title: '工厂配置', icon: '🎛️' } },
    { path: '/settings', name: 'settings', component: () => import('@/views/Settings.vue'), meta: { title: '设置', icon: '⚙️' } }
  ]
})

export default router
