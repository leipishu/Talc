# Third-Party Components and License Notices

Talc itself is dual-licensed under MIT / Apache-2.0. Its dependencies use permissive or weak
copyleft licenses; no dependency has been found that would require the project as a whole to move
to GPL/AGPL. The following lists the license attribution of direct dependencies and the
obligations to observe when distributing.

## Rust side

| Component                                              | Version | License                           |
| ------------------------------------------------------ | ------- | --------------------------------- |
| `tauri`, `tauri-build`, `tauri-plugin-dialog`          | 2.x     | MIT OR Apache-2.0                 |
| `tauri-plugin-single-instance`                         | 2.x     | MIT OR Apache-2.0                 |
| `winreg`                                               | 0.56    | MIT                               |
| `git2`                                                 | 0.21    | MIT OR Apache-2.0                 |
| `libgit2-sys` (binding crate)                          | 0.18    | MIT OR Apache-2.0                 |
| `libgit2` (native library linked by the crate above)   | 1.9     | LGPL-2.1 with a linking exception |
| `pulldown-cmark`                                       | 0.13    | MIT                               |
| `serde`、`serde_json`                                  | 1.x     | MIT OR Apache-2.0                 |
| `encoding_rs`                                          | 0.8     | MIT OR Apache-2.0                 |
| `image`（封面尺寸调整：解码与重编码 jpg / png / webp） | 0.25    | MIT OR Apache-2.0                 |

libgit2 is released under LGPL-2.1, but its `COPYING` file carries a linking exception that permits
linking the compiled library into other programs and distributing the combined work without the
GPL/LGPL linking restrictions. When distributing binaries, the libgit2 license text (`COPYING`) must
still be included and its copyright notice preserved; if libgit2's source is modified, the
corresponding source must be provided under LGPL-2.1. This project obtains the unmodified crate from
the cargo registry, and the source can be obtained via `cargo vendor` or the crate repository.

The indirect dependency tree also contains a set of MPL-2.0 components (`cssparser`, `selectors`,
`dtoa-short`, `option-ext`, `dwrote`, `cbindgen`), all coming from the desktop shell's styling /
font stack and build-time tools rather than being introduced directly by this repository. They are
distributed as-is under MPL-2.0 with unmodified source. `deny.toml` allows them in `[licenses]` with
a documented reason; direct dependencies are still reviewed under the policy below.

`talc-converter` downloads remote images and thereby indirectly pulls in `webpki-root-certs`
(Mozilla CA root certificate bundle) through `ureq`'s `native-tls` feature, licensed
CDLA-Permissive-2.0. It is a permissive data license covering only a certificate list, not
executable code, and is likewise allowed with a note in `deny.toml`.

## TypeScript side

| Component                                                                  | License           |
| -------------------------------------------------------------------------- | ----------------- |
| CodeMirror 6 family (`@codemirror/*`)                                      | MIT               |
| Lezer family (`@lezer/*`)                                                  | MIT               |
| `solid-js`, `markdown-it`, `vite`                                          | MIT               |
| `@tauri-apps/api`, `@tauri-apps/cli`, `@tauri-apps/plugin-dialog`          | MIT OR Apache-2.0 |
| `highlight.js`                                                             | BSD-3-Clause      |
| `katex` (math rendering)                                                   | MIT               |
| `mathlive` (WYSIWYG math input; fonts are KaTeX fonts)                     | MIT               |
| `mermaid` (diagram rendering, including indirect deps such as `cytoscape`) | MIT               |
| Dev tools (`typescript`, `eslint`, `prettier`, `lefthook`, `vitest`, etc.) | MIT / Apache-2.0  |
| `happy-dom` (DOM test environment for Vitest)                              | MIT               |

## Brand icons

The six framework icons in the "New blog" wizard are official logos used only to identify "which
framework this is": their shapes and colors are unchanged, and they do not imply endorsement.
Trademarks belong to their respective projects.

| Framework                                | Source                                                                               | License                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Hugo, Hexo, VitePress, Docusaurus, Astro | [simple-icons](https://github.com/simple-icons/simple-icons) (`icons/*.svg`)         | Icons CC0 1.0; trademarks belong to their projects |
| VuePress                                 | [vuejs/vuepress](https://github.com/vuejs/vuepress) `docs/.vuepress/public/logo.png` | MIT                                                |

## Platform components

Linux builds depend on system-provided components such as WebKit2GTK, which have their own licenses
(LGPL-2.1 and related terms) and are the responsibility of the respective distribution; Talc does
not redistribute these system libraries.

## Requirements for new dependencies

Before adding a dependency, confirm its license is MIT, Apache-2.0, BSD, or ISC. Introducing a
strong-copyleft component such as GPL/AGPL/MPL requires a PR explaining it and a separate review.
Update this file whenever license information changes.
