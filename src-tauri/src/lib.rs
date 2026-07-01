use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager, State};

mod factory_config;
use factory_config::{provider_for_role, load_factory_config_cmd, save_factory_config_cmd, DEEPSEEK_BASE_URL};

type PendingMap = Arc<Mutex<HashMap<String, PendingResult>>>;
type LogBuffer = Arc<Mutex<Vec<String>>>;


struct PendingResult {
    success: bool,
    content: Option<String>,
    error: Option<String>,
    done: bool,
}

// ★ API Key 从 api_keys.json 加载，不再硬编码在源码中
use std::sync::OnceLock;

struct ApiKeys {
    minimax_key: String,
    deepseek_key: String,
}

static API_KEYS: OnceLock<ApiKeys> = OnceLock::new();

fn load_api_keys() -> &'static ApiKeys {
    API_KEYS.get_or_init(|| {
        // 尝试从 api_keys.json 加载
        let candidates = [
            std::path::Path::new("api_keys.json"),
            std::path::Path::new("E:\\Omni-Factory-UI\\api_keys.json"),
        ];
        for path in &candidates {
            if let Ok(content) = std::fs::read_to_string(path) {
                if let Ok(obj) = serde_json::from_str::<serde_json::Value>(&content) {
                    let minimax_key = obj["minimax_api_key"].as_str().unwrap_or_default().to_string();
                    let deepseek_key = obj["deepseek_api_key"].as_str().unwrap_or_default().to_string();
                    if !minimax_key.is_empty() && !deepseek_key.is_empty() {
                        eprintln!("[API] Loaded keys from {}", path.display());
                        return ApiKeys { minimax_key, deepseek_key };
                    }
                }
            }
        }
        eprintln!("[API] WARNING: api_keys.json not found, using empty keys!");
        ApiKeys { minimax_key: String::new(), deepseek_key: String::new() }
    })
}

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
    eprintln!("{}", line);
}

// ★ 已删除 agent_port_from_workspace / agent_model_from_workspace — 不再需要 Agent 端口路由


#[tauri::command]
fn invoke_llm(
    app: tauri::AppHandle,
    _agentWorkspace: String,
    request: serde_json::Value,
    _pending: State<'_, PendingMap>,
    logs: State<'_, LogBuffer>,
) -> Result<String, String> {
    let task_id = uuid::Uuid::new_v4().to_string();
    let tid = task_id.clone();

    log_append(&logs, &format!("[CALL] task_id={}", tid));

    let logs_clone = logs.inner().clone();
    // ★ 根据 role 选择 provider
    let keys = load_api_keys();
    let (invoke_base_url, invoke_api_key, invoke_model, _thinking_enabled) = provider_for_role(&_agentWorkspace, &request, &keys.minimax_key, &keys.deepseek_key);
    let _invoke_role = _agentWorkspace.clone();
    tauri::async_runtime::spawn(async move {
        let mut req_json = request.clone();
        if let Some(obj) = req_json.as_object_mut() {
            // ★ 根据 role 选择 model
            obj.insert("model".to_string(), serde_json::json!(invoke_model));
            // system 字段移入 messages 首条
            if let Some(sys_content) = obj.remove("system").and_then(|v| v.as_str().map(|s| s.to_string())) {
                if !sys_content.is_empty() {
                    if let Some(msgs) = obj.get_mut("messages").and_then(|m| m.as_array_mut()) {
                        msgs.insert(0, serde_json::json!({ "role": "system", "content": sys_content }));
                    }
                }
            }
            if let Some(msgs) = obj.get("messages").and_then(|m| m.as_array()) {
                if msgs.is_empty() {
                    obj.insert("messages".to_string(), serde_json::json!([{ "role": "user", "content": "请继续。" }]));
                }
            }
        }

        let result = call_minimax_internal(&req_json, &invoke_base_url, &invoke_api_key).await;
        log_append(&logs_clone, &format!("[CALL DONE] result={:?}",
            result.as_ref().map(|_| "Ok").unwrap_or("Err")));

        let pending_map = app.state::<PendingMap>();
        let mut map = pending_map.lock().unwrap();

        let (success, content, err_msg, usage) = match result {
            Ok((c, u)) => (true, Some(c), None, u),
            Err(e) => {
                log_append(&logs_clone, &format!("[CALL ERROR] {}", e));
                (false, None, Some(e), None)
            }
        };

        map.insert(
            tid.clone(),
            PendingResult {
                success,
                content: content.clone(),
                error: err_msg.clone(),
                done: true,
            }
        );

        let payload = serde_json::json!({
            "taskId": tid,
            "success": success,
            "content": content,
            "error": err_msg,
            "usage": usage,
        });

        if let Err(e) = app.emit("llm-result", payload) {
            eprintln!("[llm] [EMIT FAILED] {}", e);
        }
    });

    Ok(task_id)
}

