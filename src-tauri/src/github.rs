//! GitHub 私有仓库对接：砚秋 kb_push / kb_pull 的底层实现。
//!
//! 架构（2026-07-18 用户拍板，docs/superpowers/specs/2026-07-18-novel-kb-format.md §六）：
//! local-first + push-behind —— 共享工作区仍是运行时真相；工作区下 `kb_repo/` 是
//! git 镜像目录（前端负责把书导出成规范 markdown 树写进去），本模块只负责 git 操作
//! 与 GitHub API。
//!
//! 凭据纪律：
//! - PAT 加载仿照 keys.rs 三段式（env `GITHUB_PAT` → keyring service `omni-factory`
//!   key `github_pat`），每次调用现读（用户补配 PAT 后无需重启）。
//! - **凭据不落盘**：remote URL 永远是不含凭据的 `https://github.com/<owner>/<repo>.git`，
//!   每次 push/pull/fetch/clone 通过
//!   `git -c http.extraHeader="Authorization: Basic base64(x-access-token:<PAT>)"`
//!   临时注入；PAT 不进日志、不进返回文本。
//!   （真机实测：smart-HTTP 拒 `Bearer <PAT>`（"could not read Username"），
//!   `Basic base64("x-access-token:<PAT>")` 推送成功——GitHub git 协议认这套。）

use std::path::{Path, PathBuf};

const KEYRING_SERVICE: &str = "omni-factory";
const KEYRING_USER_GITHUB: &str = "github_pat";
const ENV_PAT: &str = "GITHUB_PAT";
const DEFAULT_REPO_NAME: &str = "novgen-novels";
const KB_REPO_DIR: &str = "kb_repo";

const ERR_PAT_MISSING: &str = "GitHub PAT 未配置：请设置环境变量 GITHUB_PAT，或把 github_pat 存进系统凭据管理器（service: omni-factory）";

// ===== PAT 加载（仿 keys.rs：env → keyring） =====

fn read_pat_from_keyring() -> Option<String> {
    match keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER_GITHUB) {
        Ok(entry) => match entry.get_password() {
            Ok(v) if !v.trim().is_empty() => Some(v),
            Ok(_) => None,
            Err(keyring::Error::NoEntry) => None,
            Err(e) => {
                tracing::warn!(target = "omni::github", error = %e, "keyring read failed");
                None
            }
        },
        Err(e) => {
            tracing::warn!(target = "omni::github", error = %e, "keyring entry creation failed");
            None
        }
    }
}

/// 加载 GitHub PAT：env `GITHUB_PAT` 优先，其次 OS 凭据管理器。每次现读，不缓存。
fn load_pat() -> Option<String> {
    if let Ok(v) = std::env::var(ENV_PAT) {
        if !v.trim().is_empty() {
            return Some(v);
        }
    }
    read_pat_from_keyring()
}

// ===== 仓库名 / 路径解析 =====

/// 仓库名：factory_config.json 的 githubRepo 字段，缺省 "novgen-novels"。
fn configured_repo_name() -> String {
    crate::factory_config::get_factory_config()
        .lock()
        .ok()
        .and_then(|c| c.github_repo.clone())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_REPO_NAME.to_string())
}

fn kb_repo_root() -> Result<PathBuf, String> {
    Ok(crate::state::shared_workspace_root()?.join(KB_REPO_DIR))
}

/// 不含凭据的 remote URL（凭据纪律：URL 永不带 PAT）。
fn remote_url(owner: &str, repo: &str) -> String {
    format!("https://github.com/{}/{}.git", owner, repo)
}

