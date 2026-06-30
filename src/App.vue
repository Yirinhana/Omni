<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import type Phaser from "phaser";
import { createGame } from "./game/main";

// 这个组件是「Vue 世界」与「Phaser 世界」的桥。
// - Vue 负责外壳 DOM（标题 / 提示 / 容器 div）。
// - Phaser 在组件挂载后，把游戏 <canvas> 创建到 #game-root 里。
//
// 为什么要在 onMounted 里创建、onBeforeUnmount 里销毁？
//   因为 Phaser 需要一个真实存在的 DOM 容器才能挂画布；
//   而组件卸载时若不销毁，Phaser 的游戏循环会变成「幽灵」继续在后台跑，造成内存泄漏。
const GAME_PARENT_ID = "game-root";
let game: Phaser.Game | null = null;

onMounted(() => {
  game = createGame(GAME_PARENT_ID);
});

onBeforeUnmount(() => {
  game?.destroy(true);
  game = null;
});
</script>

<template>
  <div class="app">
    <h1 class="title">OMNI · 像素探索</h1>
    <div :id="GAME_PARENT_ID" class="game-container"></div>
    <p class="hint">Phase 0 · 空场景已就绪 —— 后续里程碑将加入小人、重力跳跃、关卡、敌人与道具</p>
  </div>
</template>
