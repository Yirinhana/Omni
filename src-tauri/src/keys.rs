//! API key 加载。永远不硬编码在源码中。
//!
//! 解析顺序（优先级从高到低）：
//! 1. 环境变量 `OMNI_MINIMAX_KEY` / `OMNI_DEEPSEEK_KEY`（覆盖用，测试/CI 友好）
//! 2. OS 凭据管理器（Windows Credential Manager / macOS Keychain / Linux Secret Service）
//! 3. `api_keys.json` 文件（老用户遗留路径，兼容不打断）
//!
//! 一次加载常驻，通过 `keys()` 全局访问。前端可通过 `store_api_key` /
//! `has_stored_api_key` 命令把 key 写入凭据管理器，避免 api_keys.json 明文落盘。

use std::sync::OnceLock;

pub struct ApiKeys {
    pub minimax_key: String,
    pub deepseek_key: String,
}

static API_KEYS: OnceLock<ApiKeys> = OnceLock::new();

// Keyring 服务名。同一个用户下 minimax / deepseek 分开两条记录，方便单独轮换。
const KEYRING_SERVICE: &str = "omni-factory";
const KEYRING_USER_MINIMAX: &str = "minimax_api_key";
const KEYRING_USER_DEEPSEEK: &str = "deepseek_api_key";

fn read_keychain(user: &str) -> Option<String> {
    match keyring::Entry::new(KEYRING_SERVICE, user) {
        Ok(entry) => match entry.get_password() {
            Ok(v) if !v.is_empty() => Some(v),
            Ok(_) => None,
            Err(keyring::Error::NoEntry) => None,
            Err(e) => {
                tracing::warn!(target = "omni::keys", user = user, error = %e, "keychain read failed");
                None
            }
        },
        Err(e) => {
            tracing::warn!(target = "omni::keys", user = user, error = %e, "keychain entry creation failed");
            None
        }
    }
}

fn write_keychain(user: &str, value: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, user)
        .map_err(|e| format!("keychain entry error: {}", e))?;
    if value.is_empty() {
        entry.delete_credential().or_else(|e| match e {
            keyring::Error::NoEntry => Ok(()),
            other => Err(format!("keychain delete error: {}", other)),
        })
    } else {
        entry.set_password(value)
            .map_err(|e| format!("keychain write error: {}", e))
    }
}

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

        // 2. OS 凭据管理器
        let kc_minimax = read_keychain(KEYRING_USER_MINIMAX);
        let kc_deepseek = read_keychain(KEYRING_USER_DEEPSEEK);
        if let (Some(m), Some(d)) = (&kc_minimax, &kc_deepseek) {
            tracing::info!(target = "omni::keys", source = "keychain", "Loaded API keys from OS credential store");
            return ApiKeys { minimax_key: m.clone(), deepseek_key: d.clone() };
        }

        // 3. 兼容遗留 api_keys.json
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
                        tracing::info!(
                            target = "omni::keys",
                            path = %path.display(),
                            "Loaded API keys from file (legacy — consider migrating to Credential Manager via Settings)"
                        );
                        return ApiKeys { minimax_key, deepseek_key };
                    }
                }
            }
        }

        // 部分设置也降级使用（env → keychain → 空）
        tracing::warn!(
            target = "omni::keys",
            "No complete API key set found (env / keychain / file). Using best-effort partial keys — network calls will fail if empty."
        );
        ApiKeys {
            minimax_key: env_minimax.or(kc_minimax).unwrap_or_default(),
            deepseek_key: env_deepseek.or(kc_deepseek).unwrap_or_default(),
        }
    })
}

// ===== Tauri commands: 让前端 Settings 页面读写凭据管理器 =====

fn user_for_provider(provider: &str) -> Option<&'static str> {
    match provider.to_ascii_lowercase().as_str() {
        "minimax" => Some(KEYRING_USER_MINIMAX),
        "deepseek" => Some(KEYRING_USER_DEEPSEEK),
        _ => None,
    }
}

/// 存/清 一个 provider 的 API key。空字符串等于删除。
/// 存完后需要重启应用才会被下一次 `keys()` 读取（`OnceLock` 只读一次）。
#[tauri::command]
pub fn store_api_key(provider: String, value: String) -> Result<(), String> {
    let user = user_for_provider(&provider)
        .ok_or_else(|| format!("unknown provider: {}", provider))?;
    write_keychain(user, &value)
}

/// 查询是否已在凭据管理器里存过。返回 bool（不返回明文，避免 Tauri IPC 意外把密钥回传前端）。
#[tauri::command]
pub fn has_stored_api_key(provider: String) -> Result<bool, String> {
    let user = user_for_provider(&provider)
        .ok_or_else(|| format!("unknown provider: {}", provider))?;
    Ok(read_keychain(user).is_some())
}
