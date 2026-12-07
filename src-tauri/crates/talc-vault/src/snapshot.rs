//! 文件快照：覆盖之前留一份，给"改坏了"留退路。
//!
//! 目录形状是 `.talc/snapshots/<路径哈希>/<时间戳>.md`：一个文件一个目录，
//! 哈希把任意深度的路径压成一层，避免在快照树里重建整棵目录结构。
//! 同一文件保留 20 份、最多 7 天——快照是安全网，不是版本库。
//!
//! 这里只做"存 / 列 / 读"，不负责把内容写回文件：回滚的落点由编辑器决定，
//! 后端擅自写盘会覆盖用户还没保存的改动。

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

const SNAPSHOT_DIR: &str = ".talc/snapshots";
const KEEP_PER_FILE: usize = 20;
const KEEP_DAYS: u64 = 7;
/// 两次快照的最小间隔。自动保存每 1.2s 就写一次盘，不设间隔的话
/// 20 份配额会在半分钟内被同一个文件的连续改动吃光，历史反而没得选。
const MIN_INTERVAL_MS: u64 = 15_000;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Snapshot {
    /// 文件名里的毫秒时间戳，读取与回滚时原样传回
    #[ts(type = "number")]
    pub id: u64,
    /// unix 秒，面板显示用
    #[ts(type = "number")]
    pub at: u64,
    #[ts(type = "number")]
    pub size: u64,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|delta| delta.as_millis() as u64)
        .unwrap_or(0)
}

/// FNV-1a。只为把路径压成短目录名，不做安全用途；
/// 拉一个哈希库进来换取"理论上更不容易撞"不值得。
fn digest(text: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x1000_0000_01b3);
    }
    format!("{hash:016x}")
}

fn rel_of(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn dir_for(root: &Path, path: &Path) -> PathBuf {
    root.join(SNAPSHOT_DIR).join(digest(&rel_of(root, path)))
}

fn file_for(root: &Path, path: &Path, id: u64) -> PathBuf {
    dir_for(root, path).join(format!("{id}.md"))
}

fn parse_id(name: &str) -> Option<u64> {
    name.strip_suffix(".md")?.parse::<u64>().ok()
}

/// 目录里最新的快照 id（没有就是 0）。
///
/// 新 id 必须比它大：系统时钟可能回拨，而 `while exists { id += 1 }` 也会把 id 顶到
/// 比当前毫秒数更前面。两边一叠加，后存的快照会拿到更小的 id，列表顺序就和保存顺序
/// 对不上了（快照配额按 id 淘汰，顺序错会误删最新的那份）。
fn newest_id(dir: &Path) -> u64 {
    fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|entry| parse_id(&entry.file_name().to_string_lossy()))
                .max()
                .unwrap_or(0)
        })
        .unwrap_or(0)
}

/// 存一份快照，并把超出配额的旧份清掉。返回新快照的 id。
pub fn save(root: &Path, path: &Path, content: &str) -> Result<u64> {
    let dir = dir_for(root, path);
    fs::create_dir_all(&dir).map_err(|err| AppError::io(codes::SNAPSHOT_UNWRITABLE, &err))?;

    // 同一毫秒内连续两次保存（自动保存 + 手动保存）不能互相覆盖
    let mut id = now_millis().max(newest_id(&dir).saturating_add(1));
    while file_for(root, path, id).exists() {
        id += 1;
    }
    let target = file_for(root, path, id);
    fs::write(&target, content).map_err(|err| AppError::io(codes::SNAPSHOT_UNWRITABLE, &err))?;

    prune(&dir);
    Ok(id)
}

/// 覆盖之前留一份。文件还不存在（新建）时什么也不做。
pub fn save_before_write(root: &Path, path: &Path) -> Result<Option<u64>> {
    if !path.exists() {
        return Ok(None);
    }
    let text =
        fs::read_to_string(path).map_err(|err| AppError::io(codes::FILE_UNREADABLE, &err))?;
    if redundant(root, path, &text) {
        return Ok(None);
    }
    save(root, path, &text).map(Some)
}

/// 最新一版与磁盘内容一致、或者距上一版不到最小间隔时，这一份没有信息量。
fn redundant(root: &Path, path: &Path, text: &str) -> bool {
    let dir = dir_for(root, path);
    let id = newest_id(&dir);
    if id == 0 {
        return false;
    }

    if let Ok(previous) = fs::read_to_string(dir.join(format!("{id}.md"))) {
        if previous == text {
            return true;
        }
    }
    now_millis().saturating_sub(id) < MIN_INTERVAL_MS
}