/// Clean MiniMax/DeepSeek structured output: extract only type=="text" blocks from JSON array.
/// MiniMax returns: [{"type":"thinking","thinking":"..."},{"type":"text","text":"..."}]
/// ★ 过滤责任分配：Rust 端是主要过滤层（流式层面清理），前端 filterThinkingContent 是兜底。
/// 两者不可删除任何一方：Rust 端处理 SSE chunk 级别的残片，前端处理完整拼接后的残余。
fn clean_minimax_content(raw: &str) -> String {
    // ★ 清洗策略：只移除 thinking 标签，绝不修改/解析正文内容

    let mut result = raw.to_string();

    // 1. 剥离 DeepSeek <think...</think 标签（完整闭合）
    let re_think = regex::Regex::new(r"(?is)<think[\s\S]*?</think\s*>").unwrap();
    result = re_think.replace_all(&result, "").into_owned();

    // 1b. 流式过程中 <think 可能未闭合：
    //     只在 <think 出现在末尾时截断（后面只有空白，没有 JSON）
    //     如果 <think 后面有实质内容（JSON），保留——等 闭合后再剥离
    if let Some(start) = result.find("<think") {
        let after = result[start + 5..].trim(); // <think 后的内容
        if after.is_empty() {
            result = result[..start].to_string();
        }
    }

    // 2. 剥离 XML thinking 标签（某些模型用 <thinking>...</thinking>）
    let re_xml_think = regex::Regex::new(r"(?is)<thinking[\s\S]*?</thinking\s*>").unwrap();
    result = re_xml_think.replace_all(&result, "").into_owned();

    // 3. 剥离 <reasoning>...</reasoning> 标签
    let re_reasoning = regex::Regex::new(r"(?is)<reasoning[\s\S]*?</reasoning\s*>").unwrap();
    result = re_reasoning.replace_all(&result, "").into_owned();

    // 4. 剥离 markdown 代码块包裹（```json ... ```）
    //    只在内容以 ``` 开头时处理，避免误伤正文中的代码块
    let trimmed = result.trim_start();
    if trimmed.starts_with("```") {
        // 移除开头的 ```json 或 ```
        let re_open = regex::Regex::new(r"^```(?:json)?\s*").unwrap();
        result = re_open.replace(&result, "").into_owned();
        // 移除结尾的 ```
        let re_close = regex::Regex::new(r"\s*```\s*$").unwrap();
        result = re_close.replace(&result, "").into_owned();
    }

    // 5. MiniMax 特殊格式：[{"type":"text","text":"..."},{"type":"thinking","text":"..."}]
    //    只在 JSON 完整时处理（流式过程中不处理，避免破坏）
    let trimmed_result = result.trim();
    if trimmed_result.starts_with("[{") && trimmed_result.ends_with("]") && trimmed_result.contains("\"type\"") {
        if let Ok(blocks) = serde_json::from_str::<Vec<serde_json::Value>>(trimmed_result) {
            let text_blocks: Vec<&str> = blocks
                .iter()
                .filter(|b| b.get("type").and_then(|t| t.as_str()) == Some("text"))
                .filter_map(|b| b.get("text").and_then(|t| t.as_str()))
                .collect();
            if !text_blocks.is_empty() {
                return text_blocks.join("").trim().to_string();
            }
        }
        // JSON 解析失败但格式像 MiniMax，直接返回原内容（不破坏）
    }

    result.trim().to_string()
}
#[tauri::command]
fn invoke_llm_stream(
    app: tauri::AppHandle,
    _agentWorkspace: String,
    request: serde_json::Value,
    _pending: State<'_, PendingMap>,
    stream_id: Option<String>,
) -> Result<String, String> {
    let task_id = uuid::Uuid::new_v4().to_string();
    let tid = task_id.clone();
    // stream_id: factory isolation. Frontend passes it to distinguish streams from different factories
    let effective_id = stream_id.unwrap_or_else(|| task_id.clone());

    let log_path = std::path::PathBuf::from("C:\\Users\\Yirin\\.qclaw\\workspace\\omni-openclaw.log");
    // ★ 根据 role 选择 provider
    let keys = load_api_keys();
    let (provider_base_url, provider_api_key, provider_model, thinking_enabled) = provider_for_role(&_agentWorkspace, &request, &keys.minimax_key, &keys.deepseek_key);
    // &'static str can be captured by async move
    let provider_name = if provider_base_url == DEEPSEEK_BASE_URL { "DeepSeek" } else { "MiniMax" };
    let log_line = format!("[{}] [STREAM START] task_id={} provider={} model={}\n",
        chrono::Local::now().format("%H:%M:%S"), tid, provider_name, provider_model);
    let _ = std::fs::OpenOptions::new().create(true).append(true).open(&log_path).and_then(|mut f| std::io::Write::write_all(&mut f, log_line.as_bytes()));
    eprintln!("[omni:stream] [STREAM START] task_id={} provider={} model={}", tid, provider_name, provider_model);

    tauri::async_runtime::spawn(async move {
        let mut req_json: serde_json::Value = match serde_json::from_str(&serde_json::to_string(&request).unwrap_or_default()) {
            Ok(v) => v,
            Err(e) => {
                let _ = app.emit("llm-error", serde_json::json!({ "taskId": tid, "streamId": effective_id, "error": e.to_string() }));
                return;
            }
        };
        if let Some(obj) = req_json.as_object_mut() {
            obj.insert("stream".to_string(), serde_json::json!(true));
            obj.insert("model".to_string(), serde_json::json!(provider_model));
            // ★ 移除前端传来的 thinking 控制字段（已用于 provider 路由决策）
            obj.remove("thinking");
            // ★ DeepSeek thinking 模式控制
            if provider_base_url == DEEPSEEK_BASE_URL {
                if thinking_enabled {
                    obj.insert("thinking".to_string(), serde_json::json!({"type": "enabled"}));
                } else {
                    obj.insert("thinking".to_string(), serde_json::json!({"type": "disabled"}));
                }
            }
            // system 字段移入 messages 首条
            if let Some(sys_content) = obj.remove("system").and_then(|v| v.as_str().map(|s| s.to_string())) {
                if !sys_content.is_empty() {
                    if let Some(msgs) = obj.get_mut("messages").and_then(|m| m.as_array_mut()) {
                        msgs.insert(0, serde_json::json!({ "role": "system", "content": sys_content }));
                    }
                }
            }
            if let Some(msgs) = obj.get("messages").and_then(|m| m.as_array()) {
                if msgs.is_empty() {
                    obj.insert("messages".to_string(), serde_json::json!([{ "role": "user", "content": "请继续。" }]));
                }
            }
        }

        let _ = app.emit("llm-started", serde_json::json!({ "taskId": tid.clone(), "streamId": effective_id }));
        call_minimax_stream(app.clone(), tid.clone(), effective_id, &req_json, &provider_base_url, &provider_api_key).await;
    });

    Ok(task_id)
}

