<p align="center">
  <img src="assets/talc-icon.png" alt="Talc icon" width="88" />
</p>

<h1 align="center">Talc</h1>

<p align="center">
  <strong>An all-in-one Markdown editor</strong><br />
  <sub>Write your blog, notes, and drafts in one place</sub>
</p>

<p align="center">
  Three modes — blog, notes, and simple; three views — source, hybrid, and WYSIWYG.<br />
  Edit the <code>.md</code> files in your repository directly. Git, site management, export, and
  wikilinks all live in the same app.
</p>

<p align="center">
  <a href="#how-it-compares">Compare</a> ·
  <a href="#three-modes">Modes</a> ·
  <a href="#features">Features</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="../CONTRIBUTING.md">Contributing</a> ·
  <a href="../DECLAUDE.md">Policy</a>
</p>

<p align="center">
  <a href="../README.md">Chinese version</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/stage-prototype-6f8f77?style=flat-square" alt="Stage: usable prototype" />
  <img src="https://img.shields.io/badge/Tauri-2-orange?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/Rust-1.92+-dea584?style=flat-square" alt="Rust 1.92+" />
  <img src="https://img.shields.io/badge/SolidJS-1.9-blue?style=flat-square" alt="SolidJS 1.9" />
  <img src="https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-6f8f77?style=flat-square" alt="License: MIT OR Apache-2.0" />
</p>

> Current status: **usable prototype**. No installer has been released yet, and the UI and internal
> formats may change. Browser mode uses in-memory sample data; real files and Git operations work
> only in the desktop build.

> [!IMPORTANT]
> This project enforces the mandatory [DECLAUDE.md](../DECLAUDE.md) policy: the use of Claude,
> Claude Code, or any Anthropic model, product, or agent in any contribution is strictly prohibited.
> Read it before contributing.

> [!IMPORTANT]
> **Installation (Windows)**
>
> 1. Run the `.exe` installer.
> 2. Choose an install location (the default is on drive C, but you can pick another drive).
> 3. Follow the wizard to choose a location, confirm file associations, and finish with "Run Talc".
>
> **Windows says "Unknown publisher / Your PC was protected"?**
>
> Click "More info" → "Run anyway". The project is fully open source and can be audited; this is a
> false positive.
>
> **Blocked by antivirus (Huorong, Kaspersky, etc.)?**
>
> Also a false positive — add it to the trusted list.
>
> **Why is it blocked?** Talc is an early-stage open-source project maintained by an individual
> developer, with no plan to purchase a code-signing certificate. Unsigned installers are marked
> "Unknown publisher" by Windows SmartScreen and are more likely to be flagged by antivirus
> heuristics. This does not mean the program is malicious.

<p align="center">
  <img src="assets/feature-grid.svg#gh-light-mode-only" alt="Talc feature cards: blog, notes, simple, three views, property forms, site and publishing, math/diagram/whiteboard, export, themes and immersion" width="100%" />
  <img src="assets/feature-grid-dark.svg#gh-dark-mode-only" alt="Talc feature cards: blog, notes, simple, three views, property forms, site and publishing, math/diagram/whiteboard, export, themes and immersion" width="100%" />
</p>

## How it compares

| Common choice                      | Strength                                  | Limitation / Talc's approach                                                                                                                            |
| ---------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typora, iA Writer, etc.            | Pleasant typesetting for single documents | No Git, front-matter, or publishing in the repository. Talc writes in a real repo, with changes, site, and publish checks alongside.                    |
| Obsidian, Logseq, etc.             | Strong wikilinks, graph, plugin ecosystem | Weak blog publishing and site config. Talc opens ordinary Markdown folders, imports Obsidian config read-only, and manages blog sites.                  |
| VS Code + Markdown extensions      | Free and extensible                       | Preview, properties, Git, and publishing require plugins. Talc builds them in.                                                                          |
| Notion, Yuque, etc.                | Easy collaboration and hosting            | Data lives in the cloud and formats are platform-bound. Talc edits only local files, with no database or proprietary syntax.                            |
| Hexo, Hugo, VitePress + any editor | Mature build and publishing               | Writing, images, themes, and config bounce between terminal and editor. Talc puts them in one window, with unchanged repo structure and build commands. |