/// 标准 base64 编码（带 padding）。项目没有 base64 crate，手写一个，不加新依赖。
fn base64_encode(data: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let n = ((chunk[0] as u32) << 16)
            | ((*chunk.get(1).unwrap_or(&0) as u32) << 8)
            | (*chunk.get(2).unwrap_or(&0) as u32);
        out.push(ALPHABET[(n >> 18 & 63) as usize] as char);
        out.push(ALPHABET[(n >> 12 & 63) as usize] as char);
        out.push(if chunk.len() > 1 { ALPHABET[(n >> 6 & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { ALPHABET[(n & 63) as usize] as char } else { '=' });
    }
    out
}

/// git 的临时凭据注入参数（每次网络操作现带，不落盘）。
/// smart-HTTP 认 `Basic base64("x-access-token:<PAT>")`，不认 `Bearer <PAT>`。
fn auth_extra_header(pat: &str) -> String {
    let basic = base64_encode(format!("x-access-token:{}", pat).as_bytes());
    format!("http.extraHeader=Authorization: Basic {}", basic)
}

// ===== curl（照抄 search.rs 模式：系统 curl + Windows 隐藏窗口） =====

fn curl_command(args: &[&str]) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new("curl");
    cmd.args(args);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// 把 curl 输出尾部 `-w "\n%{http_code}"` 的状态码剥出来。纯函数，可测。
fn split_http_code(raw: &str) -> (String, Option<u16>) {
    let trimmed = raw.trim_end();
    match trimmed.rfind('\n') {
        Some(idx) => {
            let (body, code_part) = trimmed.split_at(idx);
            let code = code_part.trim().parse::<u16>().ok();
            (body.to_string(), code)
        }
        None => (trimmed.to_string(), trimmed.parse::<u16>().ok()),
    }
}

/// HTTP 错误 → 人话。纯函数，可测。PAT 未配置/网络失败/权限不足分开说。
fn classify_http_error(status: Option<u16>, body: &str, context: &str) -> String {
    match status {
        Some(401) => format!("{}失败：GitHub PAT 无效或已过期（401），请重新生成 PAT（需 repo 权限）", context),
        Some(403) => format!("{}失败：GitHub 权限不足（403），PAT 需要 repo 完整权限", context),
        Some(404) => format!("{}失败：仓库或接口不存在（404）", context),
        Some(422) => format!("{}失败：请求被 GitHub 拒绝（422），{}", context, body.chars().take(120).collect::<String>()),
        Some(code) => format!("{}失败：GitHub 返回 HTTP {}，{}", context, code, body.chars().take(120).collect::<String>()),
        None => format!("{}失败：网络或代理不可达，稍后再试", context),
    }
}

/// 调 GitHub REST API。返回 (status, body)；网络层失败返回 Err（人话）。
async fn github_api(pat: &str, method: &str, path: &str, body: Option<&str>) -> Result<(u16, String), String> {
    let url = format!("https://api.github.com{}", path);
    let auth = format!("Authorization: Bearer {}", pat);
    let mut args: Vec<&str> = vec![
        "-sS", "-m", "20", "-w", "\n%{http_code}",
        "-X", method,
        "-H", &auth,
        "-H", "Accept: application/vnd.github+json",
        "-H", "User-Agent: novgen-kb-sync",
        "-H", "X-GitHub-Api-Version: 2022-11-28",
    ];
    if let Some(b) = body {
        args.push("-H");
        args.push("Content-Type: application/json");
        args.push("-d");
        args.push(b);
    }
    args.push(&url);
    let output = curl_command(&args)
        .output()
        .await
        .map_err(|e| format!("网络请求失败（curl 不可用）：{}", e))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        tracing::warn!(target = "omni::github", code = ?output.status.code(), path = path, "github api curl failed");
        return Err(format!("网络请求失败（网络或代理不可达）：{}", stderr.chars().take(120).collect::<String>()));
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let (payload, status) = split_http_code(&raw);
    let Some(code) = status else {
        return Err("网络请求失败（未拿到 HTTP 状态码），稍后再试".to_string());
    };
    Ok((code, payload))
}

// ===== git CLI（std::process，Windows 隐藏窗口；网络操作带 extraHeader） =====
//
// ★ 配置隔离：用户全局 gitconfig 可能带 url.insteadOf 重写（如 github.com → gh-proxy.com
//   镜像），GitHub PAT 在镜像上无法认证（真机踩过：remote: invalid credentials）。
//   所以所有 git 子进程一律：
//   1. GIT_CONFIG_NOSYSTEM=1 —— 无视系统级 gitconfig；
//   2. GIT_CONFIG_GLOBAL=<工作区>/.gitconfig-novgen —— NovGen 自管的空配置
//      （只放 commit 身份），insteadOf / credential.helper 等全局重写全部不生效，
//      我们的 http.extraHeader 注入不受影响。

/// NovGen 自管的"全局" gitconfig 路径（放共享工作区根，不放 kb_repo/ 里——否则会被
/// `git add -A` 当内容提交进仓库）。
fn novgen_gitconfig_path() -> Result<PathBuf, String> {
    Ok(crate::state::shared_workspace_root()?.join(".gitconfig-novgen"))
}

/// 文件内容：只放 commit 身份（原"写 kb_repo 本地 config"的身份逻辑挪到这里）。
const NOVGEN_GITCONFIG_CONTENT: &str = "[user]\n\tname = NovGen\n\temail = novgen@local\n";

/// 不存在才写（用户手改过的内容不覆盖）。
fn write_gitconfig_if_missing(path: &Path, content: &str) -> Result<(), String> {
    if path.exists() {
        return Ok(());
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建 gitconfig 目录失败：{}", e))?;
    }
    std::fs::write(path, content).map_err(|e| format!("写 NovGen gitconfig 失败：{}", e))
}

fn ensure_novgen_gitconfig() -> Result<PathBuf, String> {
    let path = novgen_gitconfig_path()?;
    write_gitconfig_if_missing(&path, NOVGEN_GITCONFIG_CONTENT)?;
    Ok(path)
}

fn git_command(repo: Option<&Path>, args: &[String], gitconfig: &Path) -> std::process::Command {
    let mut cmd = std::process::Command::new("git");
    cmd.env("GIT_CONFIG_NOSYSTEM", "1");
    cmd.env("GIT_CONFIG_GLOBAL", gitconfig);
    if let Some(dir) = repo {
        cmd.arg("-C").arg(dir);
    }
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

struct GitOutput {
    ok: bool,
    stdout: String,
    stderr: String,
}

/// 跑一条 git 命令。`pat` 给定时注入临时凭据（push/pull/fetch/clone 用）。
/// 所有 git 调用都走这里，保证配置隔离（见上方 gitconfig 注释）。
fn run_git(repo: Option<&Path>, args: &[&str], pat: Option<&str>) -> Result<GitOutput, String> {
    let gitconfig = ensure_novgen_gitconfig()?;
    let mut full: Vec<String> = Vec::new();
    if let Some(p) = pat {
        full.push("-c".to_string());
        full.push(auth_extra_header(p));
    }
    full.extend(args.iter().map(|s| s.to_string()));
    let output = git_command(repo, &full, &gitconfig)
        .output()
        .map_err(|e| format!("git 不可用（请确认已安装 git 并在 PATH 中）：{}", e))?;
    Ok(GitOutput {
        ok: output.status.success(),
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
    })
}

fn git_err(context: &str, out: &GitOutput) -> String {
    let detail = if out.stderr.is_empty() { &out.stdout } else { &out.stderr };
    format!("{}失败：{}", context, detail.chars().take(200).collect::<String>())
}

// ===== 镜像目录书目扫描（kb_pull 用） =====

/// 数一本书目录里 chapters/ch-*.md 的数量。
fn count_chapters(book_dir: &Path) -> usize {
    let chapters_dir = book_dir.join("chapters");
    let Ok(entries) = std::fs::read_dir(&chapters_dir) else { return 0 };
    entries
        .filter_map(|e| e.ok())
        .filter(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            name.starts_with("ch-") && name.ends_with(".md")
        })
        .count()
}

/// 扫 kb_repo/novel/ 下的书目：每书 {dir, chapters}。纯文件系统，可测。
fn list_books(kb_repo: &Path) -> Vec<serde_json::Value> {
    let novel_dir = kb_repo.join("novel");
    let Ok(entries) = std::fs::read_dir(&novel_dir) else { return Vec::new() };
    let mut books: Vec<serde_json::Value> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_dir())
        .map(|e| {
            let dir = e.file_name().to_string_lossy().into_owned();
            serde_json::json!({ "dir": dir, "chapters": count_chapters(&e.path()) })
        })
        .collect();
    books.sort_by(|a, b| a["dir"].as_str().unwrap_or_default().cmp(b["dir"].as_str().unwrap_or_default()));
    books
}

// ===== Tauri 命令 =====

/// 查询 GitHub 连接状态：PAT 是否配置、登录用户、目标仓库是否存在。
#[tauri::command]
pub async fn github_status() -> Result<String, String> {
    let repo = configured_repo_name();
    let Some(pat) = load_pat() else {
        return Ok(serde_json::json!({ "patConfigured": false, "repo": repo }).to_string());
    };
    let mut out = serde_json::json!({ "patConfigured": true, "repo": repo });
    match github_api(&pat, "GET", "/user", None).await {
        Ok((200, body)) => {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(login) = v.get("login").and_then(|l| l.as_str()) {
                    out["user"] = serde_json::Value::String(login.to_string());
                    // 顺手查仓库存在性（404 不算错误，只代表还没建）
                    let path = format!("/repos/{}/{}", login, repo);
                    if let Ok((code, _)) = github_api(&pat, "GET", &path, None).await {
                        out["repoExists"] = serde_json::Value::Bool(code == 200);
                    }
                }
            }
        }
        Ok((code, body)) => {
            out["error"] = serde_json::Value::String(classify_http_error(Some(code), &body, "验证 PAT"));
        }
        Err(e) => {
            out["error"] = serde_json::Value::String(e);
        }
    }
    Ok(out.to_string())
}

