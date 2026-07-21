use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use futures_util::future::{AbortHandle, Abortable};
use tauri::{Emitter, Manager, State};

use crate::factory_config::{provider_for_role, DEEPSEEK_BASE_URL};
use crate::keys::keys as load_api_keys;
use crate::state::{atomic_write, state_file};

use super::{log_append, LogBuffer};

pub type PendingMap = Arc<Mutex<HashMap<String, PendingResult>>>;

pub struct ActiveStreamRegistration {
    registration_id: uuid::Uuid,
    abort_handle: AbortHandle,
}

pub type ActiveStreamMap = Arc<Mutex<HashMap<String, ActiveStreamRegistration>>>;

/// 已完成调用的结果缓存。字段目前无处直接读取（前端走事件而非 poll），
/// 但保留完整字段以支持后续可能加的 `query_pending` 命令。
#[allow(dead_code)]
pub struct PendingResult {
    pub success: bool,
    pub content: Option<String>,
    pub error: Option<String>,
    pub done: bool,
}

// Tauri 会把前端传的 camelCase `agentWorkspace` 自动映射到 snake_case 参数，
// 但历史上这两处参数用了 camelCase 命名。Tauri 依然工作（内部按名字反序列化），
// 前端 invoke 契约不能改，加 allow 静音警告即可。
#[allow(non_snake_case)]
#[tauri::command]
pub fn invoke_llm(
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

        let (success, content, err_msg, usage, tool_calls) = match result {
            Ok((c, u, t)) => (true, Some(c), None, u, t),
            Err(e) => {
                log_append(&logs_clone, &format!("[CALL ERROR] {}", e));
                (false, None, Some(e), None, Vec::new())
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
            "toolCalls": tool_calls,
        });

        if let Err(e) = app.emit("llm-result", payload) {
            tracing::error!(target = "omni::llm", error = %e, "Tauri emit failed");
        }
    });

    Ok(task_id)
}

/// 从字节缓冲中取出所有完整 UTF-8 字符，尾部不完整的多字节残片留在缓冲里等下一个 chunk。
/// 治流式乱码根因：TCP 分包把中文（3 字节）切在 chunk 边界，逐 chunk lossy 解码会让
/// 两半各变一个 U+FFFD 永久写进正文。真正的坏字节（非残片）替换后跳过，避免卡死。
fn drain_valid_utf8(buf: &mut Vec<u8>) -> String {
    let mut decoded = String::new();
    loop {
        match std::str::from_utf8(buf) {
            Ok(s) => {
                decoded.push_str(s);
                buf.clear();
                break;
            }
            Err(e) => {
                let valid = e.valid_up_to();
                decoded.push_str(std::str::from_utf8(&buf[..valid]).expect("valid_up_to prefix"));
                match e.error_len() {
                    Some(bad) => {
                        decoded.push('\u{FFFD}');
                        buf.drain(..valid + bad);
                    }
                    None => {
                        buf.drain(..valid);
                        break;
                    }
                }
            }
        }
    }
    decoded
}

/// 聚合完成的一次工具调用（OpenAI 兼容 function calling）。
/// arguments 是聚合后的完整 JSON 字符串（流式分片累加/非流式原样取）。
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct LlmToolCall {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    pub arguments: String,
}

/// 流式 SSE delta 里的 tool_calls 分片聚合器（OpenAI 增量格式：
/// index/id/function.name/function.arguments 分片到达；id/name 取首片，arguments 累加）。
#[derive(Default)]
struct ToolCallAggregator {
    calls: Vec<LlmToolCall>,
}

