//! Thin IPC surface. Everything here validates input, delegates to a crate and
//! returns a structured error; no business logic lives in this file.
//!
//! 按领域拆成多个文件：`vault` 文件与附件、`git` 版本控制、`site` 文章库与发布检查、
//! `covers` 博客封面规则与索引、`dev` 开发服务器与预览、`notes` 笔记索引、
//! `assoc` 系统集成（文件关联与外部打开）、`export` 导出（含浏览器打印 PDF 与远程图片抓取）。
//! 命令名不变，`lib.rs` 的注册表按原样引用。

pub mod assoc;
pub mod covers;
pub mod dev;
pub mod export;
pub mod export_pdf;
pub mod export_remote;
pub mod git;
pub mod git_submodule;
pub mod notes;
pub mod open;
pub mod site;
pub mod vault;
