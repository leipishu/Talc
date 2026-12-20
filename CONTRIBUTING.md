# Contributing

Thanks for improving Talc. The README is for users and only describes what Talc can do; this file
collects everything needed for development and maintenance. Architectural conventions and AI-agent
conventions live in [AGENTS.md](AGENTS.md); licensing is covered by [LICENSE](LICENSE) and
[NOTICE.md](NOTICE.md).

**Do not open a public Issue for a security vulnerability** — follow the private reporting process
in [SECURITY.md](SECURITY.md), which also documents the security boundary, known trade-offs, and
dependency gates.

**Mandatory policy:** [DECLAUDE.md](DECLAUDE.md) is a project-wide, non-negotiable policy that
supersedes this file. It strictly prohibits the use of Claude, Claude Code, and any Anthropic model,
product, or agent in any contribution. Read and comply with it before submitting anything.

## Development environment

| Requirement | Version                                                                  |
| ----------- | ------------------------------------------------------------------------ |
| Node.js     | ≥ 20 (CI uses 22)                                                        |
| pnpm        | 12, matching `packageManager` in `package.json`                          |
| Rust        | stable, ≥ 1.92 (see `Cargo.toml`; includes rustfmt / clippy)             |
| Desktop     | Tauri 2 native dependencies (WebView2 and the MSVC toolchain on Windows) |

First-time setup:

```bash
pnpm install
```

## Everyday commands

```bash
pnpm dev            # browser dev, http://localhost:5183, in-memory sample data
pnpm tauri dev      # desktop dev, Rust side and real file/Git operations
pnpm typecheck      # TypeScript type check
pnpm lint           # ESLint
pnpm format         # Prettier write
pnpm format:check   # Prettier check
pnpm check          # typecheck + lint + format:check + IPC / line / error-code / style / i18n checks
pnpm test           # Vitest unit tests
pnpm build          # typecheck + front-end build, output in dist/
pnpm tauri          # Tauri CLI passthrough
```

Rust side:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
pnpm test:rust                  # cargo test --workspace --exclude talc
cargo test -p talc              # app shell tests; requires pnpm build first (embeds dist/)

# performance smoke for a 10,000-note fixture (ignored in normal CI)
cargo test -p talc-index --release -- --ignored --nocapture
```

Debug URL parameters (useful in browser dev): `?route=blog|notes|simple`, `?theme=dark|light|sepia`,
`?lang=zh-CN|en-US`; the desktop build also accepts `?vault=<path>` to mount a real vault directly.

## Where the code lives

UI logic and anything reached on every keystroke live in `src/`; files, processes, and batch scans
live in `src-tauri/crates/`; `src/ipc/` is the only call boundary between the two. Never call
`invoke` directly in a component. A new command needs a typed wrapper, a Rust command, and handler
registration at the same time. The three modes (blog / notes / simple) each hold their own session
state and must restore exactly when switched back to. Before adding global state, confirm it truly
needs to be shared across modes. User-visible copy comes from `t("key")`; add the key to
`zh-CN.json` first, then mirror it in `en-US.json`.

```text
src/
├── app/         app assembly, global state, shortcuts
│   └── modes/   mode registry, sessions, context (three modes share no state)
├── notes/       notes mode: independent shell, layout tree, panels, index queries, command palette
├── ui/          shell and panels
│   ├── shell/   title bar, toolbar, sidebar frames, mode menus
│   ├── blog/    blog mode: article library, front-matter header, site, status bar
│   └── simple/  simple mode
├── editor/      CodeMirror 6 integration, live-preview decorations, themes
│   └── copy/    selection-to-clipboard conversion and copy/cut capture
├── preview/     Markdown rendering and preview container
├── ipc/         typed boundary with Rust (single exit)
├── doc/         front-matter parsing and patching
├── i18n/        bilingual dictionaries and t()
└── styles/      design tokens and styles
src-tauri/
├── src/         Tauri command layer (validation and forwarding only)
└── crates/
    ├── talc-core       structured errors, path normalization
    ├── talc-md         front-matter patching, Markdown rendering
    ├── talc-vault      file tree, safe text read/write
    ├── talc-site       site detection, article library, config, dev server, theme market
    ├── talc-git        Git status, commits, push
    ├── talc-index      notes index: parsing, link resolution, queries, rename propagation, graph
    ├── talc-watch      vault-level file watching (300 ms debounce)
    ├── talc-job        cancellable background commands and progress events
    ├── talc-dev        site dev server and local proxy
    ├── talc-assoc      .md file association (Windows only)
    ├── talc-converter  HTML / DOCX / XLSX / PDF export
    └── talc-open       opening files from the OS file manager
