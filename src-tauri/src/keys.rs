//! API key 加载。从 `api_keys.json` 或环境变量读取，永远不硬编码在源码中。
//!
//! 解析顺序：
//! 1. 环境变量 `OMNI_MINIMAX_KEY` / `OMNI_DEEPSEEK_KEY`（覆盖用，测试/CI 友好）
//! 2. 相对 exe 的 `api_keys.json`
//! 3. 历史遗留 `E:\Omni-Factory-UI\api_keys.json`
//!
//! 一次加载常驻，通过 `keys()` 全局访问。

use std::sync::OnceLock;

pub struct ApiKeys {
    pub minimax_key: String,
    pub deepseek_key: String,
}

static API_KEYS: OnceLock<ApiKeys> = OnceLock::new();

pub fn keys() -> &'static ApiKeys {
    API_KEYS.get_or_init(|| {
        // 1. 环境变量优先
        let env_minimax = std::env::var("OMNI_MINIMAX_KEY").ok();
        let env_deepseek = std::env::var("OMNI_DEEPSEEK_KEY").ok();
        if let (Some(m), Some(d)) = (&env_minimax, &env_deepseek) {
            if !m.is_empty() && !d.is_empty() {
                tracing::info!(target = "omni::keys", source = "env", "Loaded API keys from environment");
                return ApiKeys { minimax_key: m.clone(), deepseek_key: d.clone() };
            }
        }

        // 2/3. 文件候选
        let candidates = [
            std::path::PathBuf::from("api_keys.json"),
            std::path::PathBuf::from("E:\\Omni-Factory-UI\\api_keys.json"),
        ];
        for path in &candidates {
            if let Ok(content) = std::fs::read_to_string(path) {
                if let Ok(obj) = serde_json::from_str::<serde_json::Value>(&content) {
                    let minimax_key = obj["minimax_api_key"].as_str().unwrap_or_default().to_string();
                    let deepseek_key = obj["deepseek_api_key"].as_str().unwrap_or_default().to_string();
                    if !minimax_key.is_empty() && !deepseek_key.is_empty() {
                        tracing::info!(target = "omni::keys", path = %path.display(), "Loaded API keys from file");
                        return ApiKeys { minimax_key, deepseek_key };
                    }
                }
            }
        }
        // 环境变量部分设置的情况下也 fallback 使用它们
        tracing::warn!(target = "omni::keys", "api_keys.json not found and env vars not set — using empty keys");
        ApiKeys {
            minimax_key: env_minimax.unwrap_or_default(),
            deepseek_key: env_deepseek.unwrap_or_default(),
        }
    })
}
