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

    // 主引擎：Tavily 搜索 API（配置了 key 才走）——结构化返回、不吃反爬。
    // 失败或未配置时降级 DDG 抓取。与 web_fetch（curl 直取网页）完全隔离，互不依赖。
    let tavily_key = crate::factory_config::get_factory_config()
        .lock()
        .ok()
        .and_then(|c| c.tavily_api_key.clone())
        .filter(|k| !k.trim().is_empty());
    let mut tavily_err: Option<String> = None;
    if let Some(key) = tavily_key {
        match tavily_search(&key, &query, max).await {
            Ok(json) => return Ok(json),
            Err(e) => {
                tracing::warn!(target = "omni::search", error = %e, "tavily failed, fallback to ddg");
                tavily_err = Some(e);
            }
        }
    }

    // 备胎也挂时把两边的真实原因都端出来，不许静默吞（排障靠它）
    ddg_search(&query, max).await.map_err(|ddg_e| match tavily_err {
        Some(t) => format!("Tavily 失败（{}）；备胎 DDG 也失败（{}）", t, ddg_e),
        None => ddg_e,
    })
}

/// Tavily API：POST api.tavily.com/search，返回统一的 {results:[{title,url,snippet}]} JSON。
async fn tavily_search(key: &str, query: &str, max: usize) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post("https://api.tavily.com/search")
        .json(&serde_json::json!({
            "api_key": key,
            "query": query,
            "max_results": max,
            "search_depth": "basic"
        }))
        .send()
        .await
        .map_err(|e| format!("tavily 请求失败: {}", e))?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.map_err(|e| format!("tavily 响应解析失败: {}", e))?;
    if !status.is_success() {
        return Err(format!("tavily HTTP {}: {}", status.as_u16(), body));
    }
    let results = normalize_tavily_results(&body, max);
    if results.is_empty() {
        return Ok(serde_json::json!({"results": [], "note": "未找到相关结果"}).to_string());
    }
    Ok(serde_json::json!({ "results": results }).to_string())
}

/// Tavily 响应 → 统一结果结构。纯函数，可测。
fn normalize_tavily_results(body: &serde_json::Value, max: usize) -> Vec<serde_json::Value> {
    body.get("results")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .take(max)
                .filter_map(|item| {
                    let url = item.get("url")?.as_str()?;
                    let title = item.get("title")?.as_str()?;
                    let snippet = item.get("content").and_then(|c| c.as_str()).unwrap_or_default();
                    Some(serde_json::json!({
                        "title": title,
                        "url": url,
                        "snippet": snippet.chars().take(160).collect::<String>()
                    }))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// 备胎：DDG HTML 抓取（无 key 时用）。
async fn ddg_search(query: &str, max: usize) -> Result<String, String> {
    // 用系统 curl.exe（Win10+ 自带）而不是 reqwest：实测同样的请求 curl 稳定拿到
    // 10 条结果，reqwest 被 DDG 按 TLS/HTTP2 指纹识别为爬虫塞 anomaly 验证页，
    // 补什么请求头都没用。
    let body_arg = format!("q={}", urlencoding::encode(query));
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

/// 读取网页正文：搜索只给标题摘要，这个命令让砚秋能点进链接读全文再综合作答。
/// 同 search_web 的理由用系统 curl（-L 跟随重定向）；HTML 剥标签 + 空白折叠，
/// 上限 12000 字符（超出截断并标注）。
#[tauri::command]
pub async fn fetch_web_page(url: String) -> Result<String, String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("只支持 http/https 链接".to_string());
    }
    let output = tokio::process::Command::new("curl")
        .args([
            "-s", "-m", "20", "-L", "--max-redirs", "5",
            "-x", "http://127.0.0.1:3067",
            "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-H", "Accept-Language: zh-CN,zh;q=0.9",
            &url,
        ])
        .output()
        .await
        .map_err(|e| format!("网页请求失败（curl 不可用）: {}", e))?;
    if !output.status.success() {
        tracing::warn!(target = "omni::search", code = ?output.status.code(), %url, "fetch_web_page curl failed");
        return Err("网页请求失败（网络或代理不可达）".to_string());
    }
    let html = String::from_utf8_lossy(&output.stdout).to_string();
    let text = extract_page_text(&html);
    if text.trim().is_empty() {
        return Err("该页面没有可读正文（可能需要登录或是纯脚本页面）".to_string());
    }
    const CAP: usize = 12000;
    let clipped: String = text.chars().take(CAP).collect();
    let suffix = if text.chars().count() > CAP { "\n…（后文已截断）" } else { "" };
    Ok(format!("{}{}", clipped, suffix))
}

/// HTML → 可读文本：剥 script/style 块、剥标签、折叠空白。纯函数，可测。
fn extract_page_text(html: &str) -> String {
    let re_script = regex::Regex::new(r"(?is)<script[\s\S]*?</script\s*>").unwrap();
    let re_style = regex::Regex::new(r"(?is)<style[\s\S]*?</style\s*>").unwrap();
    let no_script = re_script.replace_all(html, " ").into_owned();
    let cleaned = re_style.replace_all(&no_script, " ").into_owned();
    let stripped = strip_html(&cleaned);
    let decoded = decode_entities(&stripped);
    // 折叠空白：连续空格/换行压成单个，保留段落感（两个以上换行留一个空行）
    let mut out = String::with_capacity(decoded.len());
    let mut blank_run = 0usize;
    for line in decoded.lines() {
        let t = line.trim();
        if t.is_empty() {
            blank_run += 1;
            if blank_run == 1 { out.push('\n') }
        } else {
            blank_run = 0;
            let collapsed = t.split_whitespace().collect::<Vec<_>>().join(" ");
            out.push_str(&collapsed);
            out.push('\n');
        }
    }
    out.trim().to_string()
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

#[cfg(test)]
mod fetch_tests {
    use super::extract_page_text;

    #[test]
    fn strips_scripts_and_collapses() {
        let html = "<html><head><style>.a{color:red}</style><script>var x=1;</script></head><body><h1>黄金三章</h1>\n\n\n<p>第一章  要有  钩子</p></body></html>";
        let t = extract_page_text(html);
        assert!(t.contains("黄金三章"));
        assert!(t.contains("第一章 要有 钩子"));
        assert!(!t.contains("color:red") && !t.contains("var x"));
    }

    #[test]
    fn empty_for_script_only_page() {
        assert!(extract_page_text("<script>app()</script>").is_empty());
    }
}

#[cfg(test)]
mod tavily_tests {
    use super::normalize_tavily_results;

    #[test]
    fn normalizes_and_caps() {
        let body = serde_json::json!({
            "results": [
                {"title": "黄金三章", "url": "https://a.com/1", "content": "开篇要有钩子……"},
                {"title": "b", "url": "https://b.com/2", "content": "x"},
                {"title": "c", "url": "https://c.com/3"}
            ]
        });
        let r = normalize_tavily_results(&body, 2);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0]["url"], "https://a.com/1");
        assert_eq!(r[0]["snippet"], "开篇要有钩子……");
    }

    #[test]
    fn empty_on_missing_results() {
        assert!(normalize_tavily_results(&serde_json::json!({}), 5).is_empty());
    }
}