## Three modes

Each mode has its own tabs, pane layout, tool panels, status bar, and shortcuts. Switching modes
preserves each mode's buffers, cursor, and undo stack. Each mode supports up to four panes, and tabs
can be dragged to split or move into another pane.

| Mode       | Purpose                                | Interface                                                                                                                                                               |
| ---------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blog**   | Write articles and pages, then publish | Article library (draft / published / page / repo files), article search, outline, Git changes, site console, pre-publish checks; preview on the right in source mode    |
| **Notes**  | Long-term notes with wikilinks         | File tree, search & replace, tags, bookmarks, backlinks / outgoing links / outline / properties sidebar, graph, daily notes, templates, history, trash, command palette |
| **Simple** | Open a file, write, and leave          | No sidebar or tool panels — just the title bar and editor; enter from "New blank document" on the launcher                                                              |

## Features

### Editing

- Source, hybrid, and WYSIWYG views share one editor; switching does not rewrite the file or lose the
  undo stack. Source mode has line numbers, syntax highlighting, and a minimap; WYSIWYG has a format
  bar and a `/` menu.
- Front-matter is edited through a form; on write-back only changed fields are touched, preserving
  comments, key order, and quoting.
- Tables are editable directly: cell navigation, add/remove rows and columns, alignment, and export
  to `.xlsx`.
- Supports GitHub callouts (Note / Tip / Important / Warning / Caution), VitePress containers
  (`::: tip`, `::: warning`, etc.), footnotes, task lists, `[[wikilinks]]`, `![[embeds]]`, and `@`
  mentions. Images can be pasted or inserted, copied into the attachments directory, edited, have
  references removed, or be moved to the trash.
- In WYSIWYG mode, copying can produce Markdown, plain text, or rich text (Word-compatible); rich
  text preserves headings, lists, tables, code, and callout formatting.
- Math: inline `$x$` and block `$$`, rendered by KaTeX, editable through the MathLive panel or LaTeX
  source. Diagrams: Mermaid supports flowcharts, sequence, class, state, Gantt, and pie charts, with
  form and source editors. Whiteboard: draw rectangles, ellipses, arrows, and text inside a `canvas`
  code block. All three extensions are per-mode flags and loaded on demand.
- When another program modifies a file, you are notified and can compare the diff, load the disk
  version, or keep your local changes.

### Blog and site

- The article library separates drafts, published articles, pages, and repository files; article
  search supports front-matter filters such as `date:2026`, `draft:true`, `kind:page`, and `-`
  exclusion.
- Recognizes Hugo, Hexo, VitePress, VuePress, Docusaurus, and Astro, and infers a plain folder from
  its Markdown layout. Creating a new blog generates a minimal runnable skeleton.
- The site console includes: a config form (with hints and risk notes), config file and data table
  editing, theme management (switch, delete, update), the GitHub theme market (sorted by stars,
  `git clone` install with progress and cancel), a dev server (install dependencies, start/stop,
  logs, in-app preview), and site checks (directory conflicts, undeclared authors / tags /
  taxonomies, unknown schema fields, dead sidebar links).
- Pre-publish checks: missing images, broken links, unclosed code blocks, missing front-matter or
  required fields, and leftover TODO markers.
- Export to Markdown, HTML, Word, and PDF. HTML can use a theme and embed images; Word and PDF
  support paper size, margins, page numbers, table of contents, zoom, line height, image width,
  syntax highlighting, and more. PDF uses the system Chromium (Edge / Chrome) for printing. Output
  is written next to the source file by default.

### Git

- Changes panel: stage, unstage, discard, side-by-side or unified diff, generate a commit message,
  commit, and commit & push.
- History and branches: commit history with per-file diffs, create and switch branches, fetch from
  remote, merge into the current branch, and on conflict keep ours or theirs or abort the merge.
