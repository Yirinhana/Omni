//! 联网搜索：DuckDuckGo HTML 版（html.duckduckgo.com/html/，POST），不需要 API key。
//!
//! 默认使用系统网络；直连失败时兼容 `OMNI_HTTP_PROXY` 或已运行的本地 3067 代理。
//!
//! 为什么不用 lite 版 GET：实测 lite.duckduckgo.com 对该代理出口返回 HTTP 202
//! 反爬验证页（anomaly-modal），零结果；旧代码的纯文本降级把验证页碎句包装成
//! "结果1（空URL）"糊弄用户。html 版 POST 实测返回 10 条真实结果。

async fn fallback_proxy_url() -> Option<String> {
    if let Ok(proxy) = std::env::var("OMNI_HTTP_PROXY") {
        if !proxy.trim().is_empty() {
            return Some(proxy);
        }
    }
    let reachable = tokio::time::timeout(
        std::time::Duration::from_millis(250),
        tokio::net::TcpStream::connect("127.0.0.1:3067"),
    )
    .await
    .ok()
    .and_then(Result::ok)
    .is_some();
    reachable.then(|| "http://127.0.0.1:3067".to_string())
}

async fn run_curl(args: &[&str]) -> std::io::Result<std::process::Output> {
    let direct = curl_command(args).output().await?;
    if direct.status.success() {
        return Ok(direct);
    }
    let Some(proxy) = fallback_proxy_url().await else {
        return Ok(direct);
    };
    tracing::debug!(target = "omni::search", %proxy, "direct curl failed; retrying through configured compatibility proxy");
    curl_command(&[&["-x", proxy.as_str()], args].concat()).output().await
}

/// 构造 curl Command：Windows 下隐藏弹出的控制台窗口。
fn curl_command(args: &[&str]) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new("curl");
    cmd.args(args);
    // Windows: 防止 curl.exe 弹出黑色控制台窗口（tokio::process::Command 自带 creation_flags）
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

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
    let output = run_curl(&[
            "-sS", "--fail", "-m", "15",
            "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-d", &body_arg,
            "https://html.duckduckgo.com/html/",
        ])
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

fn is_private_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(ip) => {
            let octets = ip.octets();
            ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_unspecified()
                || ip.is_multicast()
                || ip.is_broadcast()
                || octets[0] == 0
                || (octets[0] == 100 && (64..=127).contains(&octets[1]))
                || (octets[0] == 198 && (octets[1] == 18 || octets[1] == 19))
        }
        std::net::IpAddr::V6(ip) => {
            let first = ip.segments()[0];
            ip.is_loopback()
                || ip.is_unspecified()
                || ip.is_multicast()
                || first & 0xfe00 == 0xfc00
                || first & 0xffc0 == 0xfe80
                || ip.to_ipv4().is_some_and(|v4| is_private_ip(v4.into()))
        }
    }
}

fn validate_public_web_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw).map_err(|_| "网页链接格式无效".to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("只支持 http/https 链接".to_string());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("网页链接不能包含账号凭据".to_string());
    }
    let host = url.host_str().ok_or_else(|| "网页链接缺少主机名".to_string())?;
    let lower = host
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if lower == "localhost" || lower.ends_with(".localhost") || lower.ends_with(".local") {
        return Err("禁止访问本机或局域网地址".to_string());
    }
    if let Ok(ip) = lower.parse::<std::net::IpAddr>() {
        if is_private_ip(ip) {
            return Err("禁止访问本机或局域网地址".to_string());
        }
    }
    Ok(url)
}

/// 把已校验的公网地址钉进 curl 的 --resolve，防 DNS rebinding。
/// 形如 `example.com:443:93.184.216.34`——Host 与 SNI 仍走原域名，只是不再二次解析。
fn resolve_pin_arg(host: &str, port: u16, ips: &[std::net::IpAddr]) -> String {
    let list = ips.iter().map(|ip| ip.to_string()).collect::<Vec<_>>().join(",");
    format!("{}:{}:{}", host, port, list)
}

/// 解析并校验目标地址，返回**已校验的公网 IP**。
///
/// 审计 P2：原实现两个洞。① `if let Ok(addresses)` 在 DNS 查询失败时直接落到
/// `Ok(())`——**失败开放**，解析不了反而放行。② 校验完 curl 又自己重新解析一次，
/// 中间那段是 DNS rebinding / TOCTOU 窗口。
/// 现在：解析失败即拒、解析为空即拒、**任一**地址落在私网即拒，
/// 并把校验过的 IP 交给调用方钉进 curl。
async fn resolve_validated_ips(url: &reqwest::Url) -> Result<(String, u16, Vec<std::net::IpAddr>), String> {
    let Some(host) = url.host_str() else { return Err("网页链接缺少主机名".to_string()) };
    let port = url.port_or_known_default().unwrap_or(80);
    if let Ok(ip) = host.parse::<std::net::IpAddr>() {
        // 字面量 IP：validate_public_web_url 已判过私网，这里直接钉住它
        return Ok((host.to_string(), port, vec![ip]));
    }
    let resolved = tokio::net::lookup_host((host, port))
        .await
        .map_err(|e| format!("域名解析失败，已拒绝访问（不做失败放行）：{}", e))?
        .map(|address| address.ip())
        .collect::<Vec<_>>();
    if resolved.is_empty() {
        return Err("域名没有解析到任何地址，已拒绝访问".to_string());
    }
    // 任一落在私网就整体拒绝：解析集里混一个内网地址也可能被后续连接选中
    if resolved.iter().any(|ip| is_private_ip(*ip)) {
        return Err("域名解析到了本机或局域网地址，已拒绝访问".to_string());
    }
    Ok((host.to_string(), port, resolved))
}

