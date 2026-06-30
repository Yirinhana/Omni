// 桌面端真正的程序入口。
//
// 这两行 cfg_attr 的作用：在 Windows 的「正式发布版」里，不要额外弹出一个黑色控制台窗口
//（debug 调试时仍保留控制台，方便看日志）。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // 真正的启动逻辑放在库里（见 lib.rs 的 run()），main 只负责调用。
    omni_lib::run()
}
