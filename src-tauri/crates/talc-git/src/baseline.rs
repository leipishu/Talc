//! 编辑器行标的基线：index 里那一份文本。
//!
//! 源码模式的 diff 色条要和 Git 面板的「未暂存」一栏对得上，所以基线取 index 里的
//! blob，而不是 HEAD。行标本身在渲染进程里按这份基线实时算——每敲一个字都过一趟
//! IPC 是不可接受的（依据见 docs/adr/0008：I/O 留 Rust，每键路径留 TypeScript）。

use std::path::Path;

use talc_core::Result;

/// 超过这个体积就不画行标：整份文件都在改动里的场景，逐行比对没有意义，
/// 而且把几 MB 的字符串塞过 IPC 比画色条本身还贵。
const MAX_BYTES: usize = 4 * 1024 * 1024;

/// index 里 `path` 的文本。
///
/// 三种结果，调用方要分清：
/// * `Some(文本)` —— 有基线，行标按它算；
/// * `Some("")` —— 仓库里但 index 没有这条（未跟踪的新文件）：基线是空文本，
///   整篇算新增，和 Git 面板给未跟踪文件补的全新增补丁一致；
/// * `None` —— 不画：不在仓库里、被忽略、二进制、太大。色条是装饰，取不到就不画，
///   不该弹窗，也不该把一整篇非仓库文件涂成绿的。
pub fn file_baseline(root: &Path, path: &str) -> Result<Option<String>> {
    let Ok(ws) = crate::repo::workspace(root) else {
        return Ok(None);
    };
    let repo = &ws.repo;
    let Ok(index) = repo.index() else {
        return Ok(None);
    };
    let repo_path = ws.to_repo(path);

    // stage 0 是合并结果；冲突中的文件没有 stage 0，行标先不画。
    let Some(entry) = index.get_path(Path::new(&repo_path), 0) else {
        // 没有 index 记录 = 未跟踪。被 .gitignore 排除的不算，涂绿只是噪声。
        let ignored = repo.is_path_ignored(Path::new(&repo_path)).unwrap_or(false);
        return Ok(if ignored { None } else { Some(String::new()) });
    };

    let Ok(blob) = repo.find_blob(entry.id) else {
        return Ok(None);
    };
    if blob.is_binary() || blob.size() > MAX_BYTES {
        return Ok(None);
    }
    Ok(std::str::from_utf8(blob.content()).ok().map(str::to_string))
}