pub fn list(root: &Path, path: &Path) -> Result<Vec<Snapshot>> {
    let dir = dir_for(root, path);
    let entries = match fs::read_dir(&dir) {
        Ok(entries) => entries,
        // 从没保存过就没有快照目录，这不是错误
        Err(_) => return Ok(Vec::new()),
    };

    let mut out = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(id) = parse_id(&name) else { continue };
        let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        out.push(Snapshot {
            id,
            at: id / 1000,
            size,
        });
    }
    out.sort_by_key(|item| std::cmp::Reverse(item.id));
    Ok(out)
}

pub fn read(root: &Path, path: &Path, id: u64) -> Result<String> {
    let target = file_for(root, path, id);
    if !target.exists() {
        return Err(AppError::new(
            codes::SNAPSHOT_MISSING,
            format!("{id} for {}", path.display()),
        ));
    }
    fs::read_to_string(&target).map_err(|err| AppError::io(codes::FILE_UNREADABLE, &err))
}

/// 保留最新 20 份、7 天内的；其余删掉。删失败不影响这次保存。
fn prune(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut ids: Vec<u64> = entries
        .flatten()
        .filter_map(|entry| parse_id(&entry.file_name().to_string_lossy()))
        .collect();
    ids.sort_unstable_by(|a, b| b.cmp(a));

    let cutoff = now_millis().saturating_sub(KEEP_DAYS * 24 * 60 * 60 * 1000);
    for (index, id) in ids.into_iter().enumerate() {
        if index < KEEP_PER_FILE && id >= cutoff {
            continue;
        }
        let _ = fs::remove_file(dir.join(format!("{id}.md")));
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-snapshot-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("项目")).unwrap();
        dir
    }

    #[test]
    fn saves_and_lists_newest_first() {
        let root = sandbox("save");
        let file = root.join("项目/设计.md");
        fs::write(&file, "第一版\n").unwrap();

        let first = save(&root, &file, "第一版\n").unwrap();
        let second = save(&root, &file, "第二版\n").unwrap();

        let list = self::list(&root, &file).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, second);
        assert_eq!(list[1].id, first);
        assert_eq!(read(&root, &file, first).unwrap(), "第一版\n");
        assert!(second > first);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn skips_unchanged_and_too_recent_snapshots() {
        let root = sandbox("throttle");
        let file = root.join("笔记.md");
        fs::write(&file, "一\n").unwrap();
        assert!(save_before_write(&root, &file).unwrap().is_some());

        // 内容没变：不必再存一份
        assert!(save_before_write(&root, &file).unwrap().is_none());

        // 内容变了但离上一份不到最小间隔：也跳过
        fs::write(&file, "二\n").unwrap();
        assert!(save_before_write(&root, &file).unwrap().is_none());
        assert_eq!(self::list(&root, &file).unwrap().len(), 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn skips_missing_files() {
        let root = sandbox("missing");
        let file = root.join("新建.md");
        assert!(save_before_write(&root, &file).unwrap().is_none());
        assert!(list(&root, &file).unwrap().is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn keeps_only_the_latest_twenty() {
        let root = sandbox("prune");
        let file = root.join("笔记.md");
        fs::write(&file, "x\n").unwrap();

        let mut ids = Vec::new();
        for index in 0..25 {
            ids.push(save(&root, &file, &format!("v{index}\n")).unwrap());
        }

        let list = self::list(&root, &file).unwrap();
        assert_eq!(list.len(), KEEP_PER_FILE);
        // 最新的一定在，最早的那几份被清掉了
        assert_eq!(list[0].id, ids[24]);
        assert!(!list.iter().any(|item| item.id == ids[0]));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn isolates_files_with_the_same_name() {
        let root = sandbox("isolate");
        fs::create_dir_all(root.join("归档")).unwrap();
        let a = root.join("笔记.md");
        let b = root.join("归档/笔记.md");
        fs::write(&a, "a\n").unwrap();
        fs::write(&b, "b\n").unwrap();

        let id = save(&root, &a, "a2\n").unwrap();
        assert!(list(&root, &b).unwrap().is_empty());
        assert_eq!(read(&root, &a, id).unwrap(), "a2\n");
        let _ = fs::remove_dir_all(&root);
    }
}