/// 确保仓库与本地镜像就绪：验 PAT → 查仓 → 不存在则建私有仓 →
/// kb_repo/ 不存在则 clone；空仓则 git init + remote add + 初始 README commit 推上去。
#[tauri::command]
pub async fn github_ensure_repo() -> Result<String, String> {
    let pat = load_pat().ok_or_else(|| ERR_PAT_MISSING.to_string())?;
    let repo = configured_repo_name();
    let kb_repo = kb_repo_root()?;

    // 1. 验 PAT 拿 owner
    let (code, body) = github_api(&pat, "GET", "/user", None).await?;
    if code != 200 {
        return Err(classify_http_error(Some(code), &body, "验证 PAT"));
    }
    let user: serde_json::Value = serde_json::from_str(&body).map_err(|e| format!("GitHub 响应解析失败：{}", e))?;
    let owner = user
        .get("login")
        .and_then(|l| l.as_str())
        .ok_or_else(|| "GitHub 响应里没有用户名（login）".to_string())?
        .to_string();

    // 2. 查仓，404 则建私有仓
    let repo_path = format!("/repos/{}/{}", owner, repo);
    let (code, _) = github_api(&pat, "GET", &repo_path, None).await?;
    let mut created = false;
    if code == 404 {
        let create_body = serde_json::json!({ "name": repo, "private": true }).to_string();
        let (ccode, cbody) = github_api(&pat, "POST", "/user/repos", Some(&create_body)).await?;
        if ccode != 201 {
            return Err(classify_http_error(Some(ccode), &cbody, "创建私有仓库"));
        }
        created = true;
        tracing::info!(target = "omni::github", owner = %owner, repo = %repo, "private repo created");
    } else if code != 200 {
        return Err(classify_http_error(Some(code), "", "查询仓库"));
    }

    // 3. 本地镜像：clone / init / 初始 commit（阻塞 IO，进 spawn_blocking）
    let url = remote_url(&owner, &repo);
    let pat_clone = pat.clone();
    let setup = tokio::task::spawn_blocking(move || ensure_local_mirror(&kb_repo, &url, &pat_clone))
        .await
        .map_err(|e| format!("git 初始化任务异常：{}", e))??;

    Ok(format!(
        "仓库已就绪：https://github.com/{}/{}（私有{}），本地镜像 kb_repo/ 已关联{}",
        owner,
        repo,
        if created { "，本次新建" } else { "" },
        setup
    ))
}

