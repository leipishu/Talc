//! 打开工作区时把 Talc 自己的工作目录写进 `.gitignore`。
//!
//! 索引缓存、快照、回收站、冲突副本都落在 `<库根>/.talc/` 下，它们只反映这台
//! 机器的状态，进版本库只会制造噪音。用户把库放在 git 仓库里（库根就是仓库根，
//! 或者仓库里某个子目录）时，第一次打开就把这一行补上——和编辑器替自己的配置
//! 目录加忽略是同一件事。
//!
//! 只在真的没被忽略时才写：`.gitignore`、`.git/info/exclude`、全局 exclude
//! 任何一处已经盖住它，就一个字节都不动。写失败也只是让 git 面板多几行未跟踪
//! 文件，不值得挡住打开流程，所以调用方可以忽略返回的错误。

use std::fs;
use std::path::{Path, PathBuf};

use talc_core::{AppError, Result};

/// 目录形式的忽略规则：末尾的斜杠让规则只匹配目录。
const PATTERN_TAIL: &str = ".talc/";

/// `root` 在某个 git 工作区内时，确保它的 `.talc/` 被忽略。
///
/// 返回 `true` 表示这次真的往 `.gitignore` 追加了规则；已经在忽略、不在仓库里、
/// 或者仓库没有工作区（裸仓库）都返回 `false`。
pub fn ensure_talc_ignored(root: &Path) -> Result<bool> {
    let Ok(repo) = git2::Repository::discover(root) else {
        // 普通文件夹也要能打开：不是仓库就什么都不做
        return Ok(false);
    };
    let Some(workdir) = repo.workdir() else {
        return Ok(false);
    };

    let root = canonical(root)?;
    let workdir = canonical(workdir)?;
    let Ok(relative) = root.strip_prefix(&workdir) else {
        return Ok(false);
    };

    let pattern = match relative.components().count() {
        0 => PATTERN_TAIL.to_string(),
        _ => format!("{}/{PATTERN_TAIL}", slash(relative)),
    };

    if is_ignored(&repo, &pattern) {
        return Ok(false);
    }

    append(&workdir.join(".gitignore"), &pattern)?;
    Ok(true)
}

/// 两种问法都试一遍：`dir/` 形式的规则只匹配目录，而 `.talc` 这时可能还没建出来，
/// libgit2 会把它当成普通文件；换成目录里的文件路径则一定能命中前缀。
fn is_ignored(repo: &git2::Repository, pattern: &str) -> bool {
    let dir = pattern.trim_end_matches('/');
    let nested = format!("{pattern}index/index.v1");
    repo.is_path_ignored(nested).unwrap_or(false) || repo.is_path_ignored(dir).unwrap_or(false)
}

fn append(file: &Path, pattern: &str) -> Result<()> {
    // 读不出来（不存在、或者不是合法 UTF-8 但字节仍在）都按追加处理：
    // 这里只拼字节，不解析内容，用户原有的注释与规则原样保留。
    let mut body = fs::read(file).unwrap_or_default();
    if !body.is_empty() && !body.ends_with(b"\n") {
        body.push(b'\n');
    }
    body.extend_from_slice(format!("# Talc 工作目录\n{pattern}\n").as_bytes());
    fs::write(file, body).map_err(|err| AppError::io("git.failed", &err))
}

fn canonical(path: &Path) -> Result<PathBuf> {
    fs::canonicalize(path).map_err(|err| AppError::io("git.failed", &err))
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-ignore-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn gitignore(dir: &Path) -> String {
        fs::read_to_string(dir.join(".gitignore")).unwrap_or_default()
    }

    #[test]
    fn writes_the_rule_once() {
        let dir = sandbox("root");
        git2::Repository::init(&dir).unwrap();

        assert!(ensure_talc_ignored(&dir).unwrap());
        assert_eq!(gitignore(&dir), "# Talc 工作目录\n.talc/\n");

        // 第二次打开不能再追加一份
        assert!(!ensure_talc_ignored(&dir).unwrap());
        assert_eq!(gitignore(&dir), "# Talc 工作目录\n.talc/\n");

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keeps_existing_rules_and_fixes_missing_newline() {
        let dir = sandbox("existing");
        git2::Repository::init(&dir).unwrap();
        fs::write(dir.join(".gitignore"), "node_modules/\n*.log").unwrap();

        assert!(ensure_talc_ignored(&dir).unwrap());
        assert_eq!(
            gitignore(&dir),
            "node_modules/\n*.log\n# Talc 工作目录\n.talc/\n"
        );

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn respects_an_existing_rule() {
        let dir = sandbox("covered");
        git2::Repository::init(&dir).unwrap();
        fs::write(dir.join(".gitignore"), ".talc/\n").unwrap();

        assert!(!ensure_talc_ignored(&dir).unwrap());
        assert_eq!(gitignore(&dir), ".talc/\n");

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn anchors_a_nested_vault_to_its_own_path() {
        let dir = sandbox("nested");
        git2::Repository::init(&dir).unwrap();
        let vault = dir.join("notes");
        fs::create_dir_all(&vault).unwrap();

        assert!(ensure_talc_ignored(&vault).unwrap());
        assert_eq!(gitignore(&dir), "# Talc 工作目录\nnotes/.talc/\n");

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn ignores_a_folder_that_is_not_a_repository() {
        let dir = sandbox("plain");
        assert!(!ensure_talc_ignored(&dir).unwrap());
        assert!(!dir.join(".gitignore").exists());

        fs::remove_dir_all(&dir).unwrap();
    }
}