/// ★ 直连 MiniMax API 流式调用（不再经过 Gateway）
/// ★ 流式调用，支持多 provider（DeepSeek / MiniMax）
async fn call_minimax_stream(
    app: tauri::AppHandle,
    task_id: String,
    effective_id: String,
    request: &serde_json::Value,
    base_url: &str,
    api_key: &str,
) {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(3600)) // ★ 60分钟，DeepSeek 384K输出需要很长时间
        .connect_timeout(Duration::from_secs(30))
        .tcp_keepalive(Some(Duration::from_secs(30))) // ★ 防止代理/防火墙关闭空闲TCP
        .pool_idle_timeout(Some(Duration::from_secs(90))) // ★ 连接池空闲超时
        .tcp_nodelay(true) // ★ 禁用 Nagle，降低延迟
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[minimax:stream] [CLIENT ERROR] {}", e);
            let _ = app.emit(
                "llm-error",
                serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": e.to_string() })
            );
            return;
        }
    };

    let mut req = request.clone();
    req["stream"] = serde_json::Value::Bool(true);

    // ★ cap max_tokens 根据 provider 模型上限
    // MiniMax-M2.7: max 196608, DeepSeek V4 Pro: max 393216
    if let Some(mt) = req.get("max_tokens").and_then(|v| v.as_u64()) {
        let cap: u64 = if base_url.contains("deepseek") { 393216 } else { 163840 };
        if mt > cap {
            req["max_tokens"] = serde_json::json!(cap);
            eprintln!("[MAX_TOKENS CAP] {} -> {} (provider limit)", mt, cap);
        }
    }

    if let Some(msgs) = req.get("messages").and_then(|m| m.as_array()) {
        if msgs.is_empty() {
            req["messages"] = serde_json::json!([{ "role": "user", "content": "请继续。" }]);
        }
    }

    let body = match serde_json::to_string(&req) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("[minimax:stream] [JSON ERROR] {}", e);
            let _ = app.emit(
                "llm-error",
                serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": e.to_string() })
            );
            return;
        }
    };

    let url = format!("{}/chat/completions", base_url);
    let log_path = std::path::PathBuf::from("C:\\Users\\Yirin\\.qclaw\\workspace\\omni-openclaw.log");

    fn write_log(log_path: &std::path::Path, msg: &str) {
        // ★ 日志 rotate：超过 10MB 时截断保留末尾 4MB
        if let Ok(metadata) = std::fs::metadata(log_path) {
            if metadata.len() > 10 * 1024 * 1024 {
                if let Ok(content) = std::fs::read_to_string(log_path) {
                    let keep = content.len().saturating_sub(4 * 1024 * 1024);
                    let _ = std::fs::write(log_path, &content[keep..]);
                }
            }
        }
        let _ = std::fs::OpenOptions::new().create(true).append(true).open(log_path).and_then(|mut f| {
            use std::io::Write;
            writeln!(f, "[{}] {}", chrono::Local::now().format("%H:%M:%S%.3f"), msg)
        });
    }

    // ★ 流式 API 认证（支持多 provider）
    let req_builder = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .body(body);

    let resp = match req_builder.send().await
    {
        Ok(r) => r,
        Err(e) => {
            write_log(&log_path, &format!("[STREAM CONNECT ERROR] {}", e));
            let _ = app.emit(
                "llm-error",
                serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("connection failed: {}", e) })
            );
            return;
        }
    };

    if !resp.status().is_success() {
        let status_code = resp.status().as_u16();
        let body_bytes = resp.bytes().await.unwrap_or_default();
        let body_text = String::from_utf8_lossy(&body_bytes).to_string();
        write_log(&log_path, &format!("[STREAM HTTP ERROR] {}: {}", status_code, &body_text[..body_text.len().min(200)]));
        let _ = app.emit(
            "llm-error",
            serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("{}: {}", status_code, body_text) })
        );
        return;
    }

    use futures_util::StreamExt;

    let stream = resp.bytes_stream();
    futures_util::pin_mut!(stream);

    let mut full_content = String::new();
    let mut stream_aborted = false; // ★ 标记流是否异常中断
    let mut line_buffer = String::new(); // ★ 行缓冲：处理 TCP 分包导致的 SSE 行截断
    let mut usage: Option<serde_json::Value> = None; // ★ 解析流式 usage

    // ★ 每个 chunk 的读取超时：600秒无新数据则判定连接断开
    // DeepSeek thinking 可能持续数分钟无 content 输出，但 reasoning chunk 会持续到来
    // 只要 SSE 流有数据（包括 reasoning），这个计时器会被自动重置
    let chunk_timeout = std::time::Duration::from_secs(600);

    loop {
        let chunk_result = tokio::time::timeout(chunk_timeout, stream.next()).await;
        match chunk_result {
            Ok(Some(Ok(chunk_data))) => {
                let text = String::from_utf8_lossy(&chunk_data);
                write_log(&log_path, &format!("[STREAM READ] {} bytes, {} lines", chunk_data.len(), text.lines().count()));
                // ★ 行缓冲：TCP 分包可能导致 SSE 行被截断，累积到完整行再处理
                line_buffer.push_str(&text);
                while let Some(newline_pos) = line_buffer.find('\n') {
                    let complete_line = line_buffer[..newline_pos].trim().to_string();
                    line_buffer = line_buffer[newline_pos + 1..].to_string();
                    if !complete_line.starts_with("data:") {
                        continue;
                    }
                    let data = complete_line.strip_prefix("data:").unwrap_or(&complete_line).trim();
                    if data.is_empty() || data == "[DONE]" {
                        continue;
                    }

                    match serde_json::from_str::<serde_json::Value>(data) {
                        Ok(json) => {
                            // ★ 提取流式 usage（部分 provider 在最后一个 chunk 中返回）
                            if let Some(u) = json.get("usage") {
                                usage = Some(u.clone());
                            }
                            // ★ 调试：记录原始 SSE data 的 choices 结构
                            let has_content = json.pointer("/choices/0/delta/content").is_some();
                            let has_reasoning = json.pointer("/choices/0/delta/reasoning_content").is_some();
                            let delta_content = json.pointer("/choices/0/delta/content")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            write_log(&log_path, &format!("[SSE DATA] has_content={} has_reasoning={} delta_len={}", has_content, has_reasoning, delta_content.len()));
                            if has_reasoning && delta_content.is_empty() {
                                // ★ reasoning-only chunk：发心跳事件 + 空chunk事件，双保险重置前端静默计时器
                                let _ = app.emit("llm-reasoning", serde_json::json!({
                                    "taskId": task_id,
                                    "streamId": effective_id,
                                }));
                                // 同时发一个空 content 的 chunk，确保前端 llm-chunk 监听器也重置
                                let _ = app.emit("llm-chunk", serde_json::json!({
                                    "taskId": task_id,
                                    "streamId": effective_id,
                                    "content": "",
                                    "fullContent": clean_minimax_content(&full_content),
                                }));
                            }
                            if !delta_content.is_empty() {
                                full_content.push_str(delta_content);
                                let cleaned_sofar = clean_minimax_content(&full_content);
                                let chunk_payload = serde_json::json!({
                                    "taskId": task_id, "streamId": effective_id, "content": delta_content,
                                    "fullContent": &cleaned_sofar,
                                });
                                let emit_result = app.emit("llm-chunk", chunk_payload);
                                write_log(&log_path, &format!("[EMIT CHUNK] full_len={} status={}", full_content.len(), if emit_result.is_ok() { "ok" } else { "err" }));
                                if let Err(e) = emit_result {
                                    write_log(&log_path, &format!("[STREAM EMIT FAILED] {}", e));
                                }
                            }
                        }
                        Err(e) => {
                            let preview = if data.len() > 80 { &data[..80] } else { data };
                            write_log(&log_path, &format!("[STREAM JSON ERR] {} data={}", e, preview));
                        }
                    }
                } // end for line
            }
            Ok(Some(Err(e))) => {
                write_log(&log_path, &format!("[STREAM READ ERROR] {} full_content_len={}", e, full_content.len()));
                stream_aborted = true;
                break;
            }
            Ok(None) => break, // 流正常结束
            Err(_) => {
                write_log(&log_path, &format!("[STREAM CHUNK TIMEOUT] no data for {:?}, treating as connection lost, full_content_len={}", chunk_timeout, full_content.len()));
                stream_aborted = true;
                break;
            }
        }
    } // end loop

    // ★ 流异常中断时的处理：自动重连 vs partial vs fallback
    if stream_aborted {
        if full_content.len() > 5000 {
            // ★ 大量内容已生成（>5K字符），说明是网络中断而非模型问题
            // 自动重连续传：将已有内容放入 assistant message，请求模型继续
            write_log(&log_path, &format!("[STREAM RECONNECT] attempting auto-continue with {} chars of partial content", full_content.len()));
            
            let cleaned_partial = clean_minimax_content(&full_content);
            // 构造续写请求：在原始 messages 末尾追加 assistant 的 partial 输出 + user 的续写指令
            let mut continue_req = request.clone();
            if let Some(obj) = continue_req.as_object_mut() {
                if let Some(msgs) = obj.get_mut("messages").and_then(|m| m.as_array_mut()) {
                    // 追加 assistant 的 partial 输出
                    msgs.push(serde_json::json!({ "role": "assistant", "content": &cleaned_partial }));
                    // 追加续写指令
                    msgs.push(serde_json::json!({ "role": "user", "content": "请从你上次输出的最后一个完整位置继续输出。不要重复已有内容，直接继续即可。" }));
                }
            }
            
            // 发出续写请求
            let continue_task_id = format!("{}-cont", task_id);
            write_log(&log_path, &format!("[STREAM RECONNECT] new task_id={}", continue_task_id));
            
            // 先把 partial 内容发给前端，让它知道进度没丢
            let _ = app.emit("llm-chunk", serde_json::json!({
                "taskId": task_id,
                "streamId": effective_id,
                "content": "",
                "fullContent": &cleaned_partial,
            }));
            
            // 发起续写流
            let continue_url = format!("{}/chat/completions", base_url);
            let continue_body = match serde_json::to_string(&continue_req) {
                Ok(b) => b,
                Err(e) => {
                    write_log(&log_path, &format!("[RECONNECT JSON ERROR] {}", e));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect failed: {}", e), "usage": &usage }));
                    return;
                }
            };
            
            let continue_resp = match client
                .post(&continue_url)
                .header("Authorization", format!("Bearer {}", api_key))
                .header("Content-Type", "application/json")
                .body(continue_body)
                .send().await
            {
                Ok(r) if r.status().is_success() => r,
                Ok(r) => {
                    let status = r.status().as_u16();
                    let err_body = r.bytes().await.unwrap_or_default();
                    let err_text = String::from_utf8_lossy(&err_body);
                    write_log(&log_path, &format!("[RECONNECT HTTP ERROR] {} {}", status, &err_text[..err_text.len().min(200)]));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect HTTP {}", status), "usage": &usage }));
                    return;
                }
                Err(e) => {
                    write_log(&log_path, &format!("[RECONNECT CONNECT ERROR] {}", e));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect failed: {}", e), "usage": &usage }));
                    return;
                }
            };
            
            // 成功建立续写流，读取续写内容并追加到 full_content
            write_log(&log_path, "[RECONNECT STREAM START] reading continuation...");
            let continue_stream = continue_resp.bytes_stream();
            futures_util::pin_mut!(continue_stream);
            let mut continue_content = String::new();
            let mut continue_aborted = false;
            let mut cont_line_buffer = String::new(); // ★ 行缓冲：处理 TCP 分包
            let cont_chunk_timeout = std::time::Duration::from_secs(600);
            
            loop {
                let chunk_result = tokio::time::timeout(cont_chunk_timeout, continue_stream.next()).await;
                match chunk_result {
                    Ok(Some(Ok(chunk_data))) => {
                        let text = String::from_utf8_lossy(&chunk_data);
                        cont_line_buffer.push_str(&text);
                        while let Some(newline_pos) = cont_line_buffer.find('\n') {
                            let line = cont_line_buffer[..newline_pos].trim().to_string();
                            cont_line_buffer = cont_line_buffer[newline_pos + 1..].to_string();
                            if !line.starts_with("data:") { continue; }
                            let data = line.trim_start_matches("data:").trim();
                            if data.is_empty() || data == "[DONE]" { continue; }
                            match serde_json::from_str::<serde_json::Value>(data) {
                                Ok(json) => {
                                    if let Some(u) = json.get("usage") {
                                        usage = Some(u.clone());
                                    }
                                    let delta_content = json.pointer("/choices/0/delta/content")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("");
                                    let has_reasoning = json.pointer("/choices/0/delta/reasoning_content").is_some();
                                    if has_reasoning && delta_content.is_empty() {
                                        let _ = app.emit("llm-reasoning", serde_json::json!({ "taskId": task_id, "streamId": effective_id }));
                                        let _ = app.emit("llm-chunk", serde_json::json!({
                                            "taskId": task_id,
                                            "streamId": effective_id,
                                            "content": "",
                                            "fullContent": clean_minimax_content(&format!("{}{}", full_content, continue_content)),
                                        }));
                                    }
                                    if !delta_content.is_empty() {
                                        continue_content.push_str(delta_content);
                                        let combined = format!("{}{}", full_content, continue_content);
                                        let cleaned_combined = clean_minimax_content(&combined);
                                        let _ = app.emit("llm-chunk", serde_json::json!({
                                            "taskId": task_id,
                                            "streamId": effective_id,
                                            "content": delta_content,
                                            "fullContent": &cleaned_combined,
                                        }));
                                    }
                                }
                                Err(e) => {
                                    write_log(&log_path, &format!("[RECONNECT JSON ERR] {}", e));
                                }
                            }
                        }
                    }
                    Ok(Some(Err(e))) => {
                        write_log(&log_path, &format!("[RECONNECT READ ERROR] {} continue_content_len={}", e, continue_content.len()));
                        continue_aborted = true;
                        break;
                    }
                    Ok(None) => break, // 正常结束
                    Err(_) => {
                        write_log(&log_path, &format!("[RECONNECT CHUNK TIMEOUT] continue_content_len={}", continue_content.len()));
                        continue_aborted = true;
                        break;
                    }
                }
            }
            
            // 合并原始内容 + 续写内容
            let final_content = format!("{}{}", full_content, continue_content);
            let final_cleaned = clean_minimax_content(&final_content);
            write_log(&log_path, &format!("[RECONNECT RESULT] original={} continue={} final={} aborted={}",
                full_content.len(), continue_content.len(), final_content.len(), continue_aborted));
            
            if continue_aborted && continue_content.is_empty() {
                // 续写也失败了且没有新内容，发 partial
                let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "partial": true, "error": format!("stream truncated at {} chars, reconnect also failed", final_content.len()), "usage": &usage }));
            } else {
                // 续写有内容（无论续写流是否也中断了），发最终结果
                // 如果续写也中断了，标记 partial 让前端知道可能不完整
                if continue_aborted {
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "partial": true, "error": format!("reconnected stream also truncated at {} total chars", final_content.len()), "usage": &usage }));
                } else {
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "usage": &usage }));
                }
            }
            return;
        } else if full_content.len() > 100 {
            write_log(&log_path, &format!("[STREAM PARTIAL DONE] using {} chars as partial result", full_content.len()));
            let cleaned = clean_minimax_content(&full_content);
            let _ = app.emit("llm-chunk", serde_json::json!({
                "taskId": task_id,
                "streamId": effective_id,
                "content": "",
                "fullContent": &cleaned,
            }));
            let _ = app.emit("llm-done", serde_json::json!({
                "taskId": task_id,
                "streamId": effective_id,
                "content": &cleaned,
                "partial": true,
                "error": format!("stream truncated at {} chars", full_content.len()),
                "usage": &usage,
            }));
            return;
        } else {
            write_log(&log_path, &format!("[FALLBACK CURL] stream got {} chars, retrying non-streaming", full_content.len()));
            let mut nonstream_req = request.clone();
            nonstream_req["stream"] = serde_json::Value::Bool(false);
            match call_minimax_curl(&nonstream_req, base_url, api_key).await {
                Ok((full, fallback_usage)) if full.len() > 5 => {
                    write_log(&log_path, &format!("[FALLBACK OK] len={}", full.len()));
                    let _ = app.emit("llm-chunk", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &full, "fullContent": &full }));
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &full, "usage": fallback_usage }));
                }
                Ok((full, _)) => {
                    write_log(&log_path, &format!("[FALLBACK EMPTY] curl returned {} bytes, treating as error", full.len()));
                    let _ = app.emit("llm-error", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("stream truncated; fallback returned empty content ({} bytes)", full.len()) }));
                }
                Err(e2) => {
                    write_log(&log_path, &format!("[FALLBACK FAIL] {}", e2));
                    let _ = app.emit("llm-error", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("stream truncated; fallback also failed: {}", e2) }));
                }
            }
            return; // fallback 后提前返回
        }
    }

    write_log(&log_path, &format!("[STREAM DONE] len={} empty={}", full_content.len(), full_content.is_empty()));
    // ★ 安全截取前200字符用于日志（避免按字节截断 UTF-8 导致 panic）
    let raw_preview: String = full_content.chars().take(200).collect();
    write_log(&log_path, &format!("[RAW PREVIEW] {}...(total {} chars)", raw_preview, full_content.len()));

    let clean_content = clean_minimax_content(&full_content);
    let clean_preview: String = clean_content.chars().take(200).collect();
    write_log(&log_path, &format!("[CLEAN PREVIEW] {}...(total {} chars)", clean_preview, clean_content.len()));

    let done_result = app.emit(
        "llm-done",
        serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &clean_content, "usage": &usage }),
    );
    write_log(&log_path, &format!("[EMIT DONE] raw={} clean={} status={}", full_content.len(), clean_content.len(), if done_result.is_ok() { "ok" } else { "err" }));
}

