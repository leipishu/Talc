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
            commands::vault::read_document,
            commands::vault::write_document,
            commands::vault::file_stamp,
            commands::vault::notes_stamps,
            commands::vault::open_external,
            commands::vault::create_note,
            commands::vault::create_dir,
            commands::vault::rename_path,
            commands::vault::reveal_path,
            commands::vault::trash_path,
            commands::vault::list_tree,
            commands::vault::save_attachment,
            commands::vault::notes_probe_obsidian,
            commands::vault::write_conflict,
            commands::vault::list_trash,
            commands::vault::restore_trash,
            commands::vault::purge_trash,
            commands::vault::empty_trash,
            commands::vault::notes_save,
            commands::vault::notes_read_encoded,
            commands::vault::notes_snapshots,
            commands::vault::notes_snapshot_read,
            commands::vault::detect_site,
            commands::git::git_ignore_talc,
            commands::git::git_status,
            commands::git::git_snapshot,
            commands::git::git_log,
            commands::git::git_diff_structured,
            commands::git::git_commit_detail,
            commands::git::git_branches,
            commands::git::git_checkout,
            commands::git::git_create_branch,
            commands::git::git_fetch,
            commands::git::git_merge,
            commands::git::git_merge_abort,
            commands::git::git_resolve,
            commands::git::git_stage,
            commands::git::git_unstage,
            commands::git::git_discard,
            commands::git::git_commit,
            commands::git::git_push,
            commands::site::list_articles,
            commands::site::search_articles,
            commands::site::new_article,
            commands::site::check_document,
            commands::notes::notes_index_open,
            commands::notes::notes_index_rebuild,
            commands::notes::notes_index_close,
            commands::notes::notes_meta,
            commands::notes::notes_briefs,
            commands::notes::notes_search,
            commands::notes::notes_replace,
            commands::notes::notes_links,
            commands::notes::notes_headings,
            commands::notes::notes_tags,
            commands::notes::notes_graph,
            commands::notes::notes_rename,
            commands::notes::notes_resolve,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("talc: failed to start: {error}");
        std::process::exit(1);
    }
}
