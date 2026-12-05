mod commands;
mod index_host;

use std::time::Duration;
use tauri::Manager;

use index_host::IndexHost;

/// 前端画完第一帧后调用：到这时窗口才露面，用户看到的第一眼就是排好版的界面，
/// 不会经历「白底 → 界面」的闪烁。
#[tauri::command]
fn app_ready(window: tauri::WebviewWindow) -> Result<(), String> {
    window.show().map_err(|error| error.to_string())?;
    let _ = window.set_focus();
    Ok(())
}

pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(IndexHost::new())
        .setup(|app| {
            // 窗口默认是隐藏的（见 tauri.conf.json），由前端画完再叫醒。
            // 但前端也可能加载失败：脚本异常、资源缺失都会让它永远不叫。
            // 所以留一个兜底：2.5 秒后无论如何都显示窗口，让用户看到界面或报错，
            // 而不是一个没有窗口、也没有提示的进程。
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(2500));
                if let Some(window) = handle.get_webview_window("main") {
                    if !window.is_visible().unwrap_or(false) {
                        let _ = window.show();
                    }
                }
            });

            // 索引对账：监听会丢事件，30 秒拉一次磁盘与索引的差集
            let host = app.state::<IndexHost>().inner().clone();
            let ticker = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(index_host::RECONCILE);
                host.tick(&ticker);
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_ready,
            commands::read_document,
            commands::write_document,
            commands::file_stamp,
            commands::notes_stamps,
            commands::open_external,
            commands::create_note,
            commands::create_dir,
            commands::rename_path,
            commands::reveal_path,
            commands::trash_path,
            commands::list_tree,
            commands::save_attachment,
            commands::notes_probe_obsidian,
            commands::write_conflict,
            commands::rewrite_links,
            commands::list_trash,
            commands::restore_trash,
            commands::purge_trash,
            commands::empty_trash,
            commands::notes_save,
            commands::notes_read_encoded,
            commands::notes_snapshots,
            commands::notes_snapshot_read,
            commands::search_text,
            commands::ensure_daily,
            commands::detect_site,
            commands::render_markdown,
            commands::git_status,
            commands::git_snapshot,
            commands::git_log,
            commands::git_diff,
            commands::git_diff_structured,
            commands::git_commit_detail,
            commands::git_branches,
            commands::git_checkout,
            commands::git_create_branch,
            commands::git_fetch,
            commands::git_merge,
            commands::git_merge_abort,
            commands::git_conflicts,
            commands::git_resolve,
            commands::git_stage,
            commands::git_unstage,
            commands::git_discard,
            commands::git_commit,
            commands::git_push,
            commands::find_backlinks,
            commands::list_articles,
            commands::new_article,
            commands::check_document,
            commands::notes_index_open,
            commands::notes_index_status,
            commands::notes_index_rebuild,
            commands::notes_index_close,
            commands::notes_meta,
            commands::notes_briefs,
            commands::notes_search,
            commands::notes_replace,
            commands::notes_links,
            commands::notes_headings,
            commands::notes_tags,
            commands::notes_graph,
            commands::notes_rename,
            commands::notes_resolve,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("talc: failed to start: {error}");
        std::process::exit(1);
    }
}