/// 本地镜像落地（阻塞）：clone 优先；目录已在但不是仓库则 init + remote add；
/// 远端空仓（无 main）则写初始 README commit 推上去。返回补充说明文本。
fn ensure_local_mirror(kb_repo: &Path, url: &str, pat: &str) -> Result<String, String> {
    let mut notes: Vec<String> = Vec::new();

    if !kb_repo.exists() {
        let target = kb_repo.to_string_lossy().into_owned();
        let out = run_git(None, &["clone", url, &target], Some(pat))?;
        if !out.ok {
            return Err(git_err("clone 仓库", &out));
        }
        notes.push("已从远端 clone".to_string());
    }

    if !kb_repo.join(".git").exists() {
        // 目录已在（前端先导出了镜像文件）但还不是 git 仓库：原地 init 并接上远端
        std::fs::create_dir_all(kb_repo).map_err(|e| format!("创建镜像目录失败：{}", e))?;
        let init = run_git(Some(kb_repo), &["init", "-b", "main"], None)?;
        if !init.ok {
            // 老版本 git 没有 init -b：退回 init + symbolic-ref
            let plain = run_git(Some(kb_repo), &["init"], None)?;
            if !plain.ok {
                return Err(git_err("git init", &plain));
            }
            run_git(Some(kb_repo), &["symbolic-ref", "HEAD", "refs/heads/main"], None)?;
        }
        let add = run_git(Some(kb_repo), &["remote", "add", "origin", url], None)?;
        if !add.ok {
            return Err(git_err("关联远端", &add));
        }
        // 远端若已有内容，把本地 HEAD 对齐到 origin/main（保留工作区未跟踪文件）
        let fetch = run_git(Some(kb_repo), &["fetch", "origin"], Some(pat))?;
        if fetch.ok {
            let has_main = run_git(Some(kb_repo), &["rev-parse", "--verify", "origin/main"], None)?;
            if has_main.ok {
                let reset = run_git(Some(kb_repo), &["reset", "origin/main"], None)?;
                if !reset.ok {
                    return Err(git_err("对齐远端 main", &reset));
                }
                notes.push("已对齐远端 main".to_string());
            }
        }
    }

    // 空仓：还没有任何 commit → 初始 README 推上去，让远端有 main 分支
    let head = run_git(Some(kb_repo), &["rev-parse", "--verify", "HEAD"], None)?;
    if !head.ok {
        let readme = "# NovGen 网文知识库\n\n本仓库由 NovGen（听雪庐）自动维护：`novel/` 按书分目录，`style/` 为跨书共享文风资产。只存最新定稿，历史见 git 提交记录。\n";
        crate::state::shared_workspace_path(Some(&format!("{}/README.md", KB_REPO_DIR)))
            .and_then(|p| std::fs::write(&p, readme).map_err(|e| format!("写 README 失败：{}", e)))?;
        run_git(Some(kb_repo), &["add", "README.md"], None)?;
        let commit = run_git(Some(kb_repo), &["commit", "-m", "初始化知识库仓库"], None)?;
        if !commit.ok {
            return Err(git_err("初始提交", &commit));
        }
        let push = run_git(Some(kb_repo), &["push", "-u", "origin", "main"], Some(pat))?;
        if !push.ok {
            return Err(git_err("推送初始提交", &push));
        }
        notes.push("远端为空，已推送初始提交".to_string());
    }

    Ok(if notes.is_empty() { String::new() } else { format!("（{}）", notes.join("；")) })
}