impl ToolCallAggregator {
    fn feed_delta(&mut self, delta: &serde_json::Value) {
        let Some(arr) = delta.get("tool_calls").and_then(|v| v.as_array()) else { return };
        for tc in arr {
            let idx = tc.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            while self.calls.len() <= idx {
                self.calls.push(LlmToolCall::default());
            }
            let entry = &mut self.calls[idx];
            if entry.id.is_none() {
                if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                    entry.id = Some(id.to_string());
                }
            }
            if let Some(f) = tc.get("function") {
                if entry.name.is_empty() {
                    if let Some(n) = f.get("name").and_then(|v| v.as_str()) {
                        entry.name = n.to_string();
                    }
                }
                if let Some(a) = f.get("arguments").and_then(|v| v.as_str()) {
                    entry.arguments.push_str(a);
                }
            }
        }
    }

    fn into_calls(self) -> Vec<LlmToolCall> {
        self.calls.into_iter().filter(|c| !c.name.is_empty()).collect()
    }

    /// 不消费的快照（llm-done 有多个提前返回的 emit 分支，各自取一份）。
    fn snapshot(&self) -> Vec<LlmToolCall> {
        self.calls.iter().filter(|c| !c.name.is_empty()).cloned().collect()
    }
}

/// 非流式响应：从 choices[0].message.tool_calls 提取完整工具调用。
fn extract_tool_calls_from_message(message: &serde_json::Value) -> Vec<LlmToolCall> {
    message
        .get("tool_calls")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|tc| {
                    let f = tc.get("function")?;
                    let name = f.get("name").and_then(|v| v.as_str())?.to_string();
                    let arguments = f
                        .get("arguments")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    Some(LlmToolCall {
                        id: tc.get("id").and_then(|v| v.as_str()).map(String::from),
                        name,
                        arguments,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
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

#[allow(non_snake_case)]
#[tauri::command]
pub fn invoke_llm_stream(
    app: tauri::AppHandle,
    _agentWorkspace: String,
    request: serde_json::Value,
    _pending: State<'_, PendingMap>,
    active_streams: State<'_, ActiveStreamMap>,
    stream_id: Option<String>,
) -> Result<String, String> {
    let task_id = uuid::Uuid::new_v4().to_string();
    let tid = task_id.clone();
    // stream_id: factory isolation. Frontend passes it to distinguish streams from different factories
    let effective_id = stream_id.unwrap_or_else(|| task_id.clone());

    // ★ 根据 role 选择 provider
    let keys = load_api_keys();
    let (provider_base_url, provider_api_key, provider_model, thinking_enabled) = provider_for_role(&_agentWorkspace, &request, &keys.minimax_key, &keys.deepseek_key);
    // &'static str can be captured by async move
    let provider_name = if provider_base_url == DEEPSEEK_BASE_URL { "DeepSeek" } else { "MiniMax" };
    tracing::info!(target = "omni::stream", task_id = %tid, provider = %provider_name, model = %provider_model, "stream start");

    let stream_key = effective_id.clone();
    let registration_id = uuid::Uuid::new_v4();
    let (abort_handle, abort_registration) = AbortHandle::new_pair();
    active_streams
        .lock()
        .map_err(|_| "active stream registry poisoned".to_string())?
        .insert(stream_key.clone(), ActiveStreamRegistration { registration_id, abort_handle });
    let active_streams = active_streams.inner().clone();

    tauri::async_runtime::spawn(async move {
      let aborted = Abortable::new(async {
        let mut req_json: serde_json::Value = match serde_json::from_str(&serde_json::to_string(&request).unwrap_or_default()) {
            Ok(v) => v,
            Err(e) => {
                let _ = app.emit("llm-error", serde_json::json!({ "taskId": tid, "streamId": effective_id, "error": e.to_string() }));
                return;
            }
        };
        if let Some(obj) = req_json.as_object_mut() {
            obj.insert("stream".to_string(), serde_json::json!(true));
            // ★ 让 OpenAI 兼容流在末包返回 usage（DeepSeek/MiniMax 均支持 stream_options.include_usage）。
            // 没有它 usage 恒为 null，token 统计与分模型定价从未真正工作（2026-07-20 真机排查）。
            obj.insert("stream_options".to_string(), serde_json::json!({"include_usage": true}));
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
      }, abort_registration).await.is_err();

      if aborted {
          let _ = app.emit("llm-error", serde_json::json!({
              "taskId": tid,
              "streamId": stream_key,
              "error": "cancelled by user"
          }));
      }
      if let Ok(mut streams) = active_streams.lock() {
          if streams.get(&stream_key).is_some_and(|entry| entry.registration_id == registration_id) {
              streams.remove(&stream_key);
          }
      }
    });

    Ok(task_id)
}

#[tauri::command]
pub fn cancel_llm_stream(
    stream_id: String,
    active_streams: State<'_, ActiveStreamMap>,
) -> Result<bool, String> {
    let handle = active_streams
        .lock()
        .map_err(|_| "active stream registry poisoned".to_string())?
        .remove(&stream_id)
        .map(|entry| entry.abort_handle);
    if let Some(handle) = handle {
        handle.abort();
        Ok(true)
    } else {
        Ok(false)
    }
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
            tracing::error!(target = "omni::minimax", error = %e, "reqwest client build failed");
            let _ = app.emit(
                "llm-error",
                serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": e.to_string() })
            );
            return;
        }
    };

    let mut req = request.clone();
    req["stream"] = serde_json::Value::Bool(true);
    // 同流式主路径：末包带 usage，供 token 统计与分模型定价
    req["stream_options"] = serde_json::json!({"include_usage": true});

    // ★ cap max_tokens 根据 provider 模型上限
    // MiniMax-M2.7: max 196608, DeepSeek V4 Pro: max 393216
    if let Some(mt) = req.get("max_tokens").and_then(|v| v.as_u64()) {
        let cap: u64 = if base_url.contains("deepseek") { 393216 } else { 163840 };
        if mt > cap {
            req["max_tokens"] = serde_json::json!(cap);
            tracing::debug!(target = "omni::minimax", requested = mt, capped_to = cap, "max_tokens capped to provider limit");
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
            tracing::error!(target = "omni::minimax", error = %e, "serialize request body failed");
            let _ = app.emit(
                "llm-error",
                serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": e.to_string() })
            );
            return;
        }
    };

    let url = format!("{}/chat/completions", base_url);

    fn write_stream_log(msg: &str) {
        tracing::debug!(target = "omni::stream", "{}", msg);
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
            write_stream_log(&format!("[STREAM CONNECT ERROR] {}", e));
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
        write_stream_log(&format!("[STREAM HTTP ERROR] {}: {}", status_code, &body_text[..body_text.len().min(200)]));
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
    let mut full_reasoning = String::new(); // ★ 推理内容累积（思考过程展示用，不进正文）
    let mut stream_aborted = false; // ★ 标记流是否异常中断
    let mut line_buffer = String::new(); // ★ 行缓冲：处理 TCP 分包导致的 SSE 行截断
    // ★ 字节缓冲：TCP 分包会把多字节 UTF-8 字符（中文 3 字节）切在 chunk 边界上，
    // 逐 chunk from_utf8_lossy 会让两半各变一个 U+FFFD 并永久写进正文（实测全库 190+ 处乱码的根因）。
    // 只解码到最后一个完整字符，残尾字节留给下一个 chunk。
    let mut byte_buffer: Vec<u8> = Vec::new();
    let mut usage: Option<serde_json::Value> = None; // ★ 解析流式 usage
    let mut tool_calls = ToolCallAggregator::default(); // ★ 原生 function calling 分片聚合

    // ★ 每个 chunk 的读取超时：600秒无新数据则判定连接断开
    // DeepSeek thinking 可能持续数分钟无 content 输出，但 reasoning chunk 会持续到来
    // 只要 SSE 流有数据（包括 reasoning），这个计时器会被自动重置
    let chunk_timeout = std::time::Duration::from_secs(600);

    loop {
        let chunk_result = tokio::time::timeout(chunk_timeout, stream.next()).await;
        match chunk_result {
            Ok(Some(Ok(chunk_data))) => {
                byte_buffer.extend_from_slice(&chunk_data);
                let text = drain_valid_utf8(&mut byte_buffer);
                write_stream_log(&format!("[STREAM READ] {} bytes, {} lines", chunk_data.len(), text.lines().count()));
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
                            // ★ tool_calls 分片聚合（OpenAI 增量格式，index/id/name/arguments 分片到达）
                            if let Some(d) = json.pointer("/choices/0/delta") {
                                tool_calls.feed_delta(d);
                            }
                            // ★ 调试：记录原始 SSE data 的 choices 结构
                            let has_content = json.pointer("/choices/0/delta/content").is_some();
                            let has_reasoning = json.pointer("/choices/0/delta/reasoning_content").is_some();
                            let delta_content = json.pointer("/choices/0/delta/content")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            write_stream_log(&format!("[SSE DATA] has_content={} has_reasoning={} delta_len={}", has_content, has_reasoning, delta_content.len()));
                            if has_reasoning {
                                // ★ reasoning chunk：推理内容透传给前端（思考过程展示），同时当心跳重置计时器
                                let delta_reasoning = json.pointer("/choices/0/delta/reasoning_content")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("");
                                if !delta_reasoning.is_empty() {
                                    full_reasoning.push_str(delta_reasoning);
                                }
                                let _ = app.emit("llm-reasoning", serde_json::json!({
                                    "taskId": task_id,
                                    "streamId": effective_id,
                                    "content": delta_reasoning,
                                    "fullReasoning": &full_reasoning,
                                }));
                                if delta_content.is_empty() {
                                    // 无正文只有推理时，补一个空 content 的 chunk，确保前端 llm-chunk 监听器也重置
                                    let _ = app.emit("llm-chunk", serde_json::json!({
                                        "taskId": task_id,
                                        "streamId": effective_id,
                                        "content": "",
                                        "fullContent": clean_minimax_content(&full_content),
                                    }));
                                }
                            }
                            if !delta_content.is_empty() {
                                full_content.push_str(delta_content);
                                let cleaned_sofar = clean_minimax_content(&full_content);
                                let chunk_payload = serde_json::json!({
                                    "taskId": task_id, "streamId": effective_id, "content": delta_content,
                                    "fullContent": &cleaned_sofar,
                                });
                                let emit_result = app.emit("llm-chunk", chunk_payload);
                                write_stream_log(&format!("[EMIT CHUNK] full_len={} status={}", full_content.len(), if emit_result.is_ok() { "ok" } else { "err" }));
                                if let Err(e) = emit_result {
                                    write_stream_log(&format!("[STREAM EMIT FAILED] {}", e));
                                }
                            }
                        }
                        Err(e) => {
                            let preview = if data.len() > 80 { &data[..80] } else { data };
                            write_stream_log(&format!("[STREAM JSON ERR] {} data={}", e, preview));
                        }
                    }
                } // end for line
            }
            Ok(Some(Err(e))) => {
                write_stream_log(&format!("[STREAM READ ERROR] {} full_content_len={}", e, full_content.len()));
                stream_aborted = true;
                break;
            }
            Ok(None) => break, // 流正常结束
            Err(_) => {
                write_stream_log(&format!("[STREAM CHUNK TIMEOUT] no data for {:?}, treating as connection lost, full_content_len={}", chunk_timeout, full_content.len()));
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
            write_stream_log(&format!("[STREAM RECONNECT] attempting auto-continue with {} chars of partial content", full_content.len()));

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
            write_stream_log(&format!("[STREAM RECONNECT] new task_id={}", continue_task_id));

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
                    write_stream_log(&format!("[RECONNECT JSON ERROR] {}", e));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect failed: {}", e), "usage": &usage, "toolCalls": tool_calls.snapshot() }));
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
                    write_stream_log(&format!("[RECONNECT HTTP ERROR] {} {}", status, &err_text[..err_text.len().min(200)]));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect HTTP {}", status), "usage": &usage, "toolCalls": tool_calls.snapshot() }));
                    return;
                }
                Err(e) => {
                    write_stream_log(&format!("[RECONNECT CONNECT ERROR] {}", e));
                    // fallback to partial
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &cleaned_partial, "partial": true, "error": format!("reconnect failed: {}", e), "usage": &usage, "toolCalls": tool_calls.snapshot() }));
                    return;
                }
            };

            // 成功建立续写流，读取续写内容并追加到 full_content
            write_stream_log("[RECONNECT STREAM START] reading continuation...");
            let continue_stream = continue_resp.bytes_stream();
            futures_util::pin_mut!(continue_stream);
            let mut continue_content = String::new();
            let mut continue_aborted = false;
            let mut cont_line_buffer = String::new(); // ★ 行缓冲：处理 TCP 分包
            let mut cont_byte_buffer: Vec<u8> = Vec::new(); // ★ 字节缓冲：防 UTF-8 字符被 chunk 边界切碎
            let cont_chunk_timeout = std::time::Duration::from_secs(600);

            loop {
                let chunk_result = tokio::time::timeout(cont_chunk_timeout, continue_stream.next()).await;
                match chunk_result {
                    Ok(Some(Ok(chunk_data))) => {
                        cont_byte_buffer.extend_from_slice(&chunk_data);
                        let text = drain_valid_utf8(&mut cont_byte_buffer);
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
                                    if let Some(d) = json.pointer("/choices/0/delta") {
                                        tool_calls.feed_delta(d);
                                    }
                                    let delta_content = json.pointer("/choices/0/delta/content")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("");
                                    let delta_reasoning = json.pointer("/choices/0/delta/reasoning_content")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("");
                                    if !delta_reasoning.is_empty() {
                                        // 推理内容透传（思考过程展示）+ 心跳
                                        full_reasoning.push_str(delta_reasoning);
                                        let _ = app.emit("llm-reasoning", serde_json::json!({
                                            "taskId": task_id,
                                            "streamId": effective_id,
                                            "content": delta_reasoning,
                                            "fullReasoning": &full_reasoning,
                                        }));
                                    }
                                    if !delta_reasoning.is_empty() && delta_content.is_empty() {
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
                                    write_stream_log(&format!("[RECONNECT JSON ERR] {}", e));
                                }
                            }
                        }
                    }
                    Ok(Some(Err(e))) => {
                        write_stream_log(&format!("[RECONNECT READ ERROR] {} continue_content_len={}", e, continue_content.len()));
                        continue_aborted = true;
                        break;
                    }
                    Ok(None) => break, // 正常结束
                    Err(_) => {
                        write_stream_log(&format!("[RECONNECT CHUNK TIMEOUT] continue_content_len={}", continue_content.len()));
                        continue_aborted = true;
                        break;
                    }
                }
            }

            // 合并原始内容 + 续写内容
            let final_content = format!("{}{}", full_content, continue_content);
            let final_cleaned = clean_minimax_content(&final_content);
            write_stream_log(&format!("[RECONNECT RESULT] original={} continue={} final={} aborted={}",
                full_content.len(), continue_content.len(), final_content.len(), continue_aborted));

            if continue_aborted && continue_content.is_empty() {
                // 续写也失败了且没有新内容，发 partial
                let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "partial": true, "error": format!("stream truncated at {} chars, reconnect also failed", final_content.len()), "usage": &usage, "toolCalls": tool_calls.snapshot() }));
            } else {
                // 续写有内容（无论续写流是否也中断了），发最终结果
                // 如果续写也中断了，标记 partial 让前端知道可能不完整
                if continue_aborted {
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "partial": true, "error": format!("reconnected stream also truncated at {} total chars", final_content.len()), "usage": &usage, "toolCalls": tool_calls.snapshot() }));
                } else {
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &final_cleaned, "usage": &usage, "toolCalls": tool_calls.snapshot() }));
                }
            }
            return;
        } else if full_content.len() > 100 {
            write_stream_log(&format!("[STREAM PARTIAL DONE] using {} chars as partial result", full_content.len()));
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
                "toolCalls": tool_calls.snapshot(),
            }));
            return;
        } else {
            write_stream_log(&format!("[FALLBACK CURL] stream got {} chars, retrying non-streaming", full_content.len()));
            let mut nonstream_req = request.clone();
            nonstream_req["stream"] = serde_json::Value::Bool(false);
            match call_minimax_curl(&nonstream_req, base_url, api_key).await {
                Ok((full, fallback_usage, fallback_tool_calls)) if full.len() > 5 => {
                    write_stream_log(&format!("[FALLBACK OK] len={}", full.len()));
                    let _ = app.emit("llm-chunk", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &full, "fullContent": &full }));
                    let _ = app.emit("llm-done", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &full, "usage": fallback_usage, "toolCalls": fallback_tool_calls }));
                }
                Ok((full, _, _)) => {
                    write_stream_log(&format!("[FALLBACK EMPTY] curl returned {} bytes, treating as error", full.len()));
                    let _ = app.emit("llm-error", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("stream truncated; fallback returned empty content ({} bytes)", full.len()) }));
                }
                Err(e2) => {
                    write_stream_log(&format!("[FALLBACK FAIL] {}", e2));
                    let _ = app.emit("llm-error", serde_json::json!({ "taskId": task_id, "streamId": effective_id, "error": format!("stream truncated; fallback also failed: {}", e2) }));
                }
            }
            return; // fallback 后提前返回
        }
    }

    write_stream_log(&format!("[STREAM DONE] len={} empty={}", full_content.len(), full_content.is_empty()));
    // ★ 安全截取前200字符用于日志（避免按字节截断 UTF-8 导致 panic）
    let raw_preview: String = full_content.chars().take(200).collect();
    write_stream_log(&format!("[RAW PREVIEW] {}...(total {} chars)", raw_preview, full_content.len()));

    let clean_content = clean_minimax_content(&full_content);
    let clean_preview: String = clean_content.chars().take(200).collect();
    write_stream_log(&format!("[CLEAN PREVIEW] {}...(total {} chars)", clean_preview, clean_content.len()));

    let done_result = app.emit(
        "llm-done",
        serde_json::json!({ "taskId": task_id, "streamId": effective_id, "content": &clean_content, "usage": &usage, "toolCalls": tool_calls.into_calls() }),
    );
    write_stream_log(&format!("[EMIT DONE] raw={} clean={} status={}", full_content.len(), clean_content.len(), if done_result.is_ok() { "ok" } else { "err" }));
}

