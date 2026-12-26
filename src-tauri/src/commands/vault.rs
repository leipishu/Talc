//! 文件库命令：读写、树、回收站、附件、快照与外部链接。

use talc_core::{codes, normalize, AppError, Result};
use talc_site::SiteProfile;
use talc_vault::{Node, Stamp, TrashEntry};

#[tauri::command]
pub fn read_document(path: String) -> Result<String> {
    let target = normalize(&path)?;
    talc_vault::read_text(&target)
}

/// 受保护的文档写回：可带根目录（写前留快照）、预期 mtime（不符拒写报 `file.changed`）与原始编码。
pub fn write_document_inner(
    path: &str,
    content: &str,
    root: Option<String>,
    expected_mtime: Option<u64>,
    encoding: Option<&str>,
) -> Result<Stamp> {
    let target = normalize(path)?;
    let base = root.map(|value| normalize(&value)).transpose()?;
    talc_vault::write_checked(
        &target,
        base.as_deref(),
        content,
        expected_mtime,
        encoding.unwrap_or("utf-8"),
    )
}

#[tauri::command]
pub fn write_document(
    path: String,
    content: String,
    root: Option<String>,
    expected_mtime: Option<u64>,
    encoding: Option<String>,
) -> Result<Stamp> {
    write_document_inner(&path, &content, root, expected_mtime, encoding.as_deref())
}

/// 读正文并返回识别出的原始编码：恢复会话的标签补读时记住编码，保存才能按原编码写回。
#[tauri::command]
pub fn read_document_encoded(path: String) -> Result<talc_vault::DecodedText> {
    let target = normalize(&path)?;
    talc_vault::read_text_detected(&target)
}

/// 文件指纹，前端拿它判断「磁盘上的文件是不是被别人改了」。
#[tauri::command]
pub fn file_stamp(path: String) -> Result<Stamp> {
    let target = normalize(&path)?;
    talc_vault::stamp(&target)
}

/// 批量指纹：冲突轮询一次问完所有打开的文件，不要每个标签一次往返。
/// 单条失败返回 `None`（文件被删/被占用），由调用方决定下一轮再试。
#[tauri::command]
pub fn notes_stamps(paths: Vec<String>) -> Result<Vec<Option<Stamp>>> {
    let mut out = Vec::with_capacity(paths.len());
    for path in paths {
        let stamp = normalize(&path)
            .ok()
            .and_then(|target| talc_vault::stamp(&target).ok());
        out.push(stamp);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_note(path: String, content: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_vault::create_note(&target, &content)
}

#[tauri::command]
pub fn create_dir(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_vault::create_dir(&target)
}

/// 在系统文件管理器里定位这个文件（Windows 是选中，macOS 是 Finder 里指出来）。
#[tauri::command]
pub fn reveal_path(path: String) -> Result<()> {
    let target = normalize(&path)?;
    if !target.exists() {
        return Err(AppError::new(
            codes::FILE_NOT_FOUND,
            target.display().to_string(),
        ));
    }
    reveal(&target)
}

#[cfg(target_os = "windows")]
fn reveal(target: &std::path::Path) -> Result<()> {
    // explorer 即使成功也会返回非 0，所以只 spawn、不等退出码。
    std::process::Command::new("explorer")
        .arg(format!("/select,{}", target.display()))
        .spawn()
        .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn reveal(target: &std::path::Path) -> Result<()> {
    std::process::Command::new("open")
        .arg("-R")
        .arg(target)
        .spawn()
        .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn reveal(target: &std::path::Path) -> Result<()> {
    let dir = target.parent().unwrap_or(target);
    std::process::Command::new("xdg-open")
        .arg(dir)
        .spawn()
        .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    Ok(())
}

#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<()> {
    let source = normalize(&from)?;
    let target = normalize(&to)?;
    talc_vault::rename_path(&source, &target)
}

/// 删除 = 移进 `<root>/.talc/trash/`，返回新位置。
#[tauri::command]
pub fn trash_path(root: String, path: String) -> Result<String> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::trash_path(&base, &target)
}

#[tauri::command]
pub fn list_trash(root: String) -> Result<Vec<TrashEntry>> {
    let base = normalize(&root)?;
    talc_vault::list_trash(&base)
}

#[tauri::command]
pub fn restore_trash(root: String, path: String) -> Result<String> {
    let base = normalize(&root)?;
    let entry = normalize(&path)?;
    talc_vault::restore_trash(&base, &entry)
}

#[tauri::command]
pub fn purge_trash(root: String, path: String) -> Result<()> {
    let base = normalize(&root)?;
    let entry = normalize(&path)?;
    talc_vault::purge_trash(&base, &entry)
}

#[tauri::command]
pub fn empty_trash(root: String) -> Result<()> {
    let base = normalize(&root)?;
    talc_vault::empty_trash(&base)
}

/// 保存正文：覆盖之前先在 `.talc/snapshots/` 留一份，返回快照 id。
#[tauri::command]
pub fn notes_save(
    root: String,
    path: String,
    content: String,
    encoding: Option<String>,
) -> Result<Option<u64>> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::write_text_with_snapshot_encoded(
        &base,
        &target,
        &content,
        encoding.as_deref().unwrap_or("utf-8"),
    )
}

#[tauri::command]
pub fn notes_read_encoded(root: String, path: String) -> Result<talc_vault::DecodedText> {
    let _ = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::read_text_detected(&target)
}

#[tauri::command]
pub fn notes_snapshots(root: String, path: String) -> Result<Vec<talc_vault::Snapshot>> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::list_snapshots(&base, &target)
}

