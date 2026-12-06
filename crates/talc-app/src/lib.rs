//! 与界面壳无关的应用状态层。
//!
//! 这里的每一块都是 GPUI 版本要用、而 Tauri 前端目前用自己的 TypeScript 实现的东西：
//! 窗格布局树、笔记工作区、博客/简单模式会话、设置与偏好、命令面板排序。
//! 之所以单独成 crate：
//!
//! - 这些逻辑是纯状态机，能脱离窗口与 WebView 单测，写成 UI 代码就再也测不动了；
//! - Tauri 壳（`src-tauri`）与将来的 GPUI 壳都要用同一份规则，不能各写一遍——
//!   两套实现一旦分叉，恢复出来的会话就会在两个版本里不一样；
//! - GPUI 里它们会被 `Entity` 包起来，但 `Entity` 只负责通知与生命周期，
//!   真正的迁移、裁剪、收敛规则仍然留在这里。
//!
//! 约定：本 crate 不做 I/O，不依赖 `gpui`，不依赖 `tauri`。
//! 需要读盘的地方由调用方传入路径与已读到的内容（见 [`notes_session::load`] 的存储抽象）。

pub mod layout;
pub mod mode_session;
pub mod notes_session;
pub mod palette;
pub mod prefs;
pub mod settings;
