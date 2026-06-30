// Omni 的应用核心启动逻辑。
//
// 目前职责很单纯：构建一个 Tauri 应用并运行它——
// Tauri 会按 tauri.conf.json 的描述创建原生窗口，并在窗口里加载前端
//（开发时是 Vite dev server，打包后是 dist 里的静态文件）。
//
// 后续若需要「前端调用本地能力」（如读写存档文件、全屏切换），
// 会在这里用 .invoke_handler(...) 注册 Rust 命令。Phase 0 暂时不需要。

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用时发生错误");
}
