use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::State;

mod factory_config;
mod github;
mod keys;
mod llm;
mod search;
mod state;

use factory_config::{load_factory_config_cmd, save_factory_config_cmd};
use llm::{ActiveStreamMap, PendingMap, PendingResult};

type LogBuffer = Arc<Mutex<Vec<String>>>;

// ★ 模型常量（不含敏感信息）
// ★ 模型常量和 provider_for_role 已移至 factory_config.rs

const MAX_LOG_LINES: usize = 200;

fn log_append(buffer: &LogBuffer, msg: &str) {
    let mut logs = buffer.lock().unwrap();
    let timestamp = chrono::Local::now().format("%H:%M:%S%.3f");
    let line = format!("[{}] {}", timestamp, msg);
    logs.push(line.clone());
    if logs.len() > MAX_LOG_LINES {
        logs.remove(0);
    }
    // 保留原 msg 给 frontend log-buffer；同时把内容送去结构化 tracing
    // 便于用 RUST_LOG 过滤/重定向。
    tracing::info!(target = "omni::stream", "{}", msg);
}

// ★ 已删除 agent_port_from_workspace / agent_model_from_workspace — 不再需要 Agent 端口路由

// ★ LLM 相关命令与内部实现已移至 `llm.rs`。

// 共享文件访问、原子写入、状态持久化命令已抽到 `state.rs`。
// 联网搜索命令已抽到 `search.rs`。

#[tauri::command]
fn get_logs(logs: State<'_, LogBuffer>) -> Vec<String> {
    logs.lock().unwrap().clone()
}

// 演绎/剧本工厂状态持久化命令已抽到 `state.rs`。


// ★ 已删除 Hermes Memory System — Omni 不应操作 Yalili (D盘) 的文件

/// 初始化结构化日志：
/// - 默认级别 info；可用 `RUST_LOG=omni::stream=debug,omni::minimax=trace` 调粒度
/// - 输出到 stderr（保持和原 eprintln! 一致，Tauri devtools 也能捕获）
/// - `try_init` 保证重复调用（如测试）不会 panic
fn init_tracing() {
    use tracing_subscriber::{fmt, EnvFilter};
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,omni=info"));
    let _ = fmt()
        .with_env_filter(filter)
        .with_target(true)
        .with_ansi(false)
        .try_init();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_tracing();
    tauri::Builder::default()
        .manage(Arc::new(Mutex::new(HashMap::<String, PendingResult>::new())) as PendingMap)
        .manage(Arc::new(Mutex::new(HashMap::new())) as ActiveStreamMap)
        .manage(Arc::new(Mutex::new(Vec::<String>::new())))
        .setup(|_app| {
            // ★ 不再启动 Agent 进程，直连 MiniMax API
            tracing::info!(target = "omni", "Direct MiniMax/DeepSeek API mode — no agent processes needed");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            llm::invoke_llm,
            llm::invoke_llm_stream,
            llm::cancel_llm_stream,
            state::read_shared_file,
            state::write_shared_file,
            state::list_shared_dirs,
            state::list_shared_files,
            state::open_shared_workspace,
            state::reveal_shared_file,
            state::write_binary_shared_file,
            state::export_text_file,
            state::read_user_file,
            search::search_web,
            search::fetch_web_page,
            state::save_production_chapters,
            state::load_production_chapters,
            get_logs,
            state::save_script_factory_state,
            state::load_script_factory_state,
            state::save_production_factory_state,
            state::load_production_factory_state,
            state::delete_production_factory_state,
            state::save_refinery_state,
            state::load_refinery_state,
            llm::orchestrate_production,
            load_factory_config_cmd,
            save_factory_config_cmd,
            keys::store_api_key,
            keys::has_stored_api_key,
            github::github_status,
            github::github_ensure_repo,
            github::kb_git_sync,
            github::kb_git_pull,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