/// ★ 直连 MiniMax API 非流式 curl 调用（fallback 用）
async fn call_minimax_curl(
    request: &serde_json::Value,
    base_url: &str,
    api_key: &str,
) -> Result<(String, Option<serde_json::Value>, Vec<LlmToolCall>), String> {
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
        let tool_calls = json
            .pointer("/choices/0/message")
            .map(extract_tool_calls_from_message)
            .unwrap_or_default();
        let _ = std::fs::remove_file(&req_file);
        return Ok((content, usage, tool_calls));
    }

    let _ = std::fs::remove_file(&req_file);
    Err(last_err)
}

/// ★ 直连 MiniMax API 非流式调用（不再经过 Gateway）
async fn call_minimax_internal(
    request: &serde_json::Value,
    base_url: &str,
    api_key: &str,
) -> Result<(String, Option<serde_json::Value>, Vec<LlmToolCall>), String> {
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
        let tool_calls = json
            .pointer("/choices/0/message")
            .map(extract_tool_calls_from_message)
            .unwrap_or_default();
        return Ok((content, usage, tool_calls));
    }

    Err("max retries exceeded".to_string())
}

// ★ 已删除 check_pending_result — 非流式调用不再使用轮询模式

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
pub struct OrchestrateResult {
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
            Ok((raw, _, _)) => {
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
pub async fn orchestrate_production(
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

#[cfg(test)]
mod tests {
    use super::{drain_valid_utf8, extract_tool_calls_from_message, ToolCallAggregator};

    #[test]
    fn tool_calls_arguments_shards_merge_by_index() {
        // 同一 index 的 arguments 分两片到达：应累加成完整 JSON 字符串，id/name 取首片
        let mut agg = ToolCallAggregator::default();
        agg.feed_delta(&serde_json::json!({
            "tool_calls": [{
                "index": 0,
                "id": "call_abc",
                "function": { "name": "web_search", "arguments": "{\"qu" }
            }]
        }));
        agg.feed_delta(&serde_json::json!({
            "tool_calls": [{
                "index": 0,
                "function": { "arguments": "ery\":\"黄金三章\"}" }
            }]
        }));
        let calls = agg.into_calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].id.as_deref(), Some("call_abc"));
        assert_eq!(calls[0].name, "web_search");
        assert_eq!(calls[0].arguments, "{\"query\":\"黄金三章\"}");
        // 聚合结果是合法 JSON
        let parsed: serde_json::Value = serde_json::from_str(&calls[0].arguments).unwrap();
        assert_eq!(parsed["query"], "黄金三章");
    }

    #[test]
    fn tool_calls_multiple_indexes_aggregate_in_parallel() {
        // 两个 index 交错到达：各自独立聚合，互不串扰
        let mut agg = ToolCallAggregator::default();
        agg.feed_delta(&serde_json::json!({
            "tool_calls": [
                { "index": 0, "id": "c0", "function": { "name": "remember", "arguments": "{\"text\":\"无" } },
                { "index": 1, "id": "c1", "function": { "name": "read_chapter", "arguments": "{\"num" } }
            ]
        }));
        agg.feed_delta(&serde_json::json!({
            "tool_calls": [
                { "index": 1, "function": { "arguments": "ber\":3}" } },
                { "index": 0, "function": { "arguments": "cp\"}" } }
            ]
        }));
        let calls = agg.into_calls();
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[0].name, "remember");
        assert_eq!(calls[0].arguments, "{\"text\":\"无cp\"}");
        assert_eq!(calls[1].name, "read_chapter");
        assert_eq!(calls[1].arguments, "{\"number\":3}");
    }

