import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// Vite 是前端开发服务器 + 打包器。
// 这里的配置同时照顾两种运行方式：
//   1) 纯浏览器调试：pnpm dev  →  http://localhost:5173
//   2) Tauri 桌面壳：tauri dev →  Tauri 会先拉起这个 dev server，再用它填充原生窗口
//
// 关键点说明：
//   - server.port + strictPort：端口固定 5173，必须和 src-tauri/tauri.conf.json 里的 devUrl 一致，
//     否则 Tauri 窗口会找不到前端而白屏。
//   - clearScreen: false：避免 Vite 清屏把 Tauri/Rust 的编译日志冲掉，方便排错。
export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    // Tauri 用的 WebView 较新，定到 es2021 即可，体积/兼容性平衡。
    target: "es2021",
    sourcemap: true,
  },
});