- The editor shows additions and deletions for the current line relative to the baseline. Reads go
  through libgit2 with `.git/HEAD` caching; writes and network operations use the system `git`.

### Notes

- Local index: search, backlinks, outgoing links, tags, outline, wikilink completion, graph, and
  rename propagation all query one in-memory index that can be rebuilt at any time.
- Search supports `tag:#project`, `path:journal/`, `file:2026`, `section:heading`, `line:42`,
  `task:todo`, `"exact phrase"`, and `-exclude`, with replace-all.
- The sidebar shows backlinks, outgoing links, outline, and properties; tags expand hierarchically;
  bookmarks, recent files, and random notes (skipping archive directories) are supported.
- The graph has global and local views, title and tag filters, toggles for isolated nodes and
  unresolved links; layout is computed in a Worker and supports zoom, pan, dragging to pin nodes,
  and double-click to focus.
- Daily notes: configurable directory, filename format, and template, with today / yesterday /
  tomorrow. Templates support `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}`, with built-in
  blank, meeting, reading-notes, and weekly-plan presets.
- History: a snapshot is kept before every save, at most 20 copies per file, retained 7 days, with
  a 15-second minimum interval; snapshots can be previewed and restored into the buffer.
- Trash: deletions go to `.talc/trash` first and can be previewed, restored, permanently deleted, or
  emptied. Opening a folder with `.obsidian` reads daily-note, template, and attachment settings
  read-only.

### Desktop experience

- Launcher: recent workspaces and pinned favorites with draggable card layout (continue writing,
  new, open, favorite, calendar, clock), search, and a minimal layout.
- Appearance: dark, light, and sepia themes; eight preset accent palettes (plus custom and
  follow-system); three font sizes and text widths; compact and standard density.
- Immersive writing (`F11`): native fullscreen, with per-item choices for keeping the top bar, mode
  switcher, sidebar, status bar, format bar, and exit button; at most two panes in immersive mode.
- All shortcuts can be rebound, cleared, or reset in Settings, with conflict detection. The UI
  supports Simplified Chinese and English; on Windows you can register `.md` file association so a
  single instance opens files by double-click.

## Keyboard shortcuts

Every command can be remapped in **Settings → Shortcuts**.

| Combo                         | Blog / Simple              | Notes                      |
| ----------------------------- | -------------------------- | -------------------------- |
| `Ctrl+S`                      | Save                       | Save                       |
| `Ctrl+N`                      | New                        | New note                   |
| `Ctrl+O`                      | Open file                  | Quick switch               |
| `Ctrl+K` / `Ctrl+P`           | Sidebar search (blog only) | Command palette            |
| `Ctrl+Shift+F`                | Global search (blog only)  | Global search              |
| `Ctrl+E`                      | WYSIWYG / hybrid / source  | WYSIWYG / hybrid / source  |
| `Ctrl+Shift+B`                | Show / hide sidebar (blog) | Show / hide left sidebar   |
| `Ctrl+Alt+P`                  | Show / hide source preview | Show / hide source preview |
| `Ctrl+Shift+T`                | Switch theme               | Switch theme               |
| `F11`                         | Immersive writing          | Immersive writing          |
| `Ctrl+Shift+E`                | Export current file        | Export current file        |
| `Ctrl+Shift+H`                | Back to launcher           | Back to launcher           |
| `Ctrl+,`                      | Settings                   | Settings                   |
| `Ctrl+W`                      | Close current tab          | Close current tab          |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab        | Next / previous tab        |
| `Ctrl+\` / `Ctrl+Shift+\`     | Split right / down         | Split right / down         |
| `Ctrl+Shift+W`                | Close current pane         | Close current pane         |
| `Ctrl+Z` / `Ctrl+Shift+Z`     | Undo / redo                | Undo / redo                |
| `Esc`                         | Dismiss overlay / exit     | Dismiss overlay / exit     |

Editor formatting shortcuts: `Ctrl+B` bold, `Ctrl+I` italic, `Ctrl+Shift+X` strikethrough,
`` Ctrl+` `` inline code, `Ctrl+Shift+K` link, `Ctrl+Alt+1/2/3` headings 1–3, `Ctrl+Alt+Q` quote,
`Ctrl+Shift+7/8/9` ordered / unordered / task list, `Ctrl+Alt+C` code block.

