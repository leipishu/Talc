//! 打开工作区时把 Talc 自己的工作目录写进仓库的忽略列表。
//!
//! 索引缓存、快照、回收站、冲突副本都落在 `<库根>/.talc/` 下，它们只反映这台
//! 机器的状态，进版本库只会制造噪音。所以打开时就替用户忽略掉。
//!
//! 写的是 `.git/info/exclude` 而不是 `.gitignore`：后者是被版本库跟踪的文件，
//! 替用户改它会凭空多出一条未提交改动，还要用户自己去提交、去和其他人协调。
//! `info/exclude` 只属于这一份克隆，git 同样认，改动也只影响本机——`.talc/`
//! 本来就是本机状态，放在这里才是对的层。
//!
//! 只在真的没被忽略时才写：`.gitignore`、`info/exclude`、全局 exclude 任何一处
//! 已经盖住它，就一个字节都不动。写失败也只是让 git 面板多几行未跟踪文件，
//! 不值得挡住打开流程，所以调用方可以忽略返回的错误。

use std::fs;
use std::path::{Path, PathBuf};

use talc_core::{codes, AppError, Result};

/// 目录形式的忽略规则：末尾的斜杠让规则只匹配目录。
const PATTERN_TAIL: &str = ".talc/";

/// `root` 在某个 git 工作区内时，确保它的 `.talc/` 被忽略。
///
/// 返回 `true` 表示这次真的往 `info/exclude` 追加了规则；已经在忽略、不在仓库里、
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

    // `repo.path()` 是这份工作区的 git 目录：普通仓库是 `<根>/.git`，
    // linked worktree 是 `<主仓>/.git/worktrees/<名>`，git 各自读自己那份 exclude。
    let exclude = repo.path().join("info").join("exclude");
    if let Some(parent) = exclude.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io(codes::GIT_FAILED, &err))?;
    }
    append(&exclude, &pattern)?;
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
    fs::write(file, body).map_err(|err| AppError::io(codes::GIT_FAILED, &err))
}

fn canonical(path: &Path) -> Result<PathBuf> {
    fs::canonicalize(path).map_err(|err| AppError::io(codes::GIT_FAILED, &err))
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// `git init` 会先写一份带注释的模板，所以断言一律只看结尾，不看全文。
    const BLOCK: &str = "# Talc 工作目录\n.talc/\n";

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-ignore-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn exclude(dir: &Path) -> String {
        fs::read_to_string(dir.join(".git/info/exclude")).unwrap_or_default()
    }

    fn gitignore(dir: &Path) -> String {
        fs::read_to_string(dir.join(".gitignore")).unwrap_or_default()
    }

    #[test]
    fn writes_the_rule_once() {
        let dir = sandbox("root");
        git2::Repository::init(&dir).unwrap();

        assert!(ensure_talc_ignored(&dir).unwrap());
        let body = exclude(&dir);
        assert!(body.ends_with(BLOCK), "{body}");
        assert_eq!(body.matches(".talc/").count(), 1);

        // 第二次打开不能再追加一份
        assert!(!ensure_talc_ignored(&dir).unwrap());
        assert_eq!(exclude(&dir), body);

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn never_touches_the_tracked_gitignore() {
        let dir = sandbox("tracked");
        git2::Repository::init(&dir).unwrap();
        fs::write(dir.join(".gitignore"), "node_modules/\n*.log").unwrap();

        assert!(ensure_talc_ignored(&dir).unwrap());
        assert_eq!(gitignore(&dir), "node_modules/\n*.log");
        assert!(exclude(&dir).ends_with(BLOCK));

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keeps_existing_exclude_rules_and_fixes_missing_newline() {
        let dir = sandbox("existing");
        git2::Repository::init(&dir).unwrap();
        fs::write(dir.join(".git/info/exclude"), "# 本地草稿\nscratch.md").unwrap();

        assert!(ensure_talc_ignored(&dir).unwrap());
        assert_eq!(
            exclude(&dir),
            "# 本地草稿\nscratch.md\n# Talc 工作目录\n.talc/\n"
        );

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn respects_a_rule_in_the_gitignore() {
        let dir = sandbox("covered");
        git2::Repository::init(&dir).unwrap();
        fs::write(dir.join(".gitignore"), ".talc/\n").unwrap();

        assert!(!ensure_talc_ignored(&dir).unwrap());
        assert!(!exclude(&dir).contains(".talc"), "{}", exclude(&dir));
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
        assert!(exclude(&dir).ends_with("notes/.talc/\n"));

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
