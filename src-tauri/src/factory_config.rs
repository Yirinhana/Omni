// factory_config.rs — 工厂配置模块
// 从 lib.rs 中拆分出来的配置管理逻辑

use std::sync::{Mutex, OnceLock};
use serde::{Deserialize, Serialize};

// MiniMax International (Token Plan) endpoint. The domestic minimax.chat
// endpoint uses a different account/key namespace — pick one at build time.
pub const MINIMAX_BASE_URL: &str = "https://api.minimaxi.com/v1";
pub const MINIMAX_MODEL: &str = "MiniMax-M2.7";
pub const DEEPSEEK_BASE_URL: &str = "https://api.deepseek.com/v1";
pub const DEEPSEEK_FLASH_MODEL: &str = "deepseek-v4-flash";
pub const SILICONFLOW_BASE_URL: &str = "https://api.siliconflow.cn/v1";
pub const OPENAI_BASE_URL: &str = "https://api.openai.com/v1";
pub const QWEN_BASE_URL: &str = "https://dashscope.aliyuncs.com/compatible-mode/v1";
pub const GLM_BASE_URL: &str = "https://open.bigmodel.cn/api/paas/v4";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RoleConfig {
    pub provider: String,
    pub model: String,
    pub temperature: f64,
    pub max_tokens: u32,
    pub thinking: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub api_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryConfig {
    pub roles: std::collections::HashMap<String, RoleConfig>,
    pub approval_threshold: f64,
    pub style_template: String,
    pub style_enabled: bool,
    /// Tavily 搜索 API key（可选）：有则 web_search 走 Tavily，无则降级 DDG 抓取
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tavily_api_key: Option<String>,
    /// GitHub 私有仓库名（可选）：砚秋 kb_push/kb_pull 同步目标，默认 "novgen-novels"
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub github_repo: Option<String>,
    /// 规则级权限表（后写优先，'*' 通配）。
    ///
    /// 审计 P2：这个字段前端一直有、后端没有，于是每次保存都被 serde 静默丢弃——
    /// 用户设的权限规则存不住。**新增字段两边必须同时加**，否则就是这种无声的数据丢失。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permission_rules: Option<Vec<PermissionRule>>,
}

/// 单条权限规则。与前端 `src/utils/permissionRules.ts` 的形状一一对应。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PermissionRule {
    pub tool: String,
    /// allow | ask | deny
    pub decision: String,
}