Notes mode also has: `Ctrl+Alt+←/→` back / forward, `Ctrl+Alt+D` today's daily note,
`Ctrl+Shift+L` backlinks panel, `Ctrl+Alt+B` bookmark current note, `Ctrl+Alt+R` random note,
`Ctrl+Alt+G` global graph, `Ctrl+Alt+H` history, `F1` help.

## Architecture

Tauri 2 desktop shell; front end SolidJS + TypeScript (strict) + Vite + CodeMirror 6; Markdown via
markdown-it, math via KaTeX + MathLive, diagrams via Mermaid, syntax highlighting via highlight.js.
Business logic lives in 12 crates in the Rust workspace; the command layer only validates arguments
and forwards:

- `talc-core` / `talc-md` / `talc-watch` / `talc-assoc` / `talc-open`: error codes and path helpers,
  front-matter text patching, 300 ms debounced file watching, Windows `.md` association, opening
  files from Explorer.
- `talc-vault` / `talc-index` / `talc-git`: file read/write, trash, attachments and history
  snapshots; notes index, search & replace, wikilinks and graph; libgit2 reads and system-git writes,
  branches and merges.
- `talc-site` / `talc-dev` / `talc-job` / `talc-converter`: six static-site profiles and the site
  console, dev server process and preview proxy, background job progress and cancellation,
  HTML / DOCX / XLSX / PDF export.
- Cross-process calls are centralized in `src/ipc/`; structs are generated from Rust with `ts-rs`,
  and error codes generate the front-end code table from `talc-core::codes`.
- Per-keystroke work (editing, decorations, cursor, word count) stays in TypeScript; I/O, processes,
  directory traversal, Git, search, and the article library stay in Rust.
- Startup loads only the shell and launcher; the editor, modes, and panels load on demand and are
  prefetched while idle.
- Check commands cover types, lint, format, error codes, binding drift, line counts, styles, i18n,
  and startup bundle size; Rust has 370+ unit tests (`pnpm test:rust`), and the front end has 50 test
  files / 429 tests (`pnpm test`).

## Getting started

No installer has been released yet; clone the repository and run locally:

```bash
pnpm install
pnpm dev          # browser demo (in-memory sample data), http://localhost:5183
pnpm tauri dev    # desktop app (real files, Git, site, export)
pnpm tauri build  # builds three installers: MSI + NSIS (bundle/) + HTML wizard (bundle/installer/)
```

You need Node.js ≥ 20, pnpm 12 (matching `packageManager`), Rust ≥ 1.92 (`rust-version` in
`Cargo.toml`), and the platform dependencies for Tauri 2 (WebView2 and the MSVC toolchain on
Windows).

```bash
pnpm check         # typecheck + lint + format + IPC / line / error-code / style / i18n checks
pnpm test          # front-end Vitest
pnpm test:rust     # cargo test --workspace --exclude talc
cargo test -p talc # app shell tests (run pnpm build first; embeds dist/)
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
```

Browser mode is for UI development; real file I/O, Git, the site console, export, and file
association are desktop-only. See [CONTRIBUTING.md](../CONTRIBUTING.md) and
[AGENTS.md](../AGENTS.md) for further conventions.

## Current limitations

- Usable prototype; no installer released yet, and the UI and internal formats may change.
- No cloud sync, accounts, or collaboration; no mobile app.
- The site dev server requires Node, a package manager, or Hugo installed locally; the theme market
  requires network access and `git`.
- PDF export requires a Chromium-based browser (Edge / Chrome) installed on the system.
- `.md` file association is currently Windows-only; Obsidian vault import reads directory and
  template / attachment settings only, and does not parse plugins or proprietary syntax.

## License

MIT OR Apache-2.0 © [leipishu](https://github.com/leipishu)
