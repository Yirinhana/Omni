//! 联网搜索：DuckDuckGo Lite HTML 抓取，不需要 API key。
//!
//! 走本地 127.0.0.1:3067 代理（用户环境自带）。返回 JSON 字符串给前端。

#[tauri::command]
pub async fn search_web(query: String, max_results: Option<usize>) -> Result<String, String> {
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
        if line.contains("result-link") || line.contains("result__a") {
            let title = extract_between(line, ">", "</a").unwrap_or_default();
            let href = extract_between(line, "href=\"", "\"").unwrap_or_default();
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

    // 如果HTML解析失败，降级为纯文本提取
    if results.is_empty() {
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
