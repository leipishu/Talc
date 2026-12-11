//! 配置文件的原文读写：代码编辑器走这一条。
//!
//! 表单写回（`patch`）只认识「键 → 标量」，遇到 TS/JS、数据表、侧栏定义就只能拒绝。
//! 代码编辑器不受这个限制：它就是一段文本，写完备份、整份落盘，与表单共享同一份
//! `.talc/backup`。两条路径都只允许画像里登记过的文件——配置文件列表是白名单，
//! 不能让前端拿着任意相对路径写仓库里的任何东西。

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use talc_core::{codes, AppError, Result};

use crate::patch::{write_patched, PatchResult};
use crate::profile::{detect, ConfigFile, ConfigFormat, ConfigRole, ParseMode};

/// 一个配置文件在界面上的样子。`writable` 指"能写"（代码编辑器），
/// 表单能不能改是另一回事，见 `site_config` 的条目。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ConfigFileInfo {
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    pub format: ConfigFormat,
    pub role: ConfigRole,
    pub parse: ParseMode,
    pub writable: bool,
    /// 文件大小（字节）。界面用来显示"空文件"还是"2.4 KB"。
    #[ts(type = "number")]
    pub bytes: u64,
}

fn info_of(root: &Path, config: &ConfigFile) -> ConfigFileInfo {
    let bytes = std::fs::metadata(root.join(&config.path))
        .map(|meta| meta.len())
        .unwrap_or(0);
    ConfigFileInfo {
        path: config.path.clone(),
        format: config.format,
        role: config.role,
        parse: config.parse,
        writable: config.writable,
        bytes,
    }
}

/// 这个站点的全部配置文件，按画像里的顺序（主配置在前，主题与数据在后）。
pub fn list_config_files(root: &Path) -> Vec<ConfigFileInfo> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };
    profile
        .configs
        .iter()
        .map(|config| info_of(root, config))
        .collect()
}

/// 登记过的配置文件才认；返回它，顺带拿到可写标记。
fn registered(root: &Path, file: &str) -> Option<ConfigFile> {
    detect(root)?
        .configs
        .into_iter()
        .find(|item| item.path == file)
}

/// 读一份配置的原文。没登记过的路径直接拒绝——这不是"文件不存在"，
/// 是"这个文件不属于这个站点"。
pub fn read_config(root: &Path, file: &str) -> Result<String> {
    if registered(root, file).is_none() {
        return Err(AppError::new(
            codes::FILE_UNREADABLE,
            format!("{file} 不是这个站点的配置文件"),
        ));
    }
    std::fs::read_to_string(root.join(file))
        .map_err(|err| AppError::io(codes::FILE_UNREADABLE, &err))
}

/// 整份写回：写前备份，写完落盘。内容没变就当成功，不产生一次无意义的备份。
pub fn write_config(root: &Path, file: &str, text: &str) -> Result<PatchResult> {
    let Some(config) = registered(root, file) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    if !config.writable {
        return Ok(PatchResult::refused("read_only"));
    }

    let original = std::fs::read_to_string(root.join(file))
        .map_err(|err| AppError::io(codes::FILE_UNREADABLE, &err))?;
    if original == text {
        return Ok(PatchResult::written());
    }
    write_patched(root, file, &original, text)?;
    Ok(PatchResult::written())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-cfgfile-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn hexo(dir: &Path) {
        fs::create_dir_all(dir.join("source/_posts")).unwrap();
        fs::write(dir.join("_config.yml"), "title: 旧名字\n").unwrap();
        fs::create_dir_all(dir.join("themes/next")).unwrap();
        fs::write(dir.join("themes/next/_config.yml"), "scheme: Muse\n").unwrap();
    }

    #[test]
    fn lists_site_and_theme_configs() {
        let dir = sandbox("list");
        hexo(&dir);
        let files = list_config_files(&dir);
        let paths: Vec<&str> = files.iter().map(|item| item.path.as_str()).collect();
        assert!(paths.contains(&"_config.yml"));
        assert!(paths.contains(&"themes/next/_config.yml"));
        assert!(files.iter().all(|item| item.writable), "配置文件都应可写");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_and_writes_through_the_backup() {
        let dir = sandbox("write");
        hexo(&dir);

        let text = read_config(&dir, "_config.yml").unwrap();
        assert_eq!(text, "title: 旧名字\n");

        let result = write_config(&dir, "_config.yml", "title: 新名字\n").unwrap();
        assert!(result.applied);
        assert_eq!(
            fs::read_to_string(dir.join("_config.yml")).unwrap(),
            "title: 新名字\n"
        );
        // 备份里是原文，不是新文
        let backup = dir.join(".talc/backup");
        let mut found = false;
        for entry in fs::read_dir(&backup).unwrap().flatten() {
            if entry.path().join("_config.yml").exists() {
                found = true;
                assert_eq!(
                    fs::read_to_string(entry.path().join("_config.yml")).unwrap(),
                    "title: 旧名字\n"
                );
            }
        }
        assert!(found, "写回必须留一份备份");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_paths_that_are_not_part_of_the_site() {
        let dir = sandbox("refuse");
        hexo(&dir);
        assert!(read_config(&dir, "package.json").is_err());
        assert_eq!(
            write_config(&dir, "package.json", "{}").unwrap().reason,
            Some("unknown_file".to_string())
        );
        let _ = fs::remove_dir_all(&dir);
    }

    /// 自定义站点：根目录的 JSON 进清单，代码编辑器与表单都能用。
    #[test]
    fn lists_json_configs_for_custom_sites() {
        let dir = sandbox("custom-json");
        fs::create_dir_all(dir.join("content")).unwrap();
        fs::write(dir.join("content/a.md"), "# a\n").unwrap();
        fs::write(dir.join("site.json"), "{\n  \"title\": \"x\"\n}\n").unwrap();
        fs::write(dir.join("package.json"), "{\"name\":\"x\"}\n").unwrap();

        let files = list_config_files(&dir);
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "site.json");
        assert_eq!(files[0].format, ConfigFormat::Json);
        assert_eq!(files[0].role, ConfigRole::Site);
        assert!(files[0].writable);
        assert!(files[0].bytes > 0);

        assert!(read_config(&dir, "site.json")
            .unwrap()
            .contains("\"title\""));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unchanged_text_does_not_create_a_backup() {
        let dir = sandbox("same");
        hexo(&dir);
        let result = write_config(&dir, "_config.yml", "title: 旧名字\n").unwrap();
        assert!(result.applied);
        assert!(!dir.join(".talc/backup").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