docs/adr/           architecture decision records
```

The full directory responsibilities and non-negotiable constraints are in [AGENTS.md](AGENTS.md);
when code and configuration conflict, the code wins.

## Pre-commit checklist

1. `pnpm check` passes.
2. `cargo fmt --all -- --check` and `cargo clippy --workspace --all-targets -- -D warnings` pass.
3. For crate changes, run the corresponding `cargo test -p <crate>`; for front-end changes, run
   `pnpm test` and manually verify the affected modes and views.
4. For a new dependency, confirm its license is MIT / Apache-2.0 / BSD / ISC, explain its purpose in
   the PR, and update [NOTICE.md](NOTICE.md).
5. Do not commit `node_modules/`, `dist/`, `target/`, or local logs.
6. TS files ≤ 300 lines, Rust files ≤ 400 lines (one allowlisted exception in
   `tools/line-budget.json`); functions ≤ 60 lines, nesting ≤ 4 levels. The ratchet only allows
   allowlisted Rust files to shrink.

lefthook checks staged-file formatting and runs typecheck in `pre-commit`, and runs commitlint in
`commit-msg`.

## Performance

Budgets come from RFC-0007 §5.9 and are measured nightly by `.github/workflows/bench.yml`; PRs do
not run benchmarks, but the following constraints are checked during review.

| Metric                        | Budget         | Measurement                        |
| ----------------------------- | -------------- | ---------------------------------- |
| Initial index of 10,000 notes | ≤ 3s           | `pnpm bench`                       |
| Single-file incremental index | ≤ 30ms         | `pnpm bench`                       |
| Full-text search over 10,000  | ≤ 80ms         | `pnpm bench`                       |
| Index memory (10,000 notes)   | ≤ 80MB (Linux) | `memoryMb` in `pnpm bench`         |
| Enter notes (shell mount)     | ≤ 100ms        | `pnpm bench:ui`                    |
| Cold-open a note              | ≤ 120ms        | `pnpm bench:ui`                    |
| Tab switch (cache hit)        | ≤ 30ms         | `pnpm bench:ui`                    |
| Keystroke to state update     | ≤ 8ms (median) | `pnpm bench:ui`, p95 also reported |
| Startup to first input        | ≤ 800ms        | `pnpm bench:ui`                    |

Run benchmarks locally:

```bash
pnpm bench                       # generate/reuse fixture, print measurements, write .perf/latest.json
pnpm bench:enforce               # exit 1 when over budget (same as the nightly job)
pnpm bench --baseline .perf/baseline.json --enforce
pnpm bench --update-baseline     # write local results as baseline; >20% growth fails later
```

Front-end bundle size: `pnpm build && pnpm bench:bundle`. It measures two numbers — the
`NotesApp-*.js` chunk itself (35 KB entry budget) and its static import closure (a ratchet, baseline
in `tools/bundle-baseline.json`, currently ~154 KB, >5% growth fails). The closure is mostly the
editor and preview; splitting them is the next step toward a smaller startup bundle. Before an
intentional increase, run `pnpm bench:bundle --update-baseline` locally and commit the baseline.

The fixture defaults to 10,000 notes with a fixed random seed, stored in `.perf/fixture`
(gitignored) and reused on subsequent runs. The nightly job allows 20% over budget before failing
and prints the delta against the previous report as a reference (not part of the failure decision);
memory is only readable on Linux and shows `—` on other platforms.

Front-end smoke benchmark (headless Chrome against a production preview):

```bash
pnpm build
pnpm preview --port 5183 --strictPort
pnpm bench:ui --enforce
```

It reads `talcPerf` from the page — startup, entering notes, cold open, tab switch, and keystroke to
state update — and checks each against the table. Locally `--enforce` applies absolute budgets; the
nightly job only collects trends and prints the delta, since absolute timings on a shared runner
are not the target machine (startup can differ by several times).

Front-end instrumentation is active only in development builds, with `?profile=1`, or with
`localStorage.talc.perf=1`:

```ts
import { mark, measure, spanAsync } from "../perf/marks";

