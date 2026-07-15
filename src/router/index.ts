import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'agent-home', component: () => import('@/views/AgentStudio.vue'), meta: { title: '主理人' } },
    { path: '/agent', redirect: '/' },
    { path: '/desk', name: 'dashboard', component: () => import('@/views/Dashboard.vue'), meta: { title: '案头' } },
    { path: '/auto', name: 'auto', component: () => import('@/views/AutoNovel.vue'), meta: { title: '一键生成' } },
    { path: '/studio', name: 'studio', component: () => import('@/views/NovelStudio.vue'), meta: { title: '创作中台' } },
    { path: '/script', name: 'script', component: () => import('@/views/phase1/AdversarialReview.vue'), meta: { title: '剧本工厂' } },
    { path: '/production', name: 'production', component: () => import('@/views/phase3/DirectorControl.vue'), meta: { title: '演绎工厂' } },
    { path: '/publishing', name: 'publishing', component: () => import('@/views/rendering/ChapterRenderer.vue'), meta: { title: '出版工厂' } },
    { path: '/refinery', name: 'refinery', component: () => import('@/views/refinery/RefineryControl.vue'), meta: { title: '精修工厂' } },
    { path: '/reader', name: 'reader', component: () => import('@/views/reader/NovelReader.vue'), meta: { title: '阅读器' } },
    { path: '/health', name: 'health', component: () => import('@/views/ProjectHealth.vue'), meta: { title: '健康度' } },
    { path: '/novgen-spike', name: 'novgen-spike', component: () => import('@/views/SpikeLab.vue'), meta: { title: 'Slice 0.5 实验台', hidden: true } },
    { path: '/config', name: 'config', component: () => import('@/views/FactoryConfig.vue'), meta: { title: '工厂配置' } },
    { path: '/settings', name: 'settings', component: () => import('@/views/Settings.vue'), meta: { title: '设置' } }
  ]
})

export default router
