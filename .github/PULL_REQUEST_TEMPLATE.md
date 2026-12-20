## Related issue

<!-- E.g. Closes #12. If there is no matching issue, state the motivation below. -->

## What changed

-

## Motivation and trade-offs

<!-- Explain why this approach was taken, and alternatives considered but not adopted. -->

## Impact

- [ ] Session isolation across the three modes (blog / notes / simple) is preserved
- [ ] The `src/ipc` call boundary and error-code semantics are unchanged
- [ ] User-visible copy goes through `t()` and both dictionaries are in sync
- [ ] No new dependency; if one was added, its purpose and license are stated and `NOTICE.md` updated

## Verification

- [ ] `pnpm check`
- [ ] `pnpm test`
- [ ] `cargo fmt --all -- --check`
- [ ] `cargo clippy --workspace --all-targets -- -D warnings`
- [ ] `pnpm test:rust` (crate tests)
- [ ] `cargo test -p talc` when changing the app shell (run `pnpm build` first)
- [ ] Affected modes and views verified manually in the desktop build

## Commit message

Commits follow Conventional Commits: scope is required and names a module; headers are at most 72
characters, e.g. `feat(editor): table widget supports Tab navigation`.
