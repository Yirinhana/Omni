import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from "./constants";
import { BootScene } from "./scenes/BootScene";
import { MainScene } from "./scenes/MainScene";

/**
 * 创建并返回一个 Phaser 游戏实例。
 *
 * 这里是「游戏配置中心」——决定渲染方式、画面缩放、物理引擎、有哪些场景。
 * App.vue 调用它来把游戏挂到页面上。
 *
 * @param parent 容器 DOM 元素的 id，Phaser 会把 <canvas> 插进去。
 */
export function createGame(parent: string): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    // AUTO：优先用 WebGL，不支持时自动回退到 Canvas。
    type: Phaser.AUTO,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: COLORS.bg,
    // 像素游戏关键开关：关闭抗锯齿，放大时保持硬边方块。
    pixelArt: true,
    scale: {
      // FIT：在保持比例的前提下把游戏放大到尽量填满容器。
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    // 物理引擎用 Arcade（街机物理）：轻量、适合平台跳跃类。
    // Phase 0 先把重力设为 0（静止场景）；M2 里程碑再打开重力让小人下落。
    physics: {
      default: "arcade",
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    // 场景按数组顺序启动：先 Boot（预加载占位）→ 再 Main（主场景）。
    scene: [BootScene, MainScene],
  };

  return new Phaser.Game(config);
}
