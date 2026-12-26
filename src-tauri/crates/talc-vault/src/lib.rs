//! File tree listing, text IO and the trash/attachment/snapshot side of the vault.
//!
//! 文件按职责拆开：`tree` 目录树、`io` 读写与编码、`trash` 回收站、
//! `attachment` 附件与冲突副本；`snapshot` 与 `obsidian` 各自独立。
//! 对外 API 仍然全部从这里再导出，调用方不需要知道文件怎么分。

mod attachment;
mod io;
mod obsidian;
mod snapshot;
mod trash;
mod tree;

#[cfg(test)]
mod tests;

pub use attachment::{
    copy_attachment, percent_decode, probe_asset, save_attachment, save_attachment_bytes,
    write_conflict,
};
pub use io::{
    create_dir, create_note, read_text, read_text_detected, rename_path, stamp, write_checked,
    write_text, write_text_encoded, write_text_with_snapshot, write_text_with_snapshot_encoded,
    DecodedText, Stamp,
};
pub use obsidian::{probe_obsidian, ObsidianProfile};
pub use snapshot::{list as list_snapshots, read as read_snapshot, Snapshot};
pub use trash::{empty_trash, list_trash, purge_trash, restore_trash, trash_path, TrashEntry};
pub use tree::{list_tree, Node, NodeKind};
