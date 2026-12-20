# Security Policy

Talc is a local-first Markdown editor: it reads and writes the repositories you point it at, calls
the local Git, and can push files to a remote. Its security boundary is therefore wider than that
of "a web page". This document covers three things — **how to report a vulnerability, what counts
as one, and what constraints keep the boundary intact**.

## Supported versions

Talc is currently a **usable prototype** (`version = "0.1.0"` in `Cargo.toml` and `package.json`).
There is no released branch and no old-version maintenance.

| Version         | Security fixes accepted?     |
| --------------- | ---------------------------- |
| `main`          | Yes                          |
| Earlier commits | No — upgrade to `main` first |

Security fixes land only on `main`. If you reproduce an issue on an older commit, first confirm it
still exists on `main`.

## Reporting a vulnerability

**Please do not open a public Issue.** Use GitHub's private vulnerability report:

<https://github.com/leipishu/Talc/security/advisories/new>

(Repository Security tab → Report a vulnerability. Only maintainers can see the content; it is
disclosed after a fix is released, as you prefer.)

Non-sensitive matters — documentation errors, hardening suggestions, dependency-license questions —
are better suited to a normal Issue.

Please include as much of the following as possible in a report:

- The affected commit (`git rev-parse HEAD`) and operating system; desktop build or browser mode
  (`pnpm dev`).
- Steps to reproduce, ideally with a minimal repository layout or a triggering `.md`.
- Impact: what can be read, written, or executed, and whether a user action is required first
  (opening a certain file, clicking a link, importing a vault).
- A suggested fix if you have one; not required.

## What to expect

| Stage              | Commitment                                                                |
| ------------------ | ------------------------------------------------------------------------- |
| First response     | Within 5 business days                                                    |
| Triage and impact  | Conclusion within 30 days (whether to fix, scope, rough timing)           |
| Fix and disclosure | Note sent when the fix lands on `main`; timeline confirmed with you first |

The maintainer is an individual, not a security team. The times above are best-effort commitments,
not an SLA; if they slip, follow up in the private report.

## What counts as a vulnerability

There are four trust layers. Bypassing any of them counts:

1. **File system.** Only the vault explicitly opened by the user may be touched. `..` in paths,
   symlinks, Windows short names and UNC paths, and attachment writes must not let reads or writes
   escape the vault; the trash and snapshots (`.talc/snapshots`) must not become an out-of-bounds
   write channel either.
2. **Processes and protocols.** `open_external` allows only `http://`, `https://`, and `mailto:`.
   Being able to launch arbitrary processes through it (`file:`, `javascript:`, `ms-msdt:`, etc.)
   is a vulnerability.
3. **Rendering.** Markdown content must never become executable script: the renderer disables raw
   HTML and `script-src` in CSP is `'self'`. If `![]()`, links, math, or diagrams can inject script,
   read local files, or send data outside `connect-src`, that is a vulnerability.
4. **IPC and errors.** The front end has a single exit in `src/ipc/`, and the Rust command layer
   validates arguments. Bypassing validation to write arbitrary paths, or exposing internal paths
   or stack traces from `detail` to the user, is a problem.

Supply chain counts too: poisoned dependencies, replaced build artifacts, and installer registry
writes beyond their scope are all in scope for us.

## What does not count as a vulnerability

The following are known trade-offs and will be treated as "known" if reported. If you think one
should change, open an Issue to discuss the design rather than a private report:

- **Rendering remote images.** `img-src` allows `https:`, so remote images in notes are loaded and
  the remote server learns that a note was opened. This is standard Markdown-editor behaviour; do
  not put remote images in notes if you want to avoid it.
- **Local preview port.** `frame-src` allows `http://localhost:*` and `http://127.0.0.1:*` for the
  embedded preview in blog mode; it connects to a dev server you started yourself.
- **Attacks requiring local account privileges.** For example, someone already able to run programs
  as you or modify your vault files. That is outside the app's own boundary.
- **Browser development mode.** `pnpm dev` has no CSP and no real file system; it is a UI
  development environment and is not evaluated as a security boundary. The desktop build
  (`pnpm tauri build`) is the product form.
- **Denial of service.** Opening a deliberately huge file and freezing the UI is a performance
  issue and handled as a normal Issue.

## Implementation constraints that keep the boundary

These are not suggestions but constraints already in effect in the code (details in
[AGENTS.md](AGENTS.md)):

| Constraint                             | Where                                                                                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tauri fs plugin is not enabled         | `src-tauri/capabilities/default.json` grants only `core` and `dialog`                                                                                                                     |
| File I/O only through our own commands | `src-tauri/src/commands/` + `talc-vault`; the front end must not touch the file system directly                                                                                           |
| External-link protocol allowlist       | `open_external` in `src-tauri/src/commands/vault.rs`                                                                                                                                      |
| Rendering does not execute raw HTML    | `html: false` in `src/preview/markdown.ts`                                                                                                                                                |
| CSP tightens scripts, relaxes styles   | `src-tauri/tauri.conf.json`: `script-src 'self'`; `style-src` must stay at `'unsafe-inline'` or runtime-injected editor/diagram styles are silently blocked (see AGENTS.md constraint 15) |
| Errors expose only stable codes        | `talc_core::AppError { code, detail }`, `detail` is not user-facing                                                                                                                       |

Changing any of these configurations requires updating this document at the same time; the PR
template has a matching checklist item.

## Dependencies and supply chain

- **Dependabot** checks npm, Cargo, and GitHub Actions updates **monthly** — see
  [`.github/dependabot.yml`](.github/dependabot.yml). Updates are grouped, with patch and minor
  versions in one PR and majors evaluated separately; security updates are published immediately
  regardless of schedule.
- **License and deny gates** are enforced by `cargo-deny` (`deny.toml`) and `pnpm licenses`, and are
  currently report-only in CI; widening the allowlist requires a rationale in `NOTICE.md`.
- **New direct dependencies** must state their purpose, license, and size impact in the PR. The
  front-end startup has a bundle ratchet (`tools/bundle-baseline.json`), and the back end forbids
  `unsafe_code = "forbid"` violations plus clippy's `unwrap_used` / `panic` denials.

## Disclosure

Once a fix lands on `main`, we will write a security advisory describing the impact and the fix and
credit you as you wish. We will not publish technical details before you agree, and we ask you not to
disclose them publicly before the advisory is released.