    #[test]
    fn tool_calls_absent_yields_empty() {
        // 无 tool_calls 的 delta：结果为空
        let mut agg = ToolCallAggregator::default();
        agg.feed_delta(&serde_json::json!({ "content": "你好" }));
        agg.feed_delta(&serde_json::json!({}));
        assert!(agg.into_calls().is_empty());

        // 非流式 message 无 tool_calls：同样为空
        let msg = serde_json::json!({ "role": "assistant", "content": "你好" });
        assert!(extract_tool_calls_from_message(&msg).is_empty());
    }

    #[test]
    fn nonstream_tool_calls_extracted_from_message() {
        let msg = serde_json::json!({
            "role": "assistant",
            "content": null,
            "tool_calls": [{
                "id": "call_x",
                "type": "function",
                "function": { "name": "rewrite_chapter", "arguments": "{\"number\":3,\"instruction\":\"打斗激烈些\"}" }
            }]
        });
        let calls = extract_tool_calls_from_message(&msg);
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].id.as_deref(), Some("call_x"));
        assert_eq!(calls[0].name, "rewrite_chapter");
        let args: serde_json::Value = serde_json::from_str(&calls[0].arguments).unwrap();
        assert_eq!(args["number"], 3);
    }

    #[test]
    fn chinese_char_split_across_chunks_reassembles() {
        // "雪" = E9 9B AA，切成两半模拟 TCP 分包
        let bytes = "落雪无声".as_bytes();
        let (a, b) = bytes.split_at(4); // 切在"雪"的字节中间
        let mut buf: Vec<u8> = Vec::new();
        buf.extend_from_slice(a);
        let first = drain_valid_utf8(&mut buf);
        assert_eq!(first, "落");
        assert!(!buf.is_empty(), "残尾字节应留在缓冲");
        buf.extend_from_slice(b);
        let second = drain_valid_utf8(&mut buf);
        assert_eq!(second, "雪无声");
        assert!(buf.is_empty());
        assert!(!format!("{first}{second}").contains('\u{FFFD}'));
    }

    #[test]
    fn pure_ascii_passes_through() {
        let mut buf = b"data: hello\n".to_vec();
        assert_eq!(drain_valid_utf8(&mut buf), "data: hello\n");
        assert!(buf.is_empty());
    }

    #[test]
    fn genuinely_bad_byte_replaced_not_stuck() {
        let mut buf = vec![0xE9, 0x9B, 0xAA, 0xFF, 0xE5, 0xA5, 0xBD]; // 雪 + 坏字节 + 好
        let out = drain_valid_utf8(&mut buf);
        assert_eq!(out, "雪\u{FFFD}好");
        assert!(buf.is_empty());
    }

    #[test]
    fn empty_and_incomplete_only() {
        let mut buf: Vec<u8> = vec![0xE9]; // 只有半个字
        assert_eq!(drain_valid_utf8(&mut buf), "");
        assert_eq!(buf, vec![0xE9]);
    }
}
