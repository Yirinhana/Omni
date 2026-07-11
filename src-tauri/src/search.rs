//! 联网搜索：DuckDuckGo HTML 版（html.duckduckgo.com/html/，POST），不需要 API key。
//!
//! 走本地 127.0.0.1:3067 代理（用户环境自带）。返回 JSON 字符串给前端。
//!
//! 为什么不用 lite 版 GET：实测 lite.duckduckgo.com 对该代理出口返回 HTTP 202
//! 反爬验证页（anomaly-modal），零结果；旧代码的纯文本降级把验证页碎句包装成
//! "结果1（空URL）"糊弄用户。html 版 POST 实测返回 10 条真实结果。

#[tauri::command]
pub async fn search_web(query: String, max_results: Option<usize>) -> Result<String, String> {
    let max = max_results.unwrap_or(5);

    // 用系统 curl.exe（Win10+ 自带）而不是 reqwest：实测同样的请求 curl 稳定拿到
    // 10 条结果，reqwest 被 DDG 按 TLS/HTTP2 指纹识别为爬虫塞 anomaly 验证页，
    // 补什么请求头都没用。
    let body_arg = format!("q={}", urlencoding::encode(&query));
    let output = tokio::process::Command::new("curl")
        .args([
            "-s", "-m", "15",
            "-x", "http://127.0.0.1:3067",
            "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-d", &body_arg,
            "https://html.duckduckgo.com/html/",
        ])
        .output()
        .await
        .map_err(|e| format!("搜索请求失败（curl 不可用）: {}", e))?;

    if !output.status.success() {
        tracing::warn!(target = "omni::search", code = ?output.status.code(), "search_web curl failed");
        return Err("搜索请求失败（网络或代理不可达），稍后再试".to_string());
    }
    let body = String::from_utf8_lossy(&output.stdout).to_string();

    let results = parse_ddg_html(&body, max);
    if results.is_empty() {
        // 区分"真没结果"和"被风控拦截"，绝不再用降级假结果糊弄
        let note = if body.contains("anomaly") || body.contains("challenge") {
            tracing::warn!(target = "omni::search", body_len = body.len(), "search blocked by anti-bot page");
            "搜索引擎风控拦截了本次请求，等几分钟再试"
        } else {
            "未找到相关结果"
        };
        return Ok(serde_json::json!({"results": [], "note": note}).to_string());
    }
    Ok(serde_json::json!({ "results": results }).to_string())
}

/// 解析 html.duckduckgo.com 结果页：`<a class="result__a" href="URL">标题</a>`
/// + 紧随的 `class="result__snippet"` 摘要。纯函数，可测。
fn parse_ddg_html(html: &str, max: usize) -> Vec<serde_json::Value> {
    let mut results = Vec::new();
    let mut cursor = 0usize;
    while results.len() < max {
        let Some(rel) = html[cursor..].find("class=\"result__a\"") else { break };
        let anchor_at = cursor + rel;
        // href 在 class 属性前后都有可能，取该 <a 标签整段
        let tag_start = html[..anchor_at].rfind("<a ").unwrap_or(anchor_at);
        let Some(tag_end_rel) = html[tag_start..].find("</a>") else { break };
        let tag_full = &html[tag_start..tag_start + tag_end_rel];

        let href = extract_between(tag_full, "href=\"", "\"").unwrap_or_default();
        let title_raw = tag_full.rsplit('>').next().unwrap_or_default();
        let title = decode_entities(title_raw);

        // 摘要：往后找最近的 result__snippet 块
        let after = &html[tag_start + tag_end_rel..];
        let snippet = extract_between(after, "result__snippet\"", "</a>")
            .or_else(|| extract_between(after, "result__snippet", "</a>"))
            .map(|s| decode_entities(&strip_html(s)))
            .unwrap_or_default();

        if !href.is_empty() && !title.trim().is_empty() && href.starts_with("http") {
            results.push(serde_json::json!({
                "title": title.trim(),
                "url": href.trim(),
                "snippet": snippet.trim().chars().take(160).collect::<String>()
            }));
        }
        cursor = tag_start + tag_end_rel + 4;
    }
    results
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

fn decode_entities(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&#x27;", "'")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"
<div><a rel="nofollow" class="result__a" href="https://zhuanlan.zhihu.com/p/123">你知道番茄给量机制吗？ - 知乎</a></div>
<a class="result__snippet" href="https://zhuanlan.zhihu.com/p/123">黄金三章<b>规定</b>解析&quot;干货&quot;</a>
<div><a rel="nofollow" class="result__a" href="https://www.toutiao.com/article/456/">吃透 &quot;黄金三章&quot;</a></div>
"#;

    #[test]
    fn parses_title_url_snippet() {
        let r = parse_ddg_html(SAMPLE, 5);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0]["url"], "https://zhuanlan.zhihu.com/p/123");
        assert_eq!(r[0]["title"], "你知道番茄给量机制吗？ - 知乎");
        let sn = r[0]["snippet"].as_str().unwrap();
        assert!(sn.contains("黄金三章") && sn.contains("\"干货\""), "snippet={sn}");
        assert_eq!(r[1]["title"], "吃透 \"黄金三章\"");
    }

    #[test]
    fn respects_max_and_empty() {
        assert_eq!(parse_ddg_html(SAMPLE, 1).len(), 1);
        assert!(parse_ddg_html("<html>anomaly-modal</html>", 5).is_empty());
    }
}
