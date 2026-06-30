// Tauri 的构建脚本：在编译前生成必要的上下文代码（读取 tauri.conf.json、嵌入图标等）。
// 这是 Tauri 项目的固定写法，一般不需要改动。
fn main() {
    tauri_build::build()
}
