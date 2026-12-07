//! Thin IPC surface. Everything here validates input, delegates to a crate and
//! returns a structured error; no business logic lives in this file.
//!
//! 按领域拆成四个文件：`vault` 文件与附件、`git` 版本控制、`site` 文章库与发布检查、
//! `notes` 笔记索引。命令名不变，`lib.rs` 的注册表按原样引用。

pub mod git;
pub mod notes;
pub mod site;
pub mod vault;