/// 读某一版快照。回滚由前端把文本放回编辑器，后端不直接写盘——
/// 否则会覆盖用户还没保存的改动。
#[tauri::command]
pub fn notes_snapshot_read(root: String, path: String, id: u64) -> Result<String> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::read_snapshot(&base, &target, id)
}

/// 落一张附件（粘贴/拖入的图片），返回相对库根的路径。
#[tauri::command]
pub fn notes_probe_obsidian(root: String) -> Result<talc_vault::ObsidianProfile> {
    let base = normalize(&root)?;
    talc_vault::probe_obsidian(&base)
}

#[tauri::command]
pub fn save_attachment(
    root: String,
    name: String,
    data: String,
    dir: Option<String>,
) -> Result<String> {
    let base = normalize(&root)?;
    talc_vault::save_attachment(&base, &name, &data, dir.as_deref())
}

/// 附件直通：字节从 `InvokeBody::Raw` 直接进磁盘，不再绕 base64 与 JSON。
///
/// 元数据只能走头部，而 HTTP 头只允许 ASCII——中文路径由前端
/// `encodeURIComponent` 编码，这里解回来。前端在命令不可用时回退到
/// `save_attachment`，所以老壳 / 老 WebView 仍然能落盘。
#[tauri::command]
pub fn save_attachment_raw(request: tauri::ipc::Request<'_>) -> Result<String> {
    let root = header(&request, "x-talc-root")
        .ok_or_else(|| AppError::new(codes::PATH_EMPTY, "x-talc-root"))?;
    let name = header(&request, "x-talc-name")
        .ok_or_else(|| AppError::new(codes::PATH_EMPTY, "x-talc-name"))?;
    let dir = header(&request, "x-talc-dir");
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::new(codes::FILE_EMPTY, "raw body expected"));
    };

    let base = normalize(&root)?;
    talc_vault::save_attachment_bytes(&base, &name, bytes, dir.as_deref())
}

/// 头部的值解成 UTF-8 字符串；缺省或非 ASCII 一律当作没给。
fn header(request: &tauri::ipc::Request<'_>, name: &str) -> Option<String> {
    let raw = request.headers().get(name)?.to_str().ok()?;
    Some(talc_vault::percent_decode(raw))
}

/// 把库外的图片复制进库（图片对话框的「浏览文件」），返回相对库根的路径。
#[tauri::command]
pub fn copy_attachment(root: String, from: String, dir: Option<String>) -> Result<String> {
    let base = normalize(&root)?;
    let source = normalize(&from)?;
    talc_vault::copy_attachment(&base, &source, dir.as_deref())
}

/// 图片加载失败时问一句"这个文件还在不在"，占位符据此给原因。
/// 返回字节数；不存在或读不到就是 `None`。
#[tauri::command]
pub fn asset_probe(path: String) -> Result<Option<u64>> {
    let target = normalize(&path)?;
    Ok(talc_vault::probe_asset(&target))
}

/// 覆盖磁盘前把磁盘版本留一份到 `.talc/conflicts/`。
#[tauri::command]
pub fn write_conflict(root: String, name: String, content: String) -> Result<String> {
    let base = normalize(&root)?;
    talc_vault::write_conflict(&base, &name, &content)
}

#[tauri::command]
pub fn list_tree(path: String, depth: Option<usize>) -> Result<Vec<Node>> {
    let target = normalize(&path)?;
    talc_vault::list_tree(&target, depth.unwrap_or(4))
}

#[tauri::command]
pub fn detect_site(path: String) -> Result<Option<SiteProfile>> {
    let target = normalize(&path)?;
    Ok(talc_site::detect(&target))
}

/// 用系统默认浏览器打开链接。
///
/// 只放行 http/https/mailto：这个命令能起进程，白名单之外的协议一律拒绝，
/// 免得文档里一个 `file://` 或自定义 scheme 就能拉起本机程序。
#[tauri::command]
pub fn open_external(url: String) -> Result<()> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let allowed = ["http://", "https://", "mailto:"]
        .iter()
        .any(|scheme| lower.starts_with(scheme));
    if !allowed {
        return Err(AppError::new(codes::LINK_BLOCKED, trimmed));
    }

    #[cfg(windows)]
    {
        talc_core::process::command("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|err| AppError::io(codes::LINK_FAILED, &err))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| AppError::io(codes::LINK_FAILED, &err))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| AppError::io(codes::LINK_FAILED, &err))?;
    }

    Ok(())
}
