mod commands;

use tauri::Manager;

pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Undecorated windows are easy to lose behind the editor that
            // launched them, so take focus once on startup.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::read_document,
            commands::write_document,
            commands::file_stamp,
            commands::open_external,
            commands::create_note,
            commands::rename_path,
            commands::trash_path,
            commands::list_tree,
            commands::search_text,
            commands::ensure_daily,
            commands::detect_site,
            commands::render_markdown,
            commands::git_status,
            commands::git_log,
            commands::git_diff,
            commands::git_blame,
            commands::git_stage,
            commands::git_unstage,
            commands::git_discard,
            commands::git_commit,
            commands::git_push,
            commands::find_backlinks,
            commands::list_articles,
            commands::new_article,
            commands::check_document,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("talc: failed to start: {error}");
        std::process::exit(1);
    }
}
