# 第三方组件与许可声明

Talc 本身采用 MIT / Apache-2.0 双许可。依赖的组件均使用宽松许可或弱 copyleft 许可，没有发现要求本项目整体改用 GPL/AGPL 的依赖。以下列出直接依赖的许可归属，分发时需要注意的义务。

## Rust 侧

| 组件                                            | 版本  | 许可                             |
| ----------------------------------------------- | ----- | -------------------------------- |
| `gpui-kit`（含 `gpui-pre`、`gpui-component`）    | 0.12  | Apache-2.0                       |
| `anyhow`                                        | 1.x   | MIT OR Apache-2.0                |
| `serde`、`serde_json`                            | 1.x   | MIT OR Apache-2.0                |
| `encoding_rs`                                   | 0.8   | MIT OR Apache-2.0                |
| `pulldown-cmark`                                | 0.12  | MIT                              |
| `git2`                                          | 0.20  | MIT OR Apache-2.0                |
| `libgit2-sys`（绑定 crate）                      | 0.18  | MIT OR Apache-2.0                |
| `libgit2`（上述 crate 链接的原生库）             | 1.9   | LGPL-2.1，带 linking exception    |

libgit2 以 LGPL-2.1 发布，但其 `COPYING` 文件附有 linking exception：允许将编译后的库链接进其他程序并分发组合产物，不受 GPL/LGPL 的链接限制。分发二进制时仍须随附 libgit2 的许可文本（`COPYING`），并保留其版权声明；若修改了 libgit2 源码，须按 LGPL-2.1 提供相应源码。本项目通过 cargo registry 获取未修改的 crate，源码可通过 `cargo vendor` 或 crate 仓库取得。

间接依赖里另有一组 MPL-2.0 组件（`cssparser`、`selectors`、`dtoa-short`、`option-ext`、`dwrote`、`cbindgen` 等），全部来自 GPUI 的样式 / 字体栈与构建期工具，不是本仓库直接引入的；它们按 MPL-2.0 原样分发，未修改源码。`deny.toml` 的 `[licenses]` 里对它们做了放行并注明原因，直接依赖仍按上面的口径评审。

## 图标

`crates/talc-desktop/assets/icons/*.svg` 是本项目自己的 16×16 描边图标（由原 `src/ui/icons.tsx` 转出），随项目按 MIT / Apache-2.0 双许可分发。