/// ★ 直连 MiniMax API 非流式 curl 调用（fallback 用）
async fn call_minimax_curl(
    request: &serde_json::Value,
    base_url: &str,
    api_key: &str,
) -> Result<(String, Option<serde_json::Value>), String> {
    let body = serde_json::to_string(request).map_err(|e| e.to_string())?;
    let req_file = std::env::temp_dir().join(format!("omni_req_ns_{}.json", uuid::Uuid::new_v4()));
    std::fs::write(&req_file, &body).map_err(|e| format!("write req file failed: {}", e))?;

    let url = format!("{}/chat/completions", base_url);
    let curl_args = |timeout: u64| -> Vec<String> {
        vec![
            "-s".to_string(), "-X".to_string(), "POST".to_string(),
            url.clone(),
            "-H".to_string(), format!("Authorization: Bearer {}", api_key),
            "-H".to_string(), "Content-Type: application/json".to_string(),
            "--data-binary".to_string(), req_file.to_string_lossy().to_string(),
            "--max-time".to_string(), timeout.to_string(),
        ]
    };

    let mut last_err = String::new();
    for attempt in 1..=3 {
        let output = tokio::process::Command::new("curl")
            .args(&curl_args(240))
            .stdin(std::process::Stdio::null())
            .output()
            .await
            .map_err(|e| format!("curl spawn failed: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            last_err = format!("curl failed (attempt {}): {}", attempt, stderr);
            if attempt < 3 {
                tokio::time::sleep(tokio::time::Duration::from_secs(3)).await;
                continue;
            }
            let _ = std::fs::remove_file(&req_file);
            return Err(last_err);
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let json: serde_json::Value = match serde_json::from_str(&stdout) {
            Ok(v) => v,
            Err(e) => {
                last_err = format!("curl JSON parse error: {} | raw: {}", e, &stdout[..stdout.len().min(200)]);
                if attempt < 3 {
                    tokio::time::sleep(tokio::time::Duration::from_secs(3)).await;
                    continue;
                }
                let _ = std::fs::remove_file(&req_file);
                return Err(last_err);
            }
        };

        let content = json
            .pointer("/choices/0/message/content")
            .and_then(|c| c.as_str())
            .map(String::from)
            .unwrap_or_default();

        let usage = json.get("usage").cloned();
        let _ = std::fs::remove_file(&req_file);
        return Ok((content, usage));
    }

    let _ = std::fs::remove_file(&req_file);
    Err(last_err)
}

/// ★ 直连 MiniMax API 非流式调用（不再经过 Gateway）
async fn call_minimax_internal(
    request: &serde_json::Value,
    base_url: &str,
    api_key: &str,
) -> Result<(String, Option<serde_json::Value>), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let body = serde_json::to_string(request).map_err(|e| e.to_string())?;
    let url = format!("{}/chat/completions", base_url);

    for attempt in 1..=3 {
        let resp = match client
            .post(&url)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .body(body.clone())
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                if attempt < 3 {
                    continue;
                }
                return Err(format!("connection failed: {}", e));
            }
        };

        let status = resp.status();
        if !status.is_success() {
            let body_bytes = resp.bytes().await.unwrap_or_default();
            let body_text = String::from_utf8_lossy(&body_bytes).to_string();
            if attempt < 3 {
                continue;
            }
            return Err(format!("{}: {}", status.as_u16(), body_text));
        }

        let body_bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        let json: serde_json::Value =
            serde_json::from_slice(&body_bytes).map_err(|e| format!("JSON parse error: {}", e))?;

        let content = json
            .pointer("/choices/0/message/content")
            .and_then(|c| c.as_str())
            .map(String::from)
            .unwrap_or_default();

        let usage = json.get("usage").cloned();
        return Ok((content, usage));
    }

    Err("max retries exceeded".to_string())
}

