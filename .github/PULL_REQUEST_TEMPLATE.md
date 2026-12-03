## 关联 Issue

<!-- 例如：Closes #12。没有对应 Issue 时，在下方写明动机。 -->

## 变更内容

-

## 动机与取舍

<!-- 说明为什么这样做，以及考虑过但没有采用的方案。 -->

## 影响范围

- [ ] 不破坏三种模式的会话隔离（blog / notes / simple）
- [ ] 不改变 `src/ipc` 的调用边界或错误码语义
- [ ] 用户可见文案已走 `t()`，中英文典同步
- [ ] 未新增依赖；若新增，已说明用途与许可，并更新 `NOTICE.md`

## 验证

- [ ] `pnpm check`
- [ ] `cargo fmt --all -- --check`
- [ ] `cargo clippy --workspace --all-targets -- -D warnings`
- [ ] `cargo test -p talc-core -p talc-md -p talc-vault -p talc-site`
- [ ] 改动 `talc-git` 时另跑 `cargo test -p talc-git`
- [ ] 已在桌面版手动验证受影响的模式与视图

## 提交信息

提交遵循 Conventional Commits：scope 必填且取模块名，header 不超过 72 字符，
例如 `feat(editor): 表格 Widget 支持 Tab 导航`。
