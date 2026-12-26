mod commands;
mod git_host;
mod index_host;
mod open_files;

use std::time::Duration;
use tauri::Manager;

use git_host::GitHost;
use index_host::IndexHost;
use open_files::OpenQueue;

/// 前端画完第一帧后调用：到这时窗口才露面，用户看到的第一眼就是排好版的界面，
/// 不会经历「白底 → 界面」的闪烁。
#[tauri::command]
fn app_ready(window: tauri::WebviewWindow) -> Result<(), String> {
    window.show().map_err(|error| error.to_string())?;
    let _ = window.set_focus();
    Ok(())
}

pub fn run() {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();

    // Windows 开发构建：工作区常被 IDE 标记为 Low 完整性级别。若 target 放在工作区内，
    // 宿主 exe 是 Low 的，而 WebView2 默认把 profile 写在 Medium 的 %LOCALAPPDATA%，
    // 创建 controller 会失败并报 0x800700AA（请求的资源在使用中）。把 dev 数据目录
    // 放到 exe 同级的 webview-data，让两者处于同一完整性级别；release 不受影响。
    #[cfg(all(debug_assertions, target_os = "windows"))]
    {
        context.config_mut().app.app_directories_override =
            Some(tauri::utils::config::AppDirectoriesOverride::Root(
                std::path::PathBuf::from("webview-data"),
            ));
    }

    let builder = tauri::Builder::default()
        // 单实例插件必须第一个注册：第二次启动时它拦下新进程，把命令行交给
        // 已经在跑的那个窗口，双击第二篇 `.md` 才不会开出第二个 Talc。
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let paths = open_files::markdown_paths(argv.into_iter().skip(1));
            if !paths.is_empty() {
                open_files::deliver(app, paths);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(IndexHost::new())
        .manage(GitHost::new())
        .manage(OpenQueue::default())
        .setup(|app| {
            // 冷启动时命令行里带的文件：只排队不推事件，等前端画完第一帧来取
            let queue = app.state::<OpenQueue>().inner().clone();
            queue.push(open_files::markdown_paths(std::env::args().skip(1)));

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
            commands::vault::read_document_encoded,
            commands::vault::write_document,
            commands::open::prepare_document,
            commands::open::forget_document,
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
            commands::vault::save_attachment_raw,
            commands::vault::copy_attachment,
            commands::vault::asset_probe,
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
            commands::git::git_repo_info,
            commands::git::git_status,
            commands::git::git_snapshot,
            commands::git::git_log,
            commands::git::git_refs,
            commands::git::git_graph,
            commands::git::git_compare,
            commands::git::git_compare_diff,
            commands::git::git_diff_structured,
            commands::git::git_file_baseline,
            commands::git::git_commit_detail,
            commands::git::git_stash_diff,
            commands::git::git_identity,
            commands::git::git_watch,
            commands::git::git_stage,
            commands::git::git_unstage,
            commands::git::git_stage_hunk,
            commands::git::git_discard,
            commands::git::git_commit,
            commands::git::git_undo_last_commit,
            commands::git::git_reset,
            commands::git::git_checkout,
            commands::git::git_create_branch,
            commands::git::git_rename_branch,
            commands::git::git_delete_branch,
            commands::git::git_set_upstream,
            commands::git::git_merge,
            commands::git::git_rebase,
            commands::git::git_cherry_pick,
            commands::git::git_revert,
            commands::git::git_operation,
            commands::git::git_resolve,
            commands::git::git_push,
            commands::git::git_pull,
            commands::git::git_sync,
            commands::git_submodule::git_submodule_update,
            commands::git_submodule::git_submodule_sync,
            commands::git::git_fetch,
            commands::git::git_remote_add,
            commands::git::git_remote_remove,
            commands::git::git_stash_push,
            commands::git::git_stash_apply,
            commands::git::git_stash_drop,
            commands::git::git_tag_create,
            commands::git::git_tag_delete,
            commands::git::git_tag_push,
            commands::git::git_identity_set,
            commands::site::list_articles,
            commands::site::site_asset_dirs,
            commands::site::site_sections,
            commands::site::site_config,
            commands::site::site_patch_config,
            commands::site::site_config_files,
            commands::site::site_read_config,
            commands::site::site_write_config,
            commands::site::site_check,
            commands::site::site_create,
            commands::site::site_data,
            commands::site::site_patch_data,
            commands::site::site_themes,
            commands::site::site_theme_switch,
            commands::site::site_theme_remove,
            commands::site::site_theme_install,
            commands::site::site_theme_cancel,
            commands::site::site_git_available,
            commands::site::site_theme_update,
            commands::export::export_document,
            commands::export::export_table,
            commands::export::preview_export,
            commands::export_remote::fetch_remote_image,
            commands::dev::dev_command,
            commands::dev::dev_run_task,
            commands::dev::site_scripts,
            commands::dev::dev_start,
            commands::dev::dev_stop,
            commands::dev::dev_status,
            commands::dev::dev_log,
            commands::dev::dev_frame_blocked,
            commands::dev::preview_proxy,
            commands::dev::preview_path,
            commands::site::search_articles,
            commands::site::new_article,
            commands::site::check_document,
            commands::covers::covers_config,
            commands::covers::covers_set_config,
            commands::covers::covers_scan,
            commands::covers::covers_assign,
            commands::covers::covers_assign_many,
            commands::covers::covers_remove,
            commands::covers::covers_undo,
            commands::covers::covers_import,
            commands::covers::covers_delete,
            commands::covers::covers_rename,
            commands::covers::covers_resize,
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
            commands::assoc::file_assoc_status,
            commands::assoc::file_assoc_apply,
            commands::assoc::file_assoc_open_settings,
            commands::assoc::take_open_files,
        ]);

    // 用 build + run 而不是 run()：macOS 的“用 Talc 打开”走的是系统事件
    // （`Opened`），不在命令行里，只有拿到事件回调才收得到。
    let app = match builder.build(context) {
        Ok(app) => app,
        Err(error) => {
            eprintln!("talc: failed to start: {error}");
            std::process::exit(1);
        }
    };

    app.run(|handle, event| {
        // 退出前收掉后台进程：git clone 与开发服务器都不该在应用关了之后继续跑，
        // 否则下次启动时它们还占着文件，删主题会「文件写不进去」。
        if matches!(event, tauri::RunEvent::Exit) {
            talc_job::cancel_all();
            talc_dev::shutdown();
        }

        // `Opened` 只在 macOS 上存在：Windows / Linux 的双击走命令行参数，
        // 已经在跑的那个进程由单实例插件转交。这里用 cfg 分开，别把
        // 平台常量带进主路径。
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|url| url.to_file_path().ok())
                .filter_map(|path| path.to_str().map(str::to_string))
                .collect();
            open_files::deliver(handle, open_files::markdown_paths(paths));
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