// ★ 已删除 check_pending_result — 非流式调用不再使用轮询模式

#[tauri::command]
// ★ 已删除 clear_session / check_openclaw_status / check_all_agents_health — 直连 LLM API


// ============================================================================
// Omni 演绎工厂自动化编排命令
// ============================================================================

fn is_prompt_echo(content: &str) -> bool {
    let lower = content.to_lowercase();
    lower.starts_with("the user wants me to be")
        || lower.starts_with("用户希望我")
        || content.contains("让我为当前场景写旁白")
        || content.contains("Let me write a narration")
        || content.contains("我需要为当前场景")
        || (content.len() < 25 && (lower.contains("narrat") || lower.contains("场景") || lower.contains("旁白")))
}

fn clean_minimax_response(raw: &str) -> String {
    let trimmed = raw.trim_start();
    if trimmed.starts_with("[{") && trimmed.contains("\"type\"") {
        if let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(trimmed) {
            let texts: Vec<&str> = arr.iter()
                .filter(|v| v.get("type").and_then(|t| t.as_str()) == Some("text"))
                .filter_map(|v| v.get("text").and_then(|t| t.as_str()))
                .collect();
            if !texts.is_empty() {
                return texts.join("");
            }
        }
    }
    let re_think = regex::Regex::new(r"(?is)<think(?:ing)?>.*?</think(?:ing)?>").unwrap();
    let re_reason = regex::Regex::new(r"(?is)<reasoning>.*?</reasoning>").unwrap();
    let t = re_think.replace_all(raw, "").into_owned();
    re_reason.replace_all(&t, "").into_owned()
}

#[derive(Debug, Clone)]
struct OrchestrateOptions {
    scene_title: String,
    scene_events: Vec<String>,
    actor_a_name: String,
    actor_a_profile: String,
    actor_b_name: String,
    actor_b_profile: String,
    outline_context: String,
    start_event_index: usize,
    resume_from_state: Option<String>,
}

impl Default for OrchestrateOptions {
    fn default() -> Self {
        OrchestrateOptions {
            scene_title: "场景".to_string(),
            scene_events: vec![],
            actor_a_name: "演员A".to_string(),
            actor_a_profile: "".to_string(),
            actor_b_name: "演员B".to_string(),
            actor_b_profile: "".to_string(),
            outline_context: "".to_string(),
            start_event_index: 0,
            resume_from_state: None,
        }
    }
}

