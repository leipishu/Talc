//! 仓库发现、HEAD 跟踪关系、操作状态、身份与引用指纹。
//!
//! 库根可以是仓库根，也可以是仓库里的子目录（例如把博客放在大仓库的 `blog/` 下）：
//! `Workspace` 用 `Repository::discover` 找到仓库，并记住库根相对仓库根的路径前缀。
//! 对外的路径一律是**库相对**路径；调用 git 时再补上前缀，两边不会错位。

use std::path::{Path, PathBuf};

use git2::{BranchType, Oid, Repository};
use talc_core::{codes, AppError, Result};

use crate::exec::run;
use crate::model::{Identity, OperationState, RepoInfo};

/// 仓库打不开时统一报 `git.not_a_repo`，界面据此提示"这个文件夹不是 Git 仓库"。
pub(super) fn open(root: &Path) -> Result<Repository> {
    Repository::discover(root)
        .map_err(|err| AppError::new(codes::GIT_NOT_A_REPO, err.message().to_string()))
}

/// 库根与它所在仓库的关系。`prefix` 是库根相对仓库工作区根的路径（带尾斜杠），
/// 库根就是仓库根时为空串。
pub(super) struct Workspace {
    pub repo: Repository,
    pub workdir: PathBuf,
    pub prefix: String,
}

impl Workspace {
    /// 仓库相对路径 → 库相对路径；不在库根范围内返回 `None`。
    pub fn to_vault(&self, path: &str) -> Option<String> {
        let clean = path.replace('\\', "/");
        if self.prefix.is_empty() {
            return Some(clean);
        }
        clean.strip_prefix(&self.prefix).map(str::to_string)
    }

    /// 库相对路径 → 仓库相对路径（git 与 libgit2 的 pathspec 用）。
    pub fn to_repo(&self, path: &str) -> String {
        format!("{}{}", self.prefix, path.trim_start_matches("./"))
    }

    /// 给 git 子进程用的路径参数。`-C <库根>` 时相对路径按当前目录解释，
    /// 嵌套库根下要加 `:(top)` 让它相对仓库根。
    pub fn cli_path(&self, path: &str) -> String {
        let repo_path = self.to_repo(path);
        if self.prefix.is_empty() {
            repo_path
        } else {
            format!(":(top){repo_path}")
        }
    }

    pub fn in_scope(&self, path: &str) -> bool {
        self.prefix.is_empty() || path.starts_with(&self.prefix)
    }
}

