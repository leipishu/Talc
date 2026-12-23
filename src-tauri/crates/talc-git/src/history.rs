//! 历史：log（带引用指纹缓存）、快照、提交详情。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use talc_core::{codes, AppError, Result};

use crate::diff_text::{final_segment, split_numstat};
use crate::exec::run;
use crate::exec::unquote_path;
use crate::fast;
use crate::model::{Commit, CommitDetail, FileStat, Snapshot};
use crate::status::status;

pub fn log(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    fast::log(root, limit.clamp(1, 500), skip).or_else(|_| log_cli(root, limit, skip))
}

/// `git log --pretty=...` parsing, kept as the fallback path.
pub(super) fn log_cli(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    let count = format!("-{}", limit.clamp(1, 500));
    let skip = format!("--skip={skip}");
    let raw = run(
        root,
        &[
            "log",
            &count,
            &skip,
            "--date=short",
            "--pretty=format:%h%x1f%H%x1f%an%x1f%ad%x1f%at%x1f%s%x1f%D%x1f%P",
        ],
    )?;

    Ok(raw
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\u{1f}');
            let short = parts.next()?.to_string();
            let hash = parts.next()?.to_string();
            let author = parts.next()?.to_string();
            let date = parts.next()?.to_string();
            let time = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            let subject = parts.next().unwrap_or("").to_string();
            let refs = parts.next().unwrap_or("").to_string();
            let parents = parts
                .next()
                .unwrap_or("")
                .split(' ')
                .filter(|part| !part.is_empty())
                .map(str::to_string)
                .collect();
            Some(Commit {
                hash,
                short,
                author,
                date,
                time,
                subject,
                refs,
                parents,
                labels: Vec::new(),
            })
        })
        .collect())
}

// ── log cache ─────────────────────────────────────────────────────────────

type LogKey = (PathBuf, String, usize, usize);
type LogCache = Mutex<HashMap<LogKey, Vec<Commit>>>;

fn log_cache() -> &'static LogCache {
    static CACHE: OnceLock<LogCache> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 引用指纹：HEAD 与全部引用变了才失效。只看 `.git/HEAD` 的 mtime 会漏掉
/// 建分支、fetch、打标签——这些不改变 HEAD，却会改变提交上的引用徽章。
fn refs_stamp(root: &Path) -> String {
    crate::repo::refs_fingerprint(root).unwrap_or_default()
}

/// Cached `log`. Falls back to an uncached run if the lock is poisoned.
pub fn log_cached(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    let key: LogKey = (root.to_path_buf(), refs_stamp(root), limit, skip);
    if let Ok(cache) = log_cache().lock() {
        if let Some(hit) = cache.get(&key) {
            return Ok(hit.clone());
        }
    }

    let fresh = log(root, limit, skip)?;
    if let Ok(mut cache) = log_cache().lock() {
        // The map only ever holds a handful of entries; drop anything stale
        // rather than growing without bound over a long session.
        if cache.len() > 8 {
            cache.clear();
        }
        cache.insert(key, fresh.clone());
    }
    Ok(fresh)
}

/// Status + log in one round trip. Both processes run on separate threads, so
/// the panel waits for the slower one instead of for their sum.
pub fn snapshot(root: &Path, limit: usize) -> Result<Snapshot> {
    let log_root = root.to_path_buf();
    let status = std::thread::scope(|scope| {
        let handle = scope.spawn(move || log_cached(&log_root, limit, 0));
        let status = status(root)?;
        let log = handle
            .join()
            .map_err(|_| AppError::new(codes::GIT_FAILED, "log thread panicked"))??;
        Ok::<Snapshot, AppError>(Snapshot { status, log })
    })?;
    Ok(status)
}

/// 一次 `git show` 同时拿到元数据、每个文件的增删行数与状态。
///
/// 三次进程调用（元数据 / numstat / name-status）在这台机器上是 150ms；
/// 而 libgit2 逐文件算行数在 600 个文件的首次提交上要 700ms 以上——两边都不合适。
/// `--numstat --summary` 可以共存：numstat 给行数，summary 给 create/delete/rename。
pub fn commit_detail(root: &Path, hash: &str) -> Result<CommitDetail> {
    let raw = run(
        root,
        &[
            "show",
            "--date=short",
            "--numstat",
            "--summary",
            "-M",
            "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%b%x1f%P%x1f%D%x1e",
            hash,
        ],
    )?;

    let (meta, stats) = raw.split_once('\u{1e}').unwrap_or((raw.as_str(), ""));
    let mut fields = meta.split('\u{1f}');
    let full = fields.next().unwrap_or(hash).to_string();
    let short = fields.next().unwrap_or("").to_string();
    let author = fields.next().unwrap_or("").to_string();
    let email = fields.next().unwrap_or("").to_string();
    let date = fields.next().unwrap_or("").to_string();
    let subject = fields.next().unwrap_or("").to_string();
    let body = fields.next().unwrap_or("").trim().to_string();
    let parents = fields
        .next()
        .unwrap_or("")
        .split(' ')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect();
    let refs = fields.next().unwrap_or("").to_string();

    // summary 行以空格开头（` create mode 100644 path`），numstat 行以数字或 `-` 开头
    let mut statuses: HashMap<String, String> = HashMap::new();
    let mut numstat = String::new();
    for line in stats.lines() {
        if line.starts_with(' ') {
            if let Some((letter, path)) = summary_status(line) {
                statuses.insert(path, letter);
            }
        } else if !line.trim().is_empty() {
            numstat.push_str(line);
            numstat.push('\n');
        }
    }

    let ws = crate::repo::workspace(root).ok();
    let files = split_numstat(&numstat)
        .into_iter()
        .filter_map(|(path, add, del, binary)| {
            let status = statuses.get(&path).cloned().unwrap_or_else(|| "M".into());
            let local = match &ws {
                Some(ws) => ws.to_vault(&path)?,
                None => path,
            };
            Some(FileStat {
                status,
                path: local,
                add,
                del,
                binary,
            })
        })
        .collect();

    Ok(CommitDetail {
        hash: full,
        short,
        author,
        email,
        date,
        subject,
        body,
        parents,
        refs,
        files,
    })
}

/// ` create mode 100644 a/b.md` / ` rename old => new (90%)` → (状态字母, 新路径)
fn summary_status(line: &str) -> Option<(String, String)> {
    let rest = line.trim_start();
    if let Some(path) = rest.strip_prefix("create mode ") {
        return Some((
            "A".to_string(),
            unquote_path(&final_segment(path.split_once(' ')?.1)),
        ));
    }
    if let Some(path) = rest.strip_prefix("delete mode ") {
        return Some((
            "D".to_string(),
            unquote_path(&final_segment(path.split_once(' ')?.1)),
        ));
    }
    if let Some(path) = rest.strip_prefix("rename ") {
        let target = path.split(" (").next().unwrap_or(path);
        return Some(("R".to_string(), unquote_path(&final_segment(target))));
    }
    if let Some(path) = rest.strip_prefix("copy ") {
        let target = path.split(" (").next().unwrap_or(path);
        return Some(("C".to_string(), unquote_path(&final_segment(target))));
    }
    None
}
