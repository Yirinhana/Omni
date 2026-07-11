use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;

mod factory_config;
mod keys;
mod llm;
mod search;
mod state;

use factory_config::{load_factory_config_cmd, save_factory_config_cmd};
use llm::{PendingMap, PendingResult};
use state::state_file;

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

#[tauri::command]
async fn read_production_log(lines: Option<usize>) -> Result<String, String> {
    let log_path = "C:\\Users\\Yirin\\.qclaw\\workspace\\omni-openclaw.log";
    let content = tokio::fs::read_to_string(log_path).await
        .map_err(|e| format!("log read error: {}", e))?;
    let lines = lines.unwrap_or(200);
    let all_lines: Vec<&str> = content.lines().collect();
    if all_lines.len() <= lines {
        Ok(content)
    } else {
        Ok(all_lines[all_lines.len() - lines..].join("\n"))
    }
}

#[tauri::command]
async fn get_production_status() -> Result<serde_json::Value, String> {
    // ★ 直连 LLM API 模式 — 无端口检查，只检查进程状态和日志
    let state_path = state_file("production_factory_state.json")?;
    let state_content = tokio::fs::read_to_string(&state_path).await.ok();

    let log_path = "C:\\Users\\Yirin\\.qclaw\\workspace\\omni-openclaw.log";
    let log_content = tokio::fs::read_to_string(&log_path).await.ok();
    let last_stream = log_content.as_ref().and_then(|c| {
        c.lines().rev().find(|l| l.contains("[STREAM START]") || l.contains("[EMIT DONE]"))
    });

    Ok(serde_json::json!({
        "state": state_content,
        "lastLogActivity": last_stream,
        "omniProcessRunning": std::process::Command::new("tasklist")
            .args(&["/FI", "IMAGENAME eq omni-factory.exe", "/NH"])
            .output()
            .ok()
            .filter(|o| String::from_utf8_lossy(&o.stdout).contains("omni-factory.exe"))
            .is_some()
    }))
}

#[tauri::command]
async fn restart_omni_if_needed() -> Result<String, String> {
    // Check if omni-factory.exe is running
    let output = std::process::Command::new("tasklist")
        .args(&["/FI", "IMAGENAME eq omni-factory.exe", "/NH"])
        .output()
        .map_err(|e| e.to_string())?;
    let is_running = String::from_utf8_lossy(&output.stdout).contains("omni-factory.exe");

    // ★ 不再检查 Gateway 端口，直连 MiniMax API
    let needs_restart = !is_running;

    if needs_restart {
        if is_running {
            // Kill existing process
            std::process::Command::new("taskkill")
                .args(&["/F", "/IM", "omni-factory.exe"])
                .spawn()
                .map_err(|e| e.to_string())?;
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
        // Start new process — prefer target2 (WebView2 lock bypass), fallback to target
        let exe_target2 = std::path::Path::new("E:\\Omni-Factory-UI\\src-tauri\\target2\\release\\omni-factory.exe");
        let exe_target = std::path::Path::new("E:\\Omni-Factory-UI\\src-tauri\\target\\release\\omni-factory.exe");
        let exe_path = if exe_target2.exists() { exe_target2 } else { exe_target };
        std::process::Command::new(exe_path)
            .spawn()
            .map_err(|e| format!("failed to start omni-factory: {}", e))?;
        tokio::time::sleep(Duration::from_secs(5)).await;

        // Verify
        let ready = true; // 直连模式无需检查端口

        if ready {
            Ok("Omni restarted".to_string())
        } else {
            Ok("Omni restarted but not ready yet".to_string())
        }
    } else {
        Ok("Omni is running".to_string())
    }
}

// 共享文件访问、原子写入、状态持久化命令已抽到 `state.rs`。
// 联网搜索命令已抽到 `search.rs`。

#[tauri::command]
fn list_agents() -> Vec<serde_json::Value> {
    vec![
        serde_json::json!({"id":"architect","name":"Architect","displayName":"编剧","icon":"📁","color":"#3b82f6","workspace":"D:/Omni-Factory/agents/Architect"}),
        serde_json::json!({"id":"critic","name":"Critic","displayName":"审稿","icon":"🔍","color":"#3b82f6","workspace":"D:/Omni-Factory/agents/Critic"}),
        serde_json::json!({"id":"master_director","name":"Master_Director","displayName":"总导演","icon":"🎬","color":"#8b5cf6","workspace":"D:/Omni-Factory/agents/Master_Director"}),
        serde_json::json!({"id":"auditor_prime","name":"Auditor_Prime","displayName":"监制","icon":"🎥","color":"#ef4444","workspace":"D:/Omni-Factory/agents/Auditor_Prime"}),
        serde_json::json!({"id":"chronicler","name":"Chronicler","displayName":"史官","icon":"📜","color":"#22c55e","workspace":"D:/Omni-Factory/agents/Chronicler"}),
        serde_json::json!({"id":"actor_a","name":"Actor_A","displayName":"演员A","icon":"🎭","color":"#ec4899","workspace":"D:/Omni-Factory/agents/Actor_A"}),
        serde_json::json!({"id":"actor_b","name":"Actor_B","displayName":"演员B","icon":"🎭","color":"#14b8a6","workspace":"D:/Omni-Factory/agents/Actor_B"}),
    ]
}

#[tauri::command]
fn get_logs(logs: State<'_, LogBuffer>) -> Vec<String> {
    logs.lock().unwrap().clone()
}

#[tauri::command]
fn frontend_log(msg: String) {
    let log_path = std::path::PathBuf::from("C:\\Users\\Yirin\\.qclaw\\workspace\\omni-frontend.log");
    let line = format!("[{}] {}\n", chrono::Local::now().format("%H:%M:%S%.3f"), msg);
    let _ = std::fs::OpenOptions::new().create(true).append(true).open(&log_path)
        .and_then(|mut f| std::io::Write::write_all(&mut f, line.as_bytes()));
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
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Arc::new(Mutex::new(HashMap::<String, PendingResult>::new())) as PendingMap)
        .manage(Arc::new(Mutex::new(HashMap::<String, String>::new()))) // session pool
        .manage(Arc::new(Mutex::new(HashMap::<String, tokio::sync::oneshot::Sender<()>>::new()))) // active streams abort
        .manage(Arc::new(Mutex::new(Vec::<String>::new())))
        .setup(|_app| {
            // ★ 不再启动 Agent 进程，直连 MiniMax API
            tracing::info!(target = "omni", "Direct MiniMax/DeepSeek API mode — no agent processes needed");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            llm::invoke_llm,
            llm::invoke_llm_stream,
            state::read_shared_file,
            state::write_shared_file,
            state::open_shared_workspace,
            state::reveal_shared_file,
            state::write_binary_shared_file,
            state::export_text_file,
            state::read_user_file,
            search::search_web,
            search::fetch_web_page,
            state::save_production_chapters,
            state::load_production_chapters,
            list_agents,
            get_logs,
            frontend_log,
            state::save_script_factory_state,
            state::load_script_factory_state,
            state::save_production_factory_state,
            state::load_production_factory_state,
            state::delete_production_factory_state,
            state::save_refinery_state,
            state::load_refinery_state,
            llm::orchestrate_production,
            read_production_log,
            get_production_status,
            restart_omni_if_needed,
            load_factory_config_cmd,
            save_factory_config_cmd,
            keys::store_api_key,
            keys::has_stored_api_key,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
