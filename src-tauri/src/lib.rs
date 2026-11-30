mod commands;

pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::read_document,
            commands::write_document,
            commands::list_tree,
            commands::detect_site,
            commands::render_markdown,
            commands::patch_front_matter,
            commands::git_status,
            commands::git_commit,
            commands::git_push,
            commands::read_site_css,
            commands::find_backlinks,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("talc: failed to start: {error}");
        std::process::exit(1);
    }
}