async fn curl_redirect_target(url: &reqwest::Url, pin: &str) -> Result<Option<String>, String> {
    let null_device = if cfg!(windows) { "NUL" } else { "/dev/null" };
    let output = run_curl(&[
            "-sS", "--fail", "-m", "15", "--max-redirs", "0",
            "--proto", "=http,https", "--proto-redir", "=http,https",
            "--resolve", pin,
            "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-o", null_device, "--write-out", "%{redirect_url}", url.as_str(),
        ])
        .await
        .map_err(|e| format!("网页重定向检查失败（curl 不可用）：{}", e))?;
    if !output.status.success() {
        return Err("网页请求失败（网络或代理不可达）".to_string());
    }
    let target = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok((!target.is_empty()).then_some(target))
}

/// 每一跳都重新解析并校验，返回最终 URL 与它的 --resolve 钉子。
async fn resolve_public_redirects(raw: &str) -> Result<(reqwest::Url, String), String> {
    let mut current = validate_public_web_url(raw)?;
    for hop in 0..=5 {
        let (host, port, ips) = resolve_validated_ips(&current).await?;
        let pin = resolve_pin_arg(&host, port, &ips);
        let Some(target) = curl_redirect_target(&current, &pin).await? else { return Ok((current, pin)) };
        if hop == 5 {
            return Err("网页重定向次数过多".to_string());
        }
        let next = current.join(&target).map_err(|_| "网页重定向地址无效".to_string())?;
        current = validate_public_web_url(next.as_str())?;
    }
    Err("网页重定向次数过多".to_string())
}

/// 读取网页正文：每一跳重定向都先做公网地址校验，再由 curl 读取最终正文。
/// HTML 剥标签 + 空白折叠；上限 12000 字符（超出截断并标注）。
#[tauri::command]
pub async fn fetch_web_page(url: String) -> Result<String, String> {
    let (final_url, pin) = resolve_public_redirects(&url).await?;
    let output = run_curl(&[
            "-sS", "--fail", "-m", "20", "--max-redirs", "0",
            "--proto", "=http,https", "--proto-redir", "=http,https",
            // 连接钉到刚校验过的公网 IP：Host/SNI 仍是原域名，杜绝校验后被重新解析（rebinding）
            "--resolve", &pin,
            "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "-H", "Accept-Language: zh-CN,zh;q=0.9",
            final_url.as_str(),
        ])
        .await
        .map_err(|e| format!("网页请求失败（curl 不可用）: {}", e))?;
    if !output.status.success() {
        tracing::warn!(target = "omni::search", code = ?output.status.code(), url = %final_url, "fetch_web_page curl failed");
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
    use super::{extract_page_text, validate_public_web_url};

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

    #[test]
    fn resolve_pin_keeps_host_and_lists_all_ips() {
        use std::net::IpAddr;
        let ips: Vec<IpAddr> = vec!["93.184.216.34".parse().unwrap(), "93.184.216.35".parse().unwrap()];
        let pin = super::resolve_pin_arg("example.com", 443, &ips);
        // Host 与端口保留（Host 头与 SNI 才不会被改），只把地址钉死
        assert_eq!(pin, "example.com:443:93.184.216.34,93.184.216.35");
    }

    #[tokio::test]
    async fn dns_failure_is_rejected_not_allowed() {
        // 审计 P2：原实现 DNS 查不到时落到 Ok(()) —— 失败开放。必须失败即拒。
        let url = reqwest::Url::parse("https://this-name-should-not-resolve.invalid/").unwrap();
        let result = super::resolve_validated_ips(&url).await;
        assert!(result.is_err(), "DNS 解析失败必须拒绝，不能放行");
        assert!(result.unwrap_err().contains("解析失败"));
    }

    #[tokio::test]
    async fn literal_public_ip_is_pinned_as_is() {
        let url = reqwest::Url::parse("http://93.184.216.34/").unwrap();
        let (host, port, ips) = super::resolve_validated_ips(&url).await.unwrap();
        assert_eq!(host, "93.184.216.34");
        assert_eq!(port, 80);
        assert_eq!(ips.len(), 1);
    }

    #[test]
    fn blocks_local_and_private_web_targets() {
        for url in [
            "http://localhost:3000/",
            "http://127.0.0.1/",
            "http://10.0.0.2/",
            "http://169.254.169.254/latest/meta-data/",
            "http://[::1]/",
            "http://[fc00::1]/",
        ] {
            assert!(validate_public_web_url(url).is_err(), "should block {url}");
        }
    }

    #[test]
    fn allows_public_http_urls() {
        assert!(validate_public_web_url("https://example.com/article?q=1").is_ok());
        assert!(validate_public_web_url("http://1.1.1.1/").is_ok());
    }

    #[test]
    fn rejects_credentials_and_non_http_schemes() {
        assert!(validate_public_web_url("https://user:pass@example.com/").is_err());
        assert!(validate_public_web_url("file:///C:/Windows/win.ini").is_err());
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
