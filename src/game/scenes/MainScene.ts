import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GRID_SIZE, COLORS } from "../constants";

/**
 * 主场景（Main）—— 玩法发生的地方。
 *
 * Phase 0 的目标只有一个：证明「场景能成功渲染」。
 * 所以这里画了三样东西：
 *   1. 一层参考网格（说明坐标系存在、画面在刷新）
 *   2. 居中标题文字
 *   3. 一行说明文字
 *
 * 后续里程碑会把内容替换/叠加为：M1 像素小人、M2 重力地面、M3 平台关卡 + 摄像机……
 * 当前所有渲染逻辑都集中在 create() 里，结构保持简单，便于逐步演进。
 */
export class MainScene extends Phaser.Scene {
  constructor() {
    super({ key: "MainScene" });
  }

  create(): void {
    this.drawGrid();

    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 12, "OMNI", {
        fontFamily: "monospace",
        fontSize: "32px",
        color: COLORS.text,
      })
      .setOrigin(0.5);

    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 22, "Phase 0 · 空场景就绪", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: COLORS.textDim,
      })
      .setOrigin(0.5);
  }

  /** 画一层背景参考网格。用 Graphics 直接绘制，不需要任何外部图片资源。 */
  private drawGrid(): void {
    const g = this.add.graphics();
    g.lineStyle(1, COLORS.grid, 1);

    for (let x = 0; x <= GAME_WIDTH; x += GRID_SIZE) {
      g.lineBetween(x, 0, x, GAME_HEIGHT);
    }
    for (let y = 0; y <= GAME_HEIGHT; y += GRID_SIZE) {
      g.lineBetween(0, y, GAME_WIDTH, y);
    }
  }
}
