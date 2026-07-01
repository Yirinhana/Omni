<template>
  <div class="sub-panel foreshadowing-panel" data-sub="foreshadow">
    <div class="panel-header">
      <h3>伏笔追踪</h3>
      <span class="panel-count">{{ items.length }} 条</span>
    </div>
    <div class="foreshadowing-list">
      <div v-for="fs in items" :key="fs.id" class="fs-item" :class="fs.status">
        <div class="fs-header">
          <span class="fs-id">{{ fs.id }}</span>
          <span class="fs-status-tag" :class="fs.status">
            {{ fs.status === 'pending' ? '已埋' : '已收' }}
          </span>
        </div>
        <div class="fs-content">{{ fs.content }}</div>
        <div class="fs-timeline">
          <span class="fs-place">第{{ fs.placedChapter + 1 }}章埋</span>
          <span class="fs-arrow">→</span>
          <span v-if="fs.resolvedChapter != null" class="fs-resolve-label">第{{ fs.resolvedChapter + 1 }}章收</span>
          <span v-else class="fs-plan">计划第{{ (fs.plannedResolveChapter || 0) + 1 }}章收</span>
        </div>
      </div>
      <div v-if="items.length === 0" class="empty-hint">暂无伏笔</div>
    </div>
  </div>
</template>

<script setup lang="ts">
export interface ForeshadowingItem {
  id: string
  content: string
  placedChapter: number
  plannedResolveChapter: number | null
  status: 'pending' | 'resolved'
  resolvedChapter: number | null
  resolvedContent: string | null
}

defineProps<{ items: ForeshadowingItem[] }>()
</script>

<style scoped>
.foreshadowing-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  flex: 0 0 auto;
  max-height: 200px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  font-family: var(--font-serif);
}
.panel-header h3 { margin: 0; font-size: 13px; font-weight: 500; letter-spacing: 0.05em; color: var(--text); }
.panel-count { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }

.foreshadowing-list {
  overflow-y: auto;
  padding: 4px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}

.fs-item {
  padding: 6px 8px;
  background: var(--bg-tertiary);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius);
  font-family: var(--font-serif);
}
.fs-item.resolved {
  border-left-color: var(--success);
  opacity: 0.75;
}

.fs-header { display: flex; justify-content: space-between; margin-bottom: 3px; align-items: center; }
.fs-id { font-family: var(--font-mono); font-size: 10px; color: var(--text-muted); }

.fs-status-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: var(--radius);
  border: 1px solid;
  font-family: var(--font-serif);
}
.fs-status-tag.pending { color: var(--accent); border-color: var(--accent); }
.fs-status-tag.resolved { color: var(--success); border-color: var(--success); }

.fs-content {
  font-size: 12px;
  color: var(--text);
  line-height: 1.5;
  margin-bottom: 4px;
}

.fs-timeline {
  display: flex;
  gap: 6px;
  font-size: 11px;
  align-items: center;
  font-family: var(--font-mono);
}
.fs-place { color: var(--accent); }
.fs-arrow { color: var(--text-muted); }
.fs-plan { color: var(--warning); }
.fs-resolve-label { color: var(--success); }

.empty-hint {
  padding: 12px 4px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
  font-family: var(--font-serif);
}
</style>