/// kb_git_sync：镜像目录 git add -A → 有变更才 commit → push。
/// 返回 JSON：{"status":"committed","hash":"...","changedFiles":N} 或 {"status":"clean"}。
#[tauri::command]
pub async fn kb_git_sync(message: String) -> Result<String, String> {
    let pat = load_pat().ok_or_else(|| ERR_PAT_MISSING.to_string())?;
    let kb_repo = kb_repo_root()?;
    if !kb_repo.join(".git").exists() {
        return Err("镜像目录 kb_repo/ 还没初始化成 git 仓库——先执行仓库初始化（github_ensure_repo）".to_string());
    }
    let msg = if message.trim().is_empty() { "同步知识库".to_string() } else { message };

    tokio::task::spawn_blocking(move || {
        let add = run_git(Some(&kb_repo), &["add", "-A"], None)?;
        if !add.ok {
            return Err(git_err("暂存变更（git add）", &add));
        }
        let status = run_git(Some(&kb_repo), &["status", "--porcelain"], None)?;
        if !status.ok {
            return Err(git_err("查看变更（git status）", &status));
        }
        let changed_files = status.stdout.lines().filter(|l| !l.trim().is_empty()).count();
        if changed_files == 0 {
            tracing::info!(target = "omni::github", "kb sync: no changes");
            return Ok(serde_json::json!({ "status": "clean" }).to_string());
        }
        let commit = run_git(Some(&kb_repo), &["commit", "-m", &msg], None)?;
        if !commit.ok {
            return Err(git_err("提交（git commit）", &commit));
        }
        let push = run_git(Some(&kb_repo), &["push"], Some(&pat))?;
        if !push.ok {
            // 可能还没设 upstream：显式推当前分支
            let branch = run_git(Some(&kb_repo), &["rev-parse", "--abbrev-ref", "HEAD"], None)?;
            let branch_name = if branch.ok && !branch.stdout.is_empty() { branch.stdout } else { "main".to_string() };
            let retry = run_git(Some(&kb_repo), &["push", "-u", "origin", &branch_name], Some(&pat))?;
            if !retry.ok {
                return Err(git_err("推送（git push）", &retry));
            }
        }
        let hash = run_git(Some(&kb_repo), &["rev-parse", "--short", "HEAD"], None)
            .map(|h| h.stdout)
            .unwrap_or_default();
        tracing::info!(target = "omni::github", hash = %hash, changed = changed_files, "kb sync committed & pushed");
        Ok(serde_json::json!({
            "status": "committed",
            "hash": hash,
            "changedFiles": changed_files
        }).to_string())
    })
    .await
    .map_err(|e| format!("同步任务异常：{}", e))?
}