impl OrchestrateOptions {
    fn from_state_json(state_json: &str) -> Result<Self, String> {
        let v: serde_json::Value = serde_json::from_str(state_json)
            .map_err(|e| format!("state parse error: {}", e))?;
        let mut opts = OrchestrateOptions::default();
        if let Some(scene) = v.get("currentScene").or(v.get("scene")) {
            if let Some(t) = scene.get("title").and_then(|t| t.as_str()) {
                opts.scene_title = t.to_string();
            }
            if let Some(events) = scene.get("events").and_then(|e| e.as_array()) {
                opts.scene_events = events.iter().filter_map(|e| e.as_str().map(String::from)).collect();
            }
        }
        if let Some(actors) = v.get("actors").or(v.get("characters")).and_then(|a| a.as_array()) {
            for (i, actor) in actors.iter().enumerate() {
                if let Some(name) = actor.get("name").and_then(|n| n.as_str()) {
                    let profile = actor.get("profile").and_then(|p| p.as_str()).unwrap_or("");
                    if i == 0 {
                        opts.actor_a_name = name.to_string();
                        opts.actor_a_profile = profile.to_string();
                    } else if i == 1 {
                        opts.actor_b_name = name.to_string();
                        opts.actor_b_profile = profile.to_string();
                    }
                }
            }
        }
        if let Some(outline) = v.get("outlineRawContent").or(v.get("outline")).and_then(|o| o.as_str()) {
            opts.outline_context = outline.to_string();
        }
        if let Some(idx) = v.get("currentEventIndex").or(v.get("eventIndex")).and_then(|i| i.as_u64()) {
            opts.start_event_index = idx as usize;
        }
        if let Some(state) = v.get("resumeState").or(v.get("state")).and_then(|s| s.as_str()) {
            opts.resume_from_state = Some(state.to_string());
        }
        Ok(opts)
    }
}

#[derive(Debug, serde::Serialize)]
struct OrchestrateResult {
    status: String,  // "running" | "completed" | "error" | "waiting"
    current_event_index: usize,
    dialogue_data: Vec<DialogueEntry>,
    last_actor: String,
    last_content_preview: String,
    error_message: Option<String>,
    is_prompt_echo: bool,
    needs_retry: bool,
}

#[derive(Debug, serde::Serialize)]
struct DialogueEntry {
    actor: String,
    speaker: String,
    content: String,
    event_index: usize,
    timestamp: String,
}

impl Default for OrchestrateResult {
    fn default() -> Self {
        OrchestrateResult {
            status: "waiting".to_string(),
            current_event_index: 0,
            dialogue_data: vec![],
            last_actor: String::new(),
            last_content_preview: String::new(),
            error_message: None,
            is_prompt_echo: false,
            needs_retry: false,
        }
    }
}

/// Call a single agent and return clean content. Returns (success, content, is_echo, error)
async fn call_agent_with_retry(
    agent_name: &str,
    system_prompt: &str,
    user_message: &str,
    max_tokens: u32,
    temperature: f32,
    max_retries: usize,
) -> (bool, String, bool, Option<String>) {
    // ★ 根据 role 选择 provider
    let keys = load_api_keys();
    let (agent_base_url, agent_api_key, agent_model, _thinking_enabled) = provider_for_role(agent_name, &serde_json::json!({}), &keys.minimax_key, &keys.deepseek_key);
    for attempt in 0..=max_retries {
        if attempt > 0 {
            tokio::time::sleep(tokio::time::Duration::from_secs(2 * attempt as u64)).await;
        }
        let request = serde_json::json!({
            "model": agent_model,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_message }
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": false
        });
        match call_minimax_internal(&request, &agent_base_url, &agent_api_key).await {
            Ok((raw, _)) => {
                let clean = clean_minimax_response(&raw);
                let echo = is_prompt_echo(&clean);
                if !echo {
                    return (true, clean, false, None);
                }
                if attempt >= max_retries {
                    return (false, clean, true, Some("prompt echo after max retries".to_string()));
                }
            }
            Err(e) => {
                if attempt >= max_retries {
                    return (false, String::new(), false, Some(e));
                }
            }
        }
    }
    (false, String::new(), false, Some("max retries exceeded".to_string()))
}

