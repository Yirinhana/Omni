import Phaser from "phaser";

/**
 * 启动场景（Boot）。
 *
 * 职责：在进入主玩法之前，统一加载资源（图片、音效、关卡数据等）。
 * Phase 0 还没有任何美术资源（用纯色方块占位），所以这里几乎是空的，
 * 只做一件事：加载完成后立刻切换到 MainScene。
 *
 * 为什么现在就建这个场景？——为了把「加载」和「玩法」从一开始就分层，
 * 后续里程碑往 preload() 里加资源时，不必再改主场景的结构。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  preload(): void {
    // 例：未来在这里写 this.load.image('player', 'assets/player.png')
    // 现在没有资源需要加载。
  }

  create(): void {
    // 资源就绪，进入主场景。
    this.scene.start("MainScene");
  }
}
