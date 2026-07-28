//! 共享工作区文件访问 + 状态文件持久化。
//!
//! 所有 Tauri 命令、路径解析、原子写入统一放在此模块，避免在 `lib.rs`
//! 里散落 `format!("D:\\...")` 硬编码路径。

/// 共享工作区根目录。解析顺序：
/// 1. `OMNI_SHARED_WORKSPACE` 环境变量（测试/开发覆盖）
/// 2. 旧路径 `D:\Omni-Factory\shared_workspace` —— **仅在已存在时** 使用，
///    保证老用户历史数据不迁移即可继续读写
/// 3. OS app-data 目录：Windows `%APPDATA%\omni-factory\shared_workspace`，
///    其它平台退化到 `$HOME/.local/share/omni-factory/shared_workspace`
///
/// 前两种情况保持既有目录，第三种会按需 `create_dir_all`。
pub fn shared_workspace_root() -> Result<std::path::PathBuf, String> {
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

pub fn shared_workspace_path(filename: Option<&str>) -> Result<std::path::PathBuf, String> {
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

/// Locate legacy project-root files without baking a developer machine path into the binary.
/// The current directory supports source runs; executable ancestors support `target/release` runs.
pub fn legacy_project_file_candidates(filename: &str) -> Vec<std::path::PathBuf> {
    let candidate = std::path::Path::new(filename);
    if candidate.is_absolute() || candidate.components().count() != 1 {
        return Vec::new();
    }

    let mut paths = Vec::new();
    let mut push_unique = |path: std::path::PathBuf| {
        if !paths.iter().any(|existing| existing == &path) {
            paths.push(path);
        }
    };
    if let Ok(cwd) = std::env::current_dir() {
        push_unique(cwd.join(filename));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            for ancestor in parent.ancestors().take(6) {
                push_unique(ancestor.join(filename));
            }
        }
    }
    paths
}

/// 已知状态文件的封装，避免每个 Tauri 命令都拼字符串。
pub fn state_file(name: &str) -> Result<std::path::PathBuf, String> {
    shared_workspace_path(Some(name))
}

/// 原子写入：先写到同目录 `.{name}.tmp.{uuid}`，再 `rename` 覆盖目标文件。
///
/// 相较 `tokio::fs::write` 的优势：
/// - 写入过程若进程崩溃／断电，目标文件保持旧内容，不会留下截断后的 JSON。
/// - 阅读侧永远看到一个完整版本（Windows 的 `MoveFileEx` 与 POSIX 的 `rename` 均为原子操作）。
///
/// 用于所有 `state_file(*)` 路径以及 `write_shared_file` / `write_binary_shared_file`。
pub async fn atomic_write<P: AsRef<std::path::Path>>(path: P, contents: impl AsRef<[u8]>) -> Result<(), String> {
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

// ===== 通用共享文件读写 =====

#[tauri::command]
pub async fn read_shared_file(filename: String) -> Result<String, String> {
    let path = shared_workspace_path(Some(&filename))?;
    tokio::fs::read_to_string(&path).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn write_shared_file(filename: String, content: String) -> Result<(), String> {
    let path = shared_workspace_path(Some(&filename))?;
    atomic_write(&path, content).await
}

#[tauri::command]
pub async fn list_shared_dirs(dirname: String) -> Result<Vec<String>, String> {
    let path = shared_workspace_path(Some(&dirname))?;
    let mut out = Vec::new();
    let mut entries = match tokio::fs::read_dir(&path).await {
        Ok(e) => e,
        Err(_) => return Ok(out),
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let ft = match entry.file_type().await {
            Ok(f) => f,
            Err(_) => continue,
        };
        if ft.is_dir() {
            if let Some(name) = entry.file_name().to_str() {
                out.push(name.to_string());
            }
        }
    }
    out.sort();
    Ok(out)
}

/// 列目录下的**文件**名（不递归）。
///
/// 审计 P2：番外靠 sidestories/index.json 当门牌，而 list_shared_dirs 只列目录、
/// 列不出文件——索引一旦写失败或被并发覆盖，正文文件就成了永久不可见的孤儿，
/// 界面上再也找不回来。有了这个命令才能在启动时扫出孤儿并补回索引。
#[tauri::command]
pub async fn list_shared_files(dirname: String) -> Result<Vec<String>, String> {
    let path = shared_workspace_path(Some(&dirname))?;
    let mut out = Vec::new();
    let mut entries = match tokio::fs::read_dir(&path).await {
        Ok(e) => e,
        Err(_) => return Ok(out),
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let ft = match entry.file_type().await {
            Ok(f) => f,
            Err(_) => continue,
        };
        if ft.is_file() {
            if let Some(name) = entry.file_name().to_str() {
                out.push(name.to_string());
            }
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
pub async fn write_binary_shared_file(filename: String, data: Vec<u8>) -> Result<(), String> {
    let path = shared_workspace_path(Some(&filename))?;
    atomic_write(&path, data).await
}

#[tauri::command]
pub async fn export_text_file(path: String, content: String) -> Result<String, String> {
    let mut target = std::path::PathBuf::from(&path);
    // 相对路径（用户只填了文件名）落到桌面，找不到桌面就落到用户主目录
    if target.is_relative() {
        let home = std::env::var("USERPROFILE").map_err(|e| e.to_string())?;
        let desktop = std::path::Path::new(&home).join("Desktop");
        let base = if desktop.is_dir() { desktop } else { std::path::PathBuf::from(home) };
        target = base.join(target);
    }
    if let Some(parent) = target.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    }
    atomic_write(&target, content).await?;
    tracing::info!(target = "omni::export", path = %target.display(), "book exported");
    Ok(target.display().to_string())
}

#[tauri::command]
pub async fn open_shared_workspace() -> Result<(), String> {
    let path = shared_workspace_path(None)?;
    tokio::fs::create_dir_all(&path).await.map_err(|e| e.to_string())?;
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn reveal_shared_file(filename: String) -> Result<(), String> {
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

// ===== 出版工厂：章节持久化 =====

#[tauri::command]
pub async fn save_production_chapters(chapters: String) -> Result<(), String> {
    let path = state_file("production_chapters.json")?;
    atomic_write(&path, chapters).await
}

#[tauri::command]
pub async fn load_production_chapters() -> Result<String, String> {
    let path = state_file("production_chapters.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("[]".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

// ===== 精修工厂持久化 =====

#[tauri::command]
pub async fn save_refinery_state(state: String) -> Result<(), String> {
    let path = state_file("refinery_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
pub async fn load_refinery_state() -> Result<String, String> {
    let path = state_file("refinery_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

// ===== 演绎工厂状态持久化 =====

#[tauri::command]
pub async fn save_production_factory_state(state: String) -> Result<(), String> {
    let path = state_file("production_factory_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
pub async fn load_production_factory_state() -> Result<String, String> {
    let path = state_file("production_factory_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn delete_production_factory_state() -> Result<(), String> {
    let path = state_file("production_factory_state.json")?;
    tokio::fs::remove_file(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound { String::new() }
        else { e.to_string() }
    })
}

// ===== 剧本工厂状态持久化 =====

#[tauri::command]
pub async fn save_script_factory_state(state: String) -> Result<(), String> {
    let path = state_file("script_factory_state.json")?;
    atomic_write(&path, state).await
}

#[tauri::command]
pub async fn load_script_factory_state() -> Result<String, String> {
    let path = state_file("script_factory_state.json")?;
    match tokio::fs::read_to_string(&path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

// ===== 用户本地文件读取（文风/技能导入用） =====

/// 扩展名白名单判定：大小写不敏感，只接受 .txt / .md。
fn has_allowed_extension(path: &std::path::Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => {
            let lower = ext.to_ascii_lowercase();
            lower == "txt" || lower == "md"
        }
        None => false,
    }
}

const MAX_USER_FILE_BYTES: u64 = 2 * 1024 * 1024;

/// 读取用户本地的 txt/md 文件（供文风导入 / 技能文件导入调用）。
///
/// 只接受绝对路径；扩展名白名单 .txt/.md；大小上限 2MB；UTF-8 读取，
/// 非 UTF-8 用 `from_utf8_lossy` 兜底，但替换字符占比超 5% 判定为编码不对，报错。
#[tauri::command]
pub async fn read_user_file(path: String) -> Result<String, String> {
    let p = std::path::Path::new(&path);
    if !p.is_absolute() {
        return Err("只支持绝对路径".to_string());
    }
    if !has_allowed_extension(p) {
        return Err("只支持 txt/md 文件".to_string());
    }
    let metadata = tokio::fs::metadata(&p).await
        .map_err(|e| format!("文件读取失败：{}", e))?;
    if !metadata.is_file() {
        return Err("路径不是一个文件".to_string());
    }
    if metadata.len() > MAX_USER_FILE_BYTES {
        return Err(format!(
            "文件过大（{:.1}MB），上限 2MB",
            metadata.len() as f64 / (1024.0 * 1024.0)
        ));
    }
    let bytes = tokio::fs::read(&p).await
        .map_err(|e| format!("文件读取失败：{}", e))?;
    let content = String::from_utf8_lossy(&bytes);
    let total_chars = content.chars().count().max(1);
    let replacement_count = content.chars().filter(|&c| c == '\u{FFFD}').count();
    if (replacement_count as f64 / total_chars as f64) > 0.05 {
        return Err("文件编码不是 UTF-8，请先转码".to_string());
    }
    tracing::info!(target = "omni::state", path = %path, bytes = metadata.len(), "user file read");
    Ok(content.into_owned())
}

#[cfg(test)]
mod tests {
    use super::atomic_write;

    fn temp_path(name: &str) -> std::path::PathBuf {
        let mut base = std::env::temp_dir();
        base.push(format!(
            "omni-factory-atomic-{}-{}",
            std::process::id(),
            name
        ));
        base
    }

    #[tokio::test]
    async fn writes_new_file_from_scratch() {
        let path = temp_path("write-new");
        let _ = tokio::fs::remove_file(&path).await;
        atomic_write(&path, b"hello".as_ref()).await.expect("write ok");
        let read = tokio::fs::read_to_string(&path).await.unwrap();
        assert_eq!(read, "hello");
        let _ = tokio::fs::remove_file(&path).await;
    }

    #[tokio::test]
    async fn overwrites_existing_content_atomically() {
        let path = temp_path("overwrite");
        atomic_write(&path, b"first".as_ref()).await.unwrap();
        atomic_write(&path, b"second".as_ref()).await.unwrap();
        assert_eq!(tokio::fs::read_to_string(&path).await.unwrap(), "second");
        let _ = tokio::fs::remove_file(&path).await;
    }

    #[tokio::test]
    async fn does_not_leave_tmp_file_behind_on_success() {
        let path = temp_path("no-tmp-leak");
        let _ = tokio::fs::remove_file(&path).await;
        atomic_write(&path, b"payload".as_ref()).await.unwrap();
        // 目录里除了目标文件不能还残留 .tmp.uuid 兄弟
        let parent = path.parent().expect("parent");
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        let mut entries = tokio::fs::read_dir(parent).await.unwrap();
        while let Some(e) = entries.next_entry().await.unwrap() {
            let n = e.file_name().to_string_lossy().into_owned();
            if n.starts_with(&format!(".{}.tmp.", name)) {
                panic!("tmp file leaked: {}", n);
            }
        }
        let _ = tokio::fs::remove_file(&path).await;
    }

    #[tokio::test]
    async fn creates_missing_parent_directories() {
        let mut path = std::env::temp_dir();
        path.push(format!("omni-factory-atomic-mkdir-{}", std::process::id()));
        let leaf = path.join("nested").join("deeper").join("payload.json");
        let _ = tokio::fs::remove_dir_all(&path).await;
        atomic_write(&leaf, b"{}".as_ref()).await.expect("nested write ok");
        assert_eq!(tokio::fs::read_to_string(&leaf).await.unwrap(), "{}");
        let _ = tokio::fs::remove_dir_all(&path).await;
    }

    use super::has_allowed_extension;

    #[test]
    fn allows_txt_and_md_case_insensitive() {
        assert!(has_allowed_extension(std::path::Path::new("C:\\notes\\style.txt")));
        assert!(has_allowed_extension(std::path::Path::new("C:\\notes\\STYLE.MD")));
        assert!(has_allowed_extension(std::path::Path::new("C:\\notes\\Style.Md")));
    }

    #[test]
    fn rejects_other_extensions() {
        assert!(!has_allowed_extension(std::path::Path::new("C:\\notes\\style.docx")));
        assert!(!has_allowed_extension(std::path::Path::new("C:\\notes\\style.pdf")));
    }

    #[test]
    fn rejects_missing_extension() {
        assert!(!has_allowed_extension(std::path::Path::new("C:\\notes\\style")));
    }
}