#[tauri::command]
async fn orchestrate_production(
    _action: String,
    state_json: Option<String>,
) -> Result<OrchestrateResult, String> {
    // ★ 直连 LLM API 模式 — 无需端口健康检查

    // ── Parse options from state ─────────────────────────────────────────────
    let state_json = state_json.unwrap_or_else(|| "{}".to_string());
    let opts = OrchestrateOptions::from_state_json(&state_json)
        .map_err(|e| format!("state parse error: {}", e))?;

    if opts.scene_events.is_empty() {
        return Ok(OrchestrateResult {
            status: "completed".to_string(),
            error_message: Some("No more events to process".to_string()),
            ..Default::default()
        });
    }

    let event_idx = opts.start_event_index.min(opts.scene_events.len() - 1);
    let current_event = &opts.scene_events[event_idx];
    let timestamp = chrono::Local::now().format("%H:%M:%S").to_string();

    let mut result = OrchestrateResult::default();
    result.current_event_index = event_idx;

    // ── Step 1: Director narrate ──────────────────────────────────────────────
    let narrator_prompt = format!(
        "场景：{}\n当前事件：{}\n请写一段旁白，描写这个场景的氛围和环境。只输出旁白文字，不要任何解释或格式。",
        opts.scene_title, current_event
    );
    let narrator_system = "你是总导演兼旁白。用简洁有力的文字描写场景环境和氛围。只输出旁白，不要任何格式标记。";
    let (n_ok, narrator_content, narrator_echo, n_err) = call_agent_with_retry(
        "Master_Director", narrator_system, &narrator_prompt, 8000, 0.7, 2
    ).await;

    result.last_actor = "旁白".to_string();
    if n_ok && !narrator_echo {
        result.dialogue_data.push(DialogueEntry {
            actor: "narrator".to_string(),
            speaker: "旁白".to_string(),
            content: narrator_content.clone(),
            event_index: event_idx,
            timestamp: timestamp.clone(),
        });
        result.last_content_preview = narrator_content.chars().take(80).collect::<String>();
        result.status = "running".to_string();
    } else if narrator_echo {
        result.is_prompt_echo = true;
        result.needs_retry = true;
        result.last_content_preview = format!("⚠️ 旁白回显：{}", narrator_content.chars().take(60).collect::<String>());
        result.status = "running".to_string();
        // Add error entry to dialogue_data so frontend sees it
        result.dialogue_data.push(DialogueEntry {
            actor: "narrator".to_string(),
            speaker: "旁白".to_string(),
            content: format!("⚠️ 旁白生成失败（疑似模型回显），事件：{}", current_event),
            event_index: event_idx,
            timestamp: timestamp.clone(),
        });
    } else {
        result.error_message = n_err;
        result.status = "error".to_string();
        return Ok(result);
    }

    // ── Step 2: Actor A ───────────────────────────────────────────────────────
    let actor_a_prompt = format!(
        "【剧本】\n{}\n\n【场景】{}\n【当前事件】{}\n\n【你的角色】{}：{}\n\n请以第一人称沉浸式演绎，输出对话（用引号）、心理（用【】）、动作（用（））。不要重复之前的内容。只输出演绎内容。",
        opts.outline_context, opts.scene_title, current_event,
        opts.actor_a_name, opts.actor_a_profile
    );
    let actor_a_system = format!(
        "你是{}。不是在\"演\"{}，你就是{}本人。沉浸式第一人称角色扮演。\n输出格式：对话用\"引号\"、心理用【】、动作用（）。\n不要输出任何格式说明或解释。只输出演绎内容。",
        opts.actor_a_name, opts.actor_a_name, opts.actor_a_name
    );
    let (a_ok, actor_a_content, actor_a_echo, a_err) = call_agent_with_retry(
        "Actor_A", &actor_a_system, &actor_a_prompt, 8000, 0.8, 2
    ).await;

    let timestamp2 = chrono::Local::now().format("%H:%M:%S").to_string();
    result.last_actor = opts.actor_a_name.clone();
    if a_ok && !actor_a_echo {
        result.dialogue_data.push(DialogueEntry {
            actor: "actor_a".to_string(),
            speaker: opts.actor_a_name.clone(),
            content: actor_a_content.clone(),
            event_index: event_idx,
            timestamp: timestamp2,
        });
        result.last_content_preview = actor_a_content.chars().take(80).collect::<String>();
    } else if actor_a_echo {
        result.is_prompt_echo = true;
        result.needs_retry = true;
        result.last_content_preview = format!("⚠️ {}演绎回显", opts.actor_a_name);
        result.dialogue_data.push(DialogueEntry {
            actor: "actor_a".to_string(),
            speaker: opts.actor_a_name.clone(),
            content: format!("⚠️ {}演绎生成失败（疑似模型回显）", opts.actor_a_name),
            event_index: event_idx,
            timestamp: timestamp2,
        });
    } else {
        result.error_message = a_err;
        result.status = "error".to_string();
        return Ok(result);
    }

    // ── Step 3: Actor B ──────────────────────────────────────────────────────
    let actor_b_prompt = format!(
        "【剧本】\n{}\n\n【场景】{}\n【当前事件】{}\n\n【你的角色】{}：{}\n\n请以第一人称沉浸式演绎，输出对话（用引号）、心理（用【】）、动作（用（））。不要重复之前的内容。只输出演绎内容。",
        opts.outline_context, opts.scene_title, current_event,
        opts.actor_b_name, opts.actor_b_profile
    );
    let actor_b_system = format!(
        "你是{}。不是在\"演\"{}，你就是{}本人。沉浸式第一人称角色扮演。\n输出格式：对话用\"引号\"、心理用【】、动作用（）。\n不要输出任何格式说明或解释。只输出演绎内容。",
        opts.actor_b_name, opts.actor_b_name, opts.actor_b_name
    );
    let (b_ok, actor_b_content, actor_b_echo, b_err) = call_agent_with_retry(
        "Actor_B", &actor_b_system, &actor_b_prompt, 8000, 0.8, 2
    ).await;

    let timestamp3 = chrono::Local::now().format("%H:%M:%S").to_string();
    result.last_actor = opts.actor_b_name.clone();
    if b_ok && !actor_b_echo {
        result.dialogue_data.push(DialogueEntry {
            actor: "actor_b".to_string(),
            speaker: opts.actor_b_name.clone(),
            content: actor_b_content.clone(),
            event_index: event_idx,
            timestamp: timestamp3,
        });
        result.last_content_preview = actor_b_content.chars().take(80).collect::<String>();
        result.status = if event_idx + 1 >= opts.scene_events.len() {
            "completed".to_string()
        } else {
            "running".to_string()
        };
    } else if actor_b_echo {
        result.is_prompt_echo = true;
        result.needs_retry = true;
        result.last_content_preview = format!("⚠️ {}演绎回显", opts.actor_b_name);
        result.dialogue_data.push(DialogueEntry {
            actor: "actor_b".to_string(),
            speaker: opts.actor_b_name.clone(),
            content: format!("⚠️ {}演绎生成失败（疑似模型回显）", opts.actor_b_name),
            event_index: event_idx,
            timestamp: timestamp3,
        });
        result.status = "running".to_string();
    } else {
        result.error_message = b_err;
        result.status = "error".to_string();
        return Ok(result);
    }

    // ── Save progress ─────────────────────────────────────────────────────────
    let next_event = event_idx + 1;
    let next_state = if next_event < opts.scene_events.len() {
        serde_json::json!({
            "scene": {
                "title": opts.scene_title,
                "events": opts.scene_events
            },
            "actors": [
                {"name": opts.actor_a_name, "profile": opts.actor_a_profile},
                {"name": opts.actor_b_name, "profile": opts.actor_b_profile}
            ],
            "outlineRawContent": opts.outline_context,
            "currentEventIndex": next_event,
            "status": result.status.clone()
        })
    } else {
        serde_json::json!({
            "scene": {"title": opts.scene_title, "events": opts.scene_events},
            "actors": [
                {"name": opts.actor_a_name, "profile": opts.actor_a_profile},
                {"name": opts.actor_b_name, "profile": opts.actor_b_profile}
            ],
            "outlineRawContent": opts.outline_context,
            "currentEventIndex": next_event,
            "status": "completed"
        })
    };

    atomic_write(
        state_file("production_factory_state.json")?,
        next_state.to_string()
    ).await.map_err(|e| format!("save state error: {}", e))?;

    Ok(result)
}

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

#[tauri::command]
async fn read_shared_file(filename: String) -> Result<String, String> {
    let path = shared_workspace_path(Some(&filename))?;
    tokio::fs::read_to_string(&path).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn write_shared_file(filename: String, content: String) -> Result<(), String> {
    let path = shared_workspace_path(Some(&filename))?;
    atomic_write(&path, content).await
}

/// 共享工作区根目录。解析顺序：
/// 1. `OMNI_SHARED_WORKSPACE` 环境变量（测试/开发覆盖）
/// 2. 旧路径 `D:\Omni-Factory\shared_workspace` —— **仅在已存在时** 使用，
///    保证老用户历史数据不迁移即可继续读写
/// 3. OS app-data 目录：Windows `%APPDATA%\omni-factory\shared_workspace`，
///    其它平台退化到 `$HOME/.local/share/omni-factory/shared_workspace`
///
/// 前两种情况保持既有目录，第三种会按需 `create_dir_all`。
fn shared_workspace_root() -> Result<std::path::PathBuf, String> {
    if let Ok(env_root) = std::env::var("OMNI_SHARED_WORKSPACE") {
        let p = std::path::PathBuf::from(env_root);
        std::fs::create_dir_all(&p).map_err(|e| format!("create shared workspace (env): {}", e))?;
        return Ok(p);
    }

    let legacy = std::path::PathBuf::from("D:\\Omni-Factory\\shared_workspace");
    if legacy.exists() {
        return Ok(legacy);
    }

    let base = std::env::var_os("APPDATA")
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME")
                .or_else(|| std::env::var_os("USERPROFILE"))
                .map(|h| std::path::PathBuf::from(h).join(".local").join("share"))
        })
        .ok_or_else(|| "cannot resolve OS app-data dir".to_string())?;
    let root = base.join("omni-factory").join("shared_workspace");
    std::fs::create_dir_all(&root).map_err(|e| format!("create shared workspace: {}", e))?;
    Ok(root)
}

fn shared_workspace_path(filename: Option<&str>) -> Result<std::path::PathBuf, String> {
    let base = shared_workspace_root()?;
    if let Some(name) = filename {
        let candidate = std::path::Path::new(name);
        if candidate.is_absolute() || name.contains("..") {
            return Err("invalid shared filename".to_string());
        }
        Ok(base.join(candidate))
    } else {
        Ok(base)
    }
}

/// 已知状态文件的封装，避免每个 Tauri 命令都拼字符串。
fn state_file(name: &str) -> Result<std::path::PathBuf, String> {
    shared_workspace_path(Some(name))
}