pub fn default_factory_config() -> FactoryConfig {
    let mut roles = std::collections::HashMap::new();
    roles.insert("analyst".to_string(), RoleConfig {
        provider: "minimax".to_string(),
        model: MINIMAX_MODEL.to_string(),
        temperature: 0.3,
        max_tokens: 16384,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("worldbuilder".to_string(), RoleConfig {
        provider: "minimax".to_string(),
        model: MINIMAX_MODEL.to_string(),
        temperature: 0.55,
        max_tokens: 32768,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("planner".to_string(), RoleConfig {
        provider: "deepseek".to_string(),
        model: DEEPSEEK_FLASH_MODEL.to_string(),
        temperature: 0.6,
        max_tokens: 65536,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("continuity".to_string(), RoleConfig {
        provider: "deepseek".to_string(),
        model: DEEPSEEK_FLASH_MODEL.to_string(),
        temperature: 0.25,
        max_tokens: 32768,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("chronicler".to_string(), RoleConfig {
        provider: "deepseek".to_string(),
        model: DEEPSEEK_FLASH_MODEL.to_string(),
        temperature: 0.7,
        max_tokens: 393216,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("editor".to_string(), RoleConfig {
        provider: "minimax".to_string(),
        model: MINIMAX_MODEL.to_string(),
        temperature: 0.5,
        max_tokens: 16384,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("auditor".to_string(), RoleConfig {
        provider: "deepseek".to_string(),
        model: DEEPSEEK_FLASH_MODEL.to_string(),
        temperature: 0.5,
        max_tokens: 16384,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("comicAdapter".to_string(), RoleConfig {
        provider: "minimax".to_string(),
        model: MINIMAX_MODEL.to_string(),
        temperature: 0.65,
        max_tokens: 32768,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("storyboarder".to_string(), RoleConfig {
        provider: "deepseek".to_string(),
        model: DEEPSEEK_FLASH_MODEL.to_string(),
        temperature: 0.55,
        max_tokens: 32768,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("visualPromptDesigner".to_string(), RoleConfig {
        provider: "siliconflow".to_string(),
        model: "Qwen/Qwen2.5-VL-72B-Instruct".to_string(),
        temperature: 0.5,
        max_tokens: 32768,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    roles.insert("concierge".to_string(), RoleConfig {
        provider: "minimax".to_string(),
        model: "MiniMax-M3".to_string(),
        temperature: 0.4,
        max_tokens: 65536,
        thinking: false,
        api_key: None,
        base_url: None,
    });
    FactoryConfig {
        roles,
        approval_threshold: 90.0,
        style_template: String::new(),
        style_enabled: true,
        tavily_api_key: None,
        github_repo: None,
        permission_rules: None,
    }
}

fn load_factory_config_impl() -> FactoryConfig {
    let canonical = crate::state::shared_workspace_path(Some("factory_config.json")).ok();
    let mut candidates = canonical.iter().cloned().collect::<Vec<_>>();
    candidates.extend(crate::state::legacy_project_file_candidates("factory_config.json"));
    for path in &candidates {
        if let Ok(content) = std::fs::read_to_string(path) {
            if let Ok(mut cfg) = serde_json::from_str::<FactoryConfig>(&content) {
                normalize_deepseek_roles(&mut cfg);
                tracing::info!(target = "omni::config", path = %path.display(), "Loaded factory config");
                if canonical.as_ref().is_some_and(|target| target != path && !target.exists()) {
                    if let (Some(target), Ok(json)) = (&canonical, serde_json::to_string_pretty(&cfg)) {
                        if let Err(error) = std::fs::write(target, json) {
                            tracing::warn!(target = "omni::config", path = %target.display(), error = %error, "Legacy config migration failed");
                        } else {
                            tracing::info!(target = "omni::config", path = %target.display(), "Migrated legacy factory config");
                        }
                    }
                }
                return cfg;
            }
        }
    }
    tracing::info!(target = "omni::config", "factory_config.json not found, using defaults");
    default_factory_config()
}

static FACTORY_CONFIG: OnceLock<Mutex<FactoryConfig>> = OnceLock::new();

pub fn get_factory_config() -> &'static Mutex<FactoryConfig> {
    FACTORY_CONFIG.get_or_init(|| Mutex::new(load_factory_config_impl()))
}

/// 根据角色名查找配置 key
pub fn resolve_role_key(role: &str) -> &str {
    let role_lower = role.to_lowercase();
    if role_lower.contains("visualprompt") || role_lower.contains("视觉提示词") || role_lower.contains("ai漫剧提示词") {
        "visualPromptDesigner"
    } else if role_lower.contains("concierge") || role_lower.contains("主理人") {
        "concierge"
    } else if role_lower.contains("storyboard") || role_lower.contains("分镜") {
        "storyboarder"
    } else if role_lower.contains("comic") || role_lower.contains("漫剧") || role_lower.contains("改编") {
        "comicAdapter"
    } else if role_lower.contains("continuity") || role_lower.contains("连续性") || role_lower.contains("序监") {
        "continuity"
    } else if role_lower.contains("worldbuilder") || role_lower.contains("设定师") || role_lower.contains("世界观") {
        "worldbuilder"
    } else if role_lower.contains("chronicler") || role_lower.contains("史官") || role_lower.contains("writer") {
        "chronicler"
    } else if role_lower.contains("planner") || role_lower.contains("细纲师") {
        "planner"
    } else if role_lower.contains("auditor") {
        "auditor"
    } else if role_lower.contains("architect") || role_lower.contains("分析师") {
        "analyst"
    } else if role_lower.contains("editor") || role_lower.contains("编辑") {
        "editor"
    } else {
        "editor"
    }
}

/// Provider 配置：(base_url, api_key, model, thinking_enabled)
/// 优先从 factory_config.json 读取，回退到硬编码默认值
pub fn provider_for_role(
    role: &str,
    request: &serde_json::Value,
    minimax_key: &str,
    deepseek_key: &str,
) -> (String, String, String, bool) {
    // ★ 尝试从配置文件读取
    let role_key = resolve_role_key(role);
    let cfg = get_factory_config();
    if let Ok(cfg_guard) = cfg.lock() {
        if let Some(role_cfg) = cfg_guard.roles.get(role_key) {
            tracing::info!(target = "omni::config", role = role, provider = %role_cfg.provider, model = %role_cfg.model, "provider_for_role: using config");
            // ★ 优先使用角色配置中的自定义 api_key 和 base_url
            let (base_url, api_key) = match role_cfg.provider.as_str() {
                "deepseek" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| DEEPSEEK_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_else(|| deepseek_key.to_string()),
                ),
                "minimax" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| MINIMAX_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_else(|| minimax_key.to_string()),
                ),
                "siliconflow" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| SILICONFLOW_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_default(),
                ),
                "openai" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| OPENAI_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_default(),
                ),
                "qwen" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| QWEN_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_default(),
                ),
                "glm" => (
                    role_cfg.base_url.clone().unwrap_or_else(|| GLM_BASE_URL.to_string()),
                    role_cfg.api_key.clone().unwrap_or_default(),
                ),
                _ => {
                    // 自定义厂商：必须提供 base_url 和 api_key
                    let url = role_cfg.base_url.clone().unwrap_or_else(|| MINIMAX_BASE_URL.to_string());
                    let key = role_cfg.api_key.clone().unwrap_or_else(|| minimax_key.to_string());
                    (url, key)
                }
            };
            // NovGen 的 DeepSeek 岗位统一锁定 V4 Flash；MiniMax/其它厂商保留角色配置。
            let model = if role_cfg.provider == "deepseek" {
                DEEPSEEK_FLASH_MODEL.to_string()
            } else {
                role_cfg.model.clone()
            };
            let thinking_enabled = if role_cfg.provider == "deepseek" {
                false
            } else if request.get("thinking")
                .and_then(|v| v.as_object())
                .and_then(|o| o.get("type"))
                .and_then(|v| v.as_str())
                .map(|s| s == "disabled")
                .unwrap_or(false) {
                false
            } else {
                role_cfg.thinking
            };
            return (base_url, api_key, model, thinking_enabled);
        }
    }

    // ★ 回退：硬编码默认路由
    let role_lower = role.to_lowercase();
    let thinking_disabled = request.get("thinking")
        .and_then(|v| v.as_object())
        .and_then(|o| o.get("type"))
        .and_then(|v| v.as_str())
        .map(|s| s == "disabled")
        .unwrap_or(false);

    if role_lower.contains("visualprompt") || role_lower.contains("视觉提示词") || role_lower.contains("ai漫剧提示词") {
        return (SILICONFLOW_BASE_URL.to_string(), String::new(), "Qwen/Qwen2.5-VL-72B-Instruct".to_string(), false);
    }
    if role_lower.contains("storyboard") || role_lower.contains("分镜") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("comic") || role_lower.contains("漫剧") || role_lower.contains("改编") {
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false);
    }
    if role_lower.contains("continuity") || role_lower.contains("连续性") || role_lower.contains("序监") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("worldbuilder") || role_lower.contains("设定师") || role_lower.contains("世界观") {
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false);
    }
    if role_lower.contains("planner") || role_lower.contains("细纲师") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("concierge") || role_lower.contains("主理人") {
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), "MiniMax-M3".to_string(), false);
    }
    if role_lower.contains("chronicler") || role_lower.contains("史官") || role_lower.contains("writer") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("architect") || role_lower.contains("分析师") {
        if thinking_disabled {
            return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
        }
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false);
    }
    if role_lower.contains("refiner") || role_lower.contains("精修") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("auditor") && (role_lower.contains("质检") || role_lower.contains("quality")) {
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false);
    }
    if role_lower.contains("auditor") || role_lower.contains("监制") {
        return (DEEPSEEK_BASE_URL.to_string(), deepseek_key.to_string(), DEEPSEEK_FLASH_MODEL.to_string(), false);
    }
    if role_lower.contains("editor") || role_lower.contains("编辑") {
        return (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false);
    }
    (MINIMAX_BASE_URL.to_string(), minimax_key.to_string(), MINIMAX_MODEL.to_string(), false)
}

/// Tauri 命令：加载工厂配置
#[tauri::command]
pub fn load_factory_config_cmd() -> Result<String, String> {
    let cfg = get_factory_config();
    let cfg = cfg.lock().map_err(|e| e.to_string())?;
    serde_json::to_string(&*cfg).map_err(|e| e.to_string())
}

/// Tauri 命令：保存工厂配置
#[tauri::command]
pub async fn save_factory_config_cmd(state: String) -> Result<(), String> {
    let mut cfg: FactoryConfig = serde_json::from_str(&state).map_err(|e| format!("Parse error: {}", e))?;
    normalize_deepseek_roles(&mut cfg);
    let path = crate::state::shared_workspace_path(Some("factory_config.json"))?;
    let json = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    crate::state::atomic_write(&path, &json).await?;
    let stored = get_factory_config();
    let mut guard = stored.lock().map_err(|e| e.to_string())?;
    *guard = cfg;
    tracing::info!(target = "omni::config", "factory config saved");
    Ok(())
}

fn normalize_deepseek_roles(config: &mut FactoryConfig) {
    for role in config.roles.values_mut() {
        if role.provider == "deepseek" {
            role.model = DEEPSEEK_FLASH_MODEL.to_string();
            role.thinking = false;
        }
    }
}

#[cfg(test)]
mod schema_tests {
    use super::*;

    /// 审计 P2：前端有、后端没有的字段会被 serde 静默丢弃。
    /// 这条往返测试就是钉子：谁再加单边字段，这里立刻红。
    #[test]
    fn permission_rules_survive_round_trip() {
        let mut config = default_factory_config();
        config.permission_rules = Some(vec![
            PermissionRule { tool: "*".into(), decision: "allow".into() },
            PermissionRule { tool: "update_canon".into(), decision: "ask".into() },
        ]);
        let json = serde_json::to_string(&config).expect("serialize");
        let back: FactoryConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back.permission_rules, config.permission_rules, "权限规则不得在往返中丢失");
    }

    #[test]
    fn github_repo_survives_round_trip() {
        let mut config = default_factory_config();
        config.github_repo = Some("novgen-novels".into());
        let json = serde_json::to_string(&config).expect("serialize");
        let back: FactoryConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back.github_repo.as_deref(), Some("novgen-novels"));
    }

    /// 前端保存的 camelCase 负载要能被后端原样吃下（两边同一契约）
    #[test]
    fn accepts_frontend_camel_case_payload() {
        let payload = r#"{
            "roles": {},
            "approvalThreshold": 90.0,
            "styleTemplate": "",
            "styleEnabled": true,
            "permissionRules": [{"tool":"kb_push","decision":"deny"}]
        }"#;
        let parsed: FactoryConfig = serde_json::from_str(payload).expect("前端负载应当能解析");
        assert_eq!(parsed.permission_rules.unwrap()[0].decision, "deny");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_every_deepseek_role_to_flash_without_touching_minimax() {
        let mut config = default_factory_config();
        let chronicler = config.roles.get_mut("chronicler").unwrap();
        chronicler.model = "deepseek-v4-pro".to_string();
        chronicler.thinking = true;
        let editor_before = config.roles.get("editor").unwrap().model.clone();

        normalize_deepseek_roles(&mut config);

        for role in config.roles.values().filter(|role| role.provider == "deepseek") {
            assert_eq!(role.model, DEEPSEEK_FLASH_MODEL);
            assert!(!role.thinking);
        }
        assert_eq!(config.roles.get("editor").unwrap().model, editor_before);
    }
}
