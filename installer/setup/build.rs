fn main() {
    // 图标变化必须让 build script 重跑：resource.rc 里写死的是 icons/icon.ico 的路径，
    // 但 Cargo 不会自动追踪 .ico，缓存的 resource.lib 会让 exe 一直用旧图标。
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build();
}