mark("notes:route");
measure("notes:mount", "notes:route");
await spanAsync("notes:index-open", () => api.openIndex(root));
```

Running `talcPerf.report()` in the console lists the latest records and long-task statistics in
descending order of duration.

Rules for writing code:

1. No per-keystroke IPC; one round trip per interaction across processes.
2. Heavy components must be loaded on demand and prefetched while idle, never in the startup bundle
   (see ADR-0012).
3. Lists over 200 rows must use virtual scrolling.
4. Panel open/close uses `transform/width` plus `contain: layout paint`, never a full-tree reflow.
5. Switching tabs only calls `setState` — never rebuild `EditorView`.
6. Per-frame callbacks are coalesced into `requestAnimationFrame`; `ResizeObserver` must not change
   layout directly.

## Site preview configuration

The design of preview resolution is in [ADR-0005](docs/adr/0005-preview-resolver.md): borrow the
real page's container and stylesheet first, then degrade step by step. The current implementation
uses built-in typesetting; the site console's **Preview** tab runs the site's own dev server through
the local proxy (`src/ui/blog/DevPreview.tsx`), while borrowing a real page's container and
stylesheet is not implemented.

A custom site needs only a config file — no code change:

```json
{
  "base": "dist",
  "page": "dist/index.html",
  "container": ".prose",
  "css": ["dist/assets"]
}
```

The **Site** console shows which resolution level was used, which page and stylesheets were
borrowed, and why it degraded; **Write config** saves the current detection result to a file for
the user to edit.

## Notes index implementation

Notes search, backlinks, outgoing links, tags, outline, and wikilink completion all use the same
in-memory index in `talc-index`; do not write another whole-vault traversal. The index is a
**cache**, not the truth; on any mismatch the disk wins.

- Opening a vault reads `.talc/index/index.v1` (JSON with a version and vault-root fingerprint); a
  mismatch triggers a full rebuild.
- When the vault is inside a Git repository, `.talc/` is added to the repository's local exclude
  list (`.git/info/exclude`, never the tracked `.gitignore`) on open; already-ignored paths are left
  alone.
- `talc-watch` watches changes inside the vault and applies batched incremental updates after 300
  ms of quiet.
- Every 30 seconds an mtime reconciliation picks up changes missed by watching (`git checkout`,
  network drives).
- A corrupt or missing index does not affect note content: the worst case is a one-second rebuild
  when reopening the vault.

Measured (release, 10,000 notes × ~30 lines): initial index 0.96s, single-file incremental 0.6ms,
full-text query 48ms. Budgets and degradation order are in `docs/rfc/0007` §5.9.

## Startup path

The window is hidden by default and woken only after the front end has drawn the first screen.
"Startup" therefore means **process start to first visible screen**, in two segments, of which only
the second is under the app's control:

| Segment                     | Production | Dev    | Notes                                            |
| --------------------------- | ---------- | ------ | ------------------------------------------------ |
| Process → WebView2 ready    | ~300ms     | ~300ms | Runtime initialization, cannot be changed        |
| Page → first screen visible | ~140ms     | ~220ms | Entry eval 40/100ms + first layout ~70ms + paint |

Measurement (front end only, no desktop shell):

```bash
pnpm dev                                    # development mode
node tools/boot-bench.mjs --url http://localhost:5183/
pnpm build && npx vite preview --port 5184  # production build
node tools/boot-bench.mjs --url http://localhost:5184/ --enforce
```

The baseline is in `tools/boot-baseline.json`; over 10% counts as a regression (the first round is a
warm-up and excluded from the median). The CI `web` job runs it once and **hard-checks request count
and byte count**; timings swing by 2× on shared runners, so add `--enforce-timing` locally to check
the time gate.

Three structural constraints:

- **Wait for the first-screen chunks before showing.** The launcher, notes shell, and workspace are
  all on-demand chunks; `firstScreen()` waits for them before waking the window — otherwise the user
  sees an empty canvas first and the cards pop in later. The launcher stays a separate chunk rather
  than being merged into the entry: merging would make every mode's static closure carry its module
  dependencies.
- **Before the first screen, only draw pixels.** Shortcuts, lifecycle effects, context menus, and
  tooltips live in `ShellRuntime`, installed by `main.tsx` after the window is shown
  (`src/app/boot.ts`).
- **Prefetch without queuing.** After the first frame, three parallel fetches pull the editor and
  panels; failure is harmless.

## Commits and branches

- Conventional Commits, **scope required**, header ≤ 72 characters:

  ```text
  feat(editor): table widget supports Tab navigation
  fix(preview): fix scroll sync looping at folded blocks
  perf(doc): minimal splice for front-matter write-back
  ```

- Trunk is `main` and stays releasable. Work branches use `feat/<scope>-<slug>`, `fix/`,
  `refactor/`, `docs/`; keep them short-lived and merge with squash.
- The PR should state motivation, verification, and whether it affects the three modes or the
  cross-process boundary. CI runs front-end checks and build, Rust format / clippy / unit tests,
  and commitlint.

## Issues and labels

Pick the matching template when filing an issue: bug, feature request, improvement/maintenance, or
question. Templates apply a type label and `待分类 | triage`. Labels use the "中文 | English" naming
convention with English descriptions, classified along five axes: type, status, priority, module,
and contribution; follow the same format for new labels.

Closed issues are finalized by `.github/workflows/issue-labels.yml` (logic in
`.github/scripts/issue-labels.cjs`), which applies a closing label by reason:

- Completed → `已完成 | done`
- Not planned → `不计划 | wontfix`
- Duplicate → `重复 | duplicate`
- If `无效 | invalid` was applied manually before closing, it wins and no other label is added

All status labels (triage / confirmed / in progress / blocked / in review / done) and priority
labels are removed; type, module, and contribution labels are kept. Reopening removes the closing
label and restores `已确认 | confirmed` if no status label remains. Update the script's constants
when renaming labels or adding levels.

## Documentation

Architecture decisions live in `docs/adr/`, exploratory proposals in `docs/rfc/`, with numbering
continuing the existing sequence. Documentation describes intent; code is the current fact. When
the two conflict, the code wins and the documentation should be corrected.

## Refactoring

The project once attempted a GPUI rewrite, but the result was unsatisfactory given UI complexity
and limited effort. Until that entry is removed, do not submit PRs about application-framework
rewrites (they will be closed immediately).

## License

Talc is dual-licensed under MIT / Apache-2.0; you may choose either. Unless you explicitly state
otherwise, contributing means agreeing that your contribution is released under the same dual
license. Third-party components and distribution obligations are in [NOTICE.md](NOTICE.md).