/// kb_git_pull：git pull --ff-only（带临时凭据），返回 JSON：
/// {"result": "pull 输出文本", "books": [{"dir","chapters"}, ...]}（books 为 kb_repo/novel/ 书目扫描）。
#[tauri::command]
pub async fn kb_git_pull() -> Result<String, String> {
    let pat = load_pat().ok_or_else(|| ERR_PAT_MISSING.to_string())?;
    let kb_repo = kb_repo_root()?;
    if !kb_repo.join(".git").exists() {
        return Err("镜像目录 kb_repo/ 还没初始化成 git 仓库——先执行仓库初始化（github_ensure_repo）".to_string());
    }

    tokio::task::spawn_blocking(move || {
        let mut pull = run_git(Some(&kb_repo), &["pull", "--ff-only"], Some(&pat))?;
        if !pull.ok {
            // 没设 upstream 时显式拉 main
            pull = run_git(Some(&kb_repo), &["pull", "origin", "main", "--ff-only"], Some(&pat))?;
        }
        if !pull.ok {
            return Err(git_err("拉取（git pull）", &pull));
        }
        let result = if pull.stdout.is_empty() { pull.stderr.clone() } else { pull.stdout.clone() };
        let books = list_books(&kb_repo);
        tracing::info!(target = "omni::github", books = books.len(), "kb pull done");
        Ok(serde_json::json!({ "result": result, "books": books }).to_string())
    })
    .await
    .map_err(|e| format!("拉取任务异常：{}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_url_never_carries_credentials() {
        let url = remote_url("yanqiu", "novgen-novels");
        assert_eq!(url, "https://github.com/yanqiu/novgen-novels.git");
        assert!(!url.contains('@') && !url.contains("Bearer"));
    }

    #[test]
    fn git_command_isolates_from_system_and_global_config() {
        let gitconfig = std::path::Path::new("C:\\ws\\.gitconfig-novgen");
        let args = vec!["status".to_string()];
        let cmd = git_command(None, &args, gitconfig);
        let envs: std::collections::HashMap<_, _> = cmd.get_envs().collect();
        // 系统级 gitconfig 禁用；全局 gitconfig 指向 NovGen 自管文件
        //（用户的 url.insteadOf 镜像重写、credential.helper 均不生效）
        assert_eq!(envs.get(std::ffi::OsStr::new("GIT_CONFIG_NOSYSTEM")), Some(&Some(std::ffi::OsStr::new("1"))));
        assert_eq!(envs.get(std::ffi::OsStr::new("GIT_CONFIG_GLOBAL")), Some(&Some(gitconfig.as_os_str())));
    }

    #[test]
    fn novgen_gitconfig_written_once_and_not_overwritten() {
        let dir = std::env::temp_dir().join(format!("omni-gitconfig-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("nested").join(".gitconfig-novgen");

        write_gitconfig_if_missing(&path, NOVGEN_GITCONFIG_CONTENT).unwrap();
        let first = std::fs::read_to_string(&path).unwrap();
        assert!(first.contains("name = NovGen") && first.contains("email = novgen@local"));

        // 用户手改过的内容不覆盖
        std::fs::write(&path, "[user]\n\tname = Custom\n").unwrap();
        write_gitconfig_if_missing(&path, NOVGEN_GITCONFIG_CONTENT).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "[user]\n\tname = Custom\n");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn auth_header_is_basic_x_access_token() {
        // GitHub smart-HTTP 认 Basic base64("x-access-token:<PAT>")，不认 Bearer
        let h = auth_extra_header("tok123");
        assert_eq!(
            h,
            format!(
                "http.extraHeader=Authorization: Basic {}",
                base64_encode(b"x-access-token:tok123")
            )
        );
        assert!(!h.contains("Bearer"));
    }

    #[test]
    fn base64_known_answer_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foob"), "Zm9vYg==");
        assert_eq!(base64_encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
        // 与系统工具对拍：x-access-token 前缀的完整串
        assert_eq!(
            base64_encode(b"x-access-token:tok123"),
            "eC1hY2Nlc3MtdG9rZW46dG9rMTIz"
        );
    }

    #[test]
    fn splits_http_code_from_curl_writeout() {
        let (body, code) = split_http_code("{\"login\":\"yanqiu\"}\n200");
        assert_eq!(code, Some(200));
        assert_eq!(body, "{\"login\":\"yanqiu\"}");
        let (body, code) = split_http_code("line1\nline2\n404");
        assert_eq!(code, Some(404));
        assert_eq!(body, "line1\nline2");
        let (_, code) = split_http_code("no-code-here");
        assert_eq!(code, None);
    }

    #[test]
    fn create_repo_body_is_private() {
        let body = serde_json::json!({ "name": "novgen-novels", "private": true });
        assert_eq!(body["private"], serde_json::Value::Bool(true));
        assert_eq!(body["name"], "novgen-novels");
    }

    #[test]
    fn http_errors_are_humanized_separately() {
        assert!(classify_http_error(Some(401), "", "验证 PAT").contains("无效或已过期"));
        assert!(classify_http_error(Some(403), "", "创建私有仓库").contains("权限不足"));
        assert!(classify_http_error(Some(404), "", "查询仓库").contains("不存在"));
        assert!(classify_http_error(None, "", "查询仓库").contains("网络或代理不可达"));
    }

    #[test]
    fn lists_books_with_chapter_counts() {
        let base = std::env::temp_dir().join(format!("omni-kb-list-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let book_a = base.join("novel").join("书甲").join("chapters");
        let book_b = base.join("novel").join("书乙").join("chapters");
        std::fs::create_dir_all(&book_a).unwrap();
        std::fs::create_dir_all(&book_b).unwrap();
        std::fs::write(book_a.join("ch-0001.md"), "x").unwrap();
        std::fs::write(book_a.join("ch-0002.md"), "x").unwrap();
        std::fs::write(book_a.join("notes.txt"), "x").unwrap(); // 非 ch-*.md 不计
        std::fs::write(book_b.join("ch-0001.md"), "x").unwrap();
        std::fs::write(base.join("novel").join("stray.md"), "x").unwrap(); // 散文件不算书

        let books = list_books(&base);
        assert_eq!(books.len(), 2);
        let a = books.iter().find(|b| b["dir"] == "书甲").expect("书甲在列");
        let b = books.iter().find(|b| b["dir"] == "书乙").expect("书乙在列");
        assert_eq!(a["chapters"], 2);
        assert_eq!(b["chapters"], 1);
        // 按目录名字典序排序（确定性输出）
        assert!(books[0]["dir"].as_str().unwrap() <= books[1]["dir"].as_str().unwrap());

        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn lists_nothing_when_novel_dir_missing() {
        let base = std::env::temp_dir().join(format!("omni-kb-empty-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        assert!(list_books(&base).is_empty());
    }
}
