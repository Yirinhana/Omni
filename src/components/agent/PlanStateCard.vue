<template>
  <!-- 工作单状态机卡：竖向墨线 spine 串起各步节点，已办实心、进行中脉冲、待办空心。
       状态：推进中（赭黄）/ 办妥（青瓷）/ 已收起（墨）/ 已搁下（深绛）。 -->
  <div class="plan-card" :class="`plan-card--${plan.state}`">
    <div class="plan-head">
      <span class="plan-title">工作单</span>
      <span class="plan-goal" :title="plan.goal">{{ plan.goal }}</span>
      <span class="plan-count">{{ doneCount }}/{{ plan.steps.length }}</span>
    </div>
    <ol class="plan-steps">
      <li v-for="(s, i) in plan.steps" :key="i" class="plan-step" :class="stepClass(i)">
        <span class="plan-node"></span>
        <span class="plan-step-text">{{ s.text }}</span>
      </li>
    </ol>
    <div class="plan-foot">{{ stateText }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  plan: Readonly<{
    goal: string
    steps: ReadonlyArray<{ text: string; status: 'pending' | 'done' }>
    state: 'active' | 'done' | 'closed' | 'abandoned'
  }>
}>()

const doneCount = computed(() => props.plan.steps.filter(s => s.status === 'done').length)
const firstPending = computed(() => props.plan.steps.findIndex(s => s.status === 'pending'))

function stepClass(i: number): string {
  if (props.plan.steps[i].status === 'done') return 'plan-step--done'
  if (props.plan.state === 'active' && i === firstPending.value) return 'plan-step--doing'
  return 'plan-step--todo'
}

const stateText = computed(() => ({
  active: '推进中——每步办妥系统自会勾掉',
  done: '全部办妥',
  closed: '已收起',
  abandoned: '已搁下（公子插话转向，或她执意收口）'
} as const)[props.plan.state])
</script>

<style scoped>
.plan-card {
  margin: 6px 0 6px 18px;
  padding: 10px 12px;
  /* 纸感：左侧极浅朱砂晕染 + 界格边框 + 细影 */
  background: linear-gradient(90deg, var(--accent-subtle), transparent 24%), var(--paper);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
  max-width: 88%;
  font-size: 12px;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.plan-card:hover { transform: translateY(-1px); box-shadow: var(--shadow-md); }
.plan-card--done { border-left: 2px solid var(--success); }
.plan-card--active { border-left: 2px solid var(--accent); }
.plan-card--closed { border-left: 2px solid var(--border-strong); }
.plan-card--abandoned { border-left: 2px solid var(--danger); opacity: 0.85; }

.plan-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
/* 「工作单」小墨印：字距拉开、居中加重，像一方名章 */
.plan-title {
  font-family: var(--font-serif);
  color: var(--paper);
  background: var(--ink);
  border-radius: 3px;
  padding: 2px 7px 2px 9px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  line-height: 1.5;
  text-align: center;
  flex-shrink: 0;
}
.plan-goal { font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.plan-count { margin-left: auto; font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); flex-shrink: 0; }

/* 状态机 spine：竖墨线 + 节点 */
.plan-steps { list-style: none; margin: 0; padding: 0 0 0 5px; position: relative; }
.plan-steps::before {
  content: '';
  position: absolute;
  left: 9px;
  top: 6px;
  bottom: 6px;
  width: 1px;
  background: var(--border-strong);
}
.plan-step { display: flex; align-items: center; gap: 8px; padding: 2.5px 0; position: relative; }
.plan-node {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--paper);
  border: 1.5px solid var(--ink-muted);
  z-index: 1;
}
.plan-step--done .plan-node { background: var(--success); border-color: var(--success); }
.plan-step--done .plan-step-text { color: var(--ink-muted); text-decoration: line-through; text-decoration-color: var(--border-strong); }
.plan-step--doing .plan-node {
  background: var(--accent);
  border-color: var(--accent);
  animation: node-pulse 1.2s ease-in-out infinite;
}
.plan-step--doing .plan-step-text { color: var(--accent); font-weight: 600; }
.plan-step--todo .plan-step-text { color: var(--ink); }
@keyframes node-pulse {
  0%, 100% { box-shadow: 0 0 0 0 var(--accent-subtle); }
  50% { box-shadow: 0 0 0 4px var(--accent-subtle); }
}

.plan-foot { margin-top: 8px; font-family: var(--font-serif); font-size: 11px; letter-spacing: 0.04em; color: var(--ink-muted); }
.plan-card--done .plan-foot { color: var(--success); }
.plan-card--abandoned .plan-foot { color: var(--danger); }
</style>