pub(super) fn workspace(root: &Path) -> Result<Workspace> {
    let repo = open(root)?;
    let workdir = workdir(&repo)?;
    let root_canon = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let work_canon = std::fs::canonicalize(&workdir).unwrap_or_else(|_| workdir.clone());
    let rel = root_canon
        .strip_prefix(&work_canon)
        .map(|path| path.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let prefix = if rel.is_empty() || rel == "." {
        String::new()
    } else {
        format!("{}/", rel.trim_end_matches('/'))
    };
    Ok(Workspace {
        repo,
        workdir,
        prefix,
    })
}

pub(super) fn workdir(repo: &Repository) -> Result<PathBuf> {
    repo.workdir()
        .map(Path::to_path_buf)
        .ok_or_else(|| AppError::new(codes::GIT_NOT_A_REPO, "bare repository"))
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

pub(super) fn short_oid(repo: &Repository, id: Oid) -> String {
    repo.find_object(id, None)
        .and_then(|object| object.short_id())
        .ok()
        .and_then(|buf| buf.as_str().ok().map(str::to_string))
        .unwrap_or_else(|| id.to_string()[..7].to_string())
}

/// 当前分支、上游与领先/落后。分离 HEAD 时 `detached = true`，`branch = "HEAD"`；
/// 还没有提交的新仓库返回 HEAD 指向的分支名。
pub(super) struct Tracking {
    pub branch: String,
    pub upstream: String,
    pub ahead: u32,
    pub behind: u32,
    pub detached: bool,
}

pub(super) fn tracking(repo: &Repository) -> Tracking {
    let Ok(head) = repo.head() else {
        let name = repo
            .find_reference("HEAD")
            .ok()
            .and_then(|reference| {
                reference
                    .symbolic_target()
                    .ok()
                    .flatten()
                    .map(str::to_string)
            })
            .and_then(|target| target.strip_prefix("refs/heads/").map(str::to_string))
            .unwrap_or_else(|| "—".to_string());
        return Tracking {
            branch: name,
            upstream: String::new(),
            ahead: 0,
            behind: 0,
            detached: false,
        };
    };

    if !head.is_branch() {
        return Tracking {
            branch: "HEAD".to_string(),
            upstream: String::new(),
            ahead: 0,
            behind: 0,
            detached: true,
        };
    }
    let branch = head.shorthand().unwrap_or("HEAD").to_string();
    let Ok(local) = repo.find_branch(&branch, BranchType::Local) else {
        return Tracking {
            branch,
            upstream: String::new(),
            ahead: 0,
            behind: 0,
            detached: false,
        };
    };
    let Ok(upstream) = local.upstream() else {
        return Tracking {
            branch,
            upstream: String::new(),
            ahead: 0,
            behind: 0,
            detached: false,
        };
    };
    let name = upstream.name().ok().flatten().unwrap_or("").to_string();

    let mut ahead = 0;
    let mut behind = 0;
    if let (Some(local_id), Some(remote_id)) = (local.get().target(), upstream.get().target()) {
        if let Ok((a, b)) = repo.graph_ahead_behind(local_id, remote_id) {
            ahead = a as u32;
            behind = b as u32;
        }
    }
    Tracking {
        branch,
        upstream: name,
        ahead,
        behind,
        detached: false,
    }
}

fn read_u32(dir: &Path, rel: &str) -> Option<u32> {
    std::fs::read_to_string(dir.join(rel))
        .ok()
        .and_then(|text| text.trim().parse().ok())
}

fn rebase_progress(repo: &Repository) -> (Option<u32>, Option<u32>) {
    let dir = repo.path();
    if let (Some(step), Some(total)) = (
        read_u32(dir, "rebase-merge/msgnum"),
        read_u32(dir, "rebase-merge/end"),
    ) {
        return (Some(step), Some(total));
    }
    if let (Some(step), Some(total)) = (
        read_u32(dir, "rebase-apply/next"),
        read_u32(dir, "rebase-apply/last"),
    ) {
        return (Some(step), Some(total));
    }
    (None, None)
}

/// 进行中的操作由 libgit2 的仓库状态给出；变基另读进度文件。
pub(super) fn operation(repo: &Repository) -> Option<OperationState> {
    use git2::RepositoryState as S;
    let kind = match repo.state() {
        S::Merge => "merge",
        S::Revert | S::RevertSequence => "revert",
        S::CherryPick | S::CherryPickSequence => "cherry-pick",
        S::Rebase | S::RebaseInteractive | S::RebaseMerge => "rebase",
        _ => return None,
    };
    let (step, total) = if kind == "rebase" {
        rebase_progress(repo)
    } else {
        (None, None)
    };
    let head = repo
        .head()
        .ok()
        .and_then(|head| head.peel_to_commit().ok())
        .map(|commit| short_oid(repo, commit.id()));
    Some(OperationState {
        kind: kind.to_string(),
        step,
        total,
        head,
    })
}

pub(super) fn operation_of(root: &Path) -> Option<OperationState> {
    open(root).ok().and_then(|repo| operation(&repo))
}

fn read_identity(repo: &Repository) -> Option<Identity> {
    let config = repo.config().ok()?;
    let name = config.get_string("user.name").ok()?;
    let email = config.get_string("user.email").ok()?;
    if name.trim().is_empty() || email.trim().is_empty() {
        return None;
    }
    Some(Identity { name, email })
}

/// 远程名列表（按 git 返回顺序）。
pub(super) fn remote_names(repo: &Repository) -> Vec<String> {
    repo.remotes()
        .map(|names| {
            names
                .iter()
                .filter_map(|name| name.ok().flatten().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// 仓库的 git 目录（普通仓库是 `<根>/.git`，linked worktree 是主仓下的 `worktrees/<名>`）。
pub fn git_dir(root: &Path) -> Result<String> {
    let repo = open(root)?;
    Ok(slash(repo.path()))
}

pub fn identity(root: &Path) -> Result<Option<Identity>> {
    let repo = open(root)?;
    Ok(read_identity(&repo))
}

pub fn set_identity(root: &Path, name: &str, email: &str, global: bool) -> Result<()> {
    let name = name.trim();
    let email = email.trim();
    if name.is_empty() || email.is_empty() {
        return Err(AppError::new(
            codes::GIT_IDENTITY_MISSING,
            "name and email are required",
        ));
    }
    let scope: &[&str] = if global { &["--global"] } else { &["--local"] };
    for (key, value) in [("user.name", name), ("user.email", email)] {
        let mut args: Vec<&str> = vec!["config"];
        args.extend_from_slice(scope);
        args.push(key);
        args.push(value);
        run(root, &args)?;
    }
    Ok(())
}

pub fn repo_info(root: &Path) -> Result<RepoInfo> {
    let ws = workspace(root)?;
    let repo = &ws.repo;
    let toplevel = ws.workdir.clone();
    let git_dir = repo.path().to_path_buf();
    let tracking = tracking(repo);
    let has_head = repo
        .head()
        .ok()
        .and_then(|head| head.peel_to_commit().ok())
        .is_some();
    Ok(RepoInfo {
        root: slash(root),
        toplevel: slash(&toplevel),
        git_dir: slash(&git_dir),
        branch: tracking.branch,
        upstream: tracking.upstream,
        ahead: tracking.ahead,
        behind: tracking.behind,
        detached: tracking.detached,
        has_head,
        operation: operation(repo),
        identity: read_identity(repo),
    })
}

fn fnv1a(parts: &[String]) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for part in parts {
        for byte in part.as_bytes() {
            hash ^= u64::from(*byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
        }
        hash ^= 0xff;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// 引用指纹：HEAD 目标 + 全部引用的 `(name, target)`。
///
/// 历史与提交图的缓存都以它为键。只看 `.git/HEAD` 的 mtime 是不够的：
/// 建分支、fetch、打标签都不改 HEAD，却会改变提交上的引用徽章。
pub fn refs_fingerprint(root: &Path) -> Result<String> {
    let repo = open(root)?;
    let mut parts: Vec<String> = Vec::new();
    if let Ok(head) = repo.find_reference("HEAD") {
        let target = head
            .symbolic_target()
            .ok()
            .flatten()
            .map(str::to_string)
            .or_else(|| head.target().map(|oid| oid.to_string()))
            .unwrap_or_default();
        parts.push(format!("HEAD:{target}"));
    }
    if let Ok(references) = repo.references() {
        let mut rows: Vec<(String, String)> = references
            .flatten()
            .filter_map(|reference| {
                let name = reference.name().ok()?.to_string();
                let target = reference
                    .target()
                    .map(|oid| oid.to_string())
                    .unwrap_or_default();
                Some((name, target))
            })
            .collect();
        rows.sort();
        for (name, target) in rows {
            parts.push(format!("{name}:{target}"));
        }
    }
    Ok(fnv1a(&parts))
}