/// 原子写入：先写到同目录 `.{name}.tmp.{uuid}`，再 `rename` 覆盖目标文件。
///
/// 相较 `tokio::fs::write` 的优势：
/// - 写入过程若进程崩溃／断电，目标文件保持旧内容，不会留下截断后的 JSON。
/// - 阅读侧永远看到一个完整版本（Windows 的 `MoveFileEx` 与 POSIX 的 `rename` 均为原子操作）。
///
/// 用于所有 `state_file(*)` 路径以及 `write_shared_file` / `write_binary_shared_file`。
async fn atomic_write<P: AsRef<std::path::Path>>(path: P, contents: impl AsRef<[u8]>) -> Result<(), String> {
    let path = path.as_ref();
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await
            .map_err(|e| format!("atomic write (mkdir {}): {}", parent.display(), e))?;
    }
    let filename = path.file_name()
        .ok_or_else(|| format!("atomic write: path has no file name ({})", path.display()))?
        .to_string_lossy()
        .into_owned();
    let tmp = path.with_file_name(format!(".{}.tmp.{}", filename, uuid::Uuid::new_v4()));
    if let Err(e) = tokio::fs::write(&tmp, contents.as_ref()).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(format!("atomic write (tmp {}): {}", tmp.display(), e));
    }
    if let Err(e) = tokio::fs::rename(&tmp, path).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(format!("atomic write (rename -> {}): {}", path.display(), e));
    }
    Ok(())
}

#[tauri::command]
async fn open_shared_workspace() -> Result<(), String> {
    let path = shared_workspace_path(None)?;
    tokio::fs::create_dir_all(&path).await.map_err(|e| e.to_string())?;
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn reveal_shared_file(filename: String) -> Result<(), String> {
    let path = shared_workspace_path(Some(&filename))?;
    if tokio::fs::metadata(&path).await.is_err() {
        return Err(format!("file not found: {}", filename));
    }
    let select_arg = format!("/select,{}", path.display());
    std::process::Command::new("explorer.exe")
        .arg(select_arg)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ===== ★ 联网搜索（DuckDuckGo Lite，无需API key） =====
#[tauri::command]
async fn search_web(query: String, max_results: Option<usize>) -> Result<String, String> {
    let max = max_results.unwrap_or(5);
    let url = format!("https://lite.duckduckgo.com/lite/?q={}", urlencoding::encode(&query));

    let proxy = reqwest::Proxy::all("http://127.0.0.1:3067").map_err(|e| e.to_string())?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .proxy(proxy)
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client.get(&url)
        .send()
        .await
        .map_err(|e| format!("搜索请求失败: {}", e))?
        .text()
        .await
        .map_err(|e| format!("读取搜索结果失败: {}", e))?;

    // 简单HTML解析：提取搜索结果
    let mut results: Vec<serde_json::Value> = Vec::new();
    let lines: Vec<&str> = resp.lines().collect();
    let mut i = 0;
    while i < lines.len() && results.len() < max {
        let line = lines[i].trim();
        // DuckDuckGo Lite 结果在 <a class="result-link"> 和后续的 <td class="result-snippet"> 中
        if line.contains("result-link") || line.contains("result__a") {
            // 提取标题和URL
            let title = extract_between(line, ">", "</a").unwrap_or_default();
            let href = extract_between(line, "href=\"", "\"").unwrap_or_default();
            // 下一行通常是摘要
            let mut snippet = String::new();
            for j in (i+1)..lines.len().min(i+5) {
                if lines[j].contains("result__snippet") || lines[j].contains("result-snippet") {
                    snippet = strip_html(lines[j]);
                    break;
                }
            }
            if !title.is_empty() {
                results.push(serde_json::json!({
                    "title": title.trim(),
                    "url": href.trim(),
                    "snippet": snippet.trim()
                }));
            }
        }
        i += 1;
    }

    // 如果HTML解析失败，尝试提取纯文本结果
    if results.is_empty() {
        // 降级：提取所有 <a> 标签后面的文本
        let body = strip_html(&resp);
        let sentences: Vec<&str> = body.split(". ").filter(|s: &&str| s.len() > 20).collect();
        for (i, s) in sentences.iter().enumerate().take(max) {
            results.push(serde_json::json!({
                "title": format!("结果{}", i+1),
                "url": "",
                "snippet": s.trim()
            }));
        }
    }

    if results.is_empty() {
        return Ok(serde_json::json!({"results": [], "note": "未找到相关结果"}).to_string());
    }

    Ok(serde_json::json!({"results": results}).to_string())
}

fn extract_between<'a>(s: &'a str, start: &str, end: &str) -> Option<&'a str> {
    let si = s.find(start)? + start.len();
    let rest = &s[si..];
    let ei = rest.find(end)?;
    Some(&rest[..ei])
}

fn strip_html(s: &str) -> String {
    let mut result = String::new();
    let mut in_tag = false;
    for c in s.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => result.push(c),
            _ => {}
        }
    }
    result.trim().to_string()
}

#[tauri::command]
async fn write_binary_shared_file(filename: String, data: Vec<u8>) -> Result<(), String> {
    let path = shared_workspace_path(Some(&filename))?;
    atomic_write(&path, data).await
}

#[tauri::command]
async fn save_production_chapters(chapters: String) -> Result<(), String> {
    let path = state_file("production_chapters.json")?;
    atomic_write(&path, chapters).await
}

#[tauri::command]
async fn load_production_chapters() -> Result<String, String> {
    let path = state_file("production_chapters.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("[]".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

// ★ 已删除 read_agent_soul — 不再需要读取 Agent SOUL.md，system prompt 由前端传入

// ===== ★ 精修工厂持久化 =====
#[tauri::command]
async fn save_refinery_state(state: String) -> Result<(), String> {
    let path = state_file("refinery_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
async fn load_refinery_state() -> Result<String, String> {
    let path = state_file("refinery_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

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

// ★ 演绎工厂状态持久化
#[tauri::command]
async fn save_production_factory_state(state: String) -> Result<(), String> {
    let path = state_file("production_factory_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
async fn load_production_factory_state() -> Result<String, String> {
    let path = state_file("production_factory_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn delete_production_factory_state() -> Result<(), String> {
    let path = state_file("production_factory_state.json")?;
    tokio::fs::remove_file(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound { String::new() }
        else { e.to_string() }
    })
}

// ★ 剧本工厂状态持久化
#[tauri::command]
async fn save_script_factory_state(state: String) -> Result<(), String> {
    let path = state_file("script_factory_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
async fn load_script_factory_state() -> Result<String, String> {
    let path = state_file("script_factory_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}


// ★ 已删除 Hermes Memory System — Omni 不应操作 Yalili (D盘) 的文件

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Arc::new(Mutex::new(HashMap::<String, PendingResult>::new())))
        .manage(Arc::new(Mutex::new(HashMap::<String, String>::new()))) // session pool
        .manage(Arc::new(Mutex::new(HashMap::<String, tokio::sync::oneshot::Sender<()>>::new()))) // active streams abort
        .manage(Arc::new(Mutex::new(Vec::<String>::new())))
        .setup(|_app| {
            // ★ 不再启动 Agent 进程，直连 MiniMax API
            eprintln!("[Omni] Direct MiniMax API mode — no agent processes needed");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            invoke_llm,
            invoke_llm_stream,
            read_shared_file,
            write_shared_file,
            open_shared_workspace,
            reveal_shared_file,
            write_binary_shared_file,
            search_web,
            save_production_chapters,
            load_production_chapters,
            list_agents,
            get_logs,
            frontend_log,
            save_script_factory_state,
            load_script_factory_state,
            save_production_factory_state,
            load_production_factory_state,
            save_refinery_state,
            load_refinery_state,
            orchestrate_production,
            read_production_log,
            get_production_status,
            restart_omni_if_needed,
            load_factory_config_cmd,
            save_factory_config_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
