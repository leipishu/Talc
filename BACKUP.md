# 源码备份（Tauri 版本基线）

GPUI 重写（见 `REWRITE.md`）开始前对 Tauri 版本的源码快照。备份只含源码，不含任何构建产物，
`main` 分支保持可用，备份用于对照视觉与行为，以及在需要时回退。

## 备份文件

| 项       | 值                                                                 |
| -------- | ------------------------------------------------------------------ |
| 文件     | `tauri-backup-2026-12-06.tar.gz`                                   |
| 位置     | 仓库根目录之外：`../tauri-backup-2026-12-06.tar.gz`                |
| 绝对路径 | `D:\Kimi\code\tauri-backup-2026-12-06.tar.gz`                      |
| 大小     | 1,154,121 字节（约 1.1 MB）                                        |
| SHA-256  | `FA354275BC4ACBC3FBCF2D4C908D33691C3096AF2036C59B384EBA33FEC2D51C` |
| 归档前缀 | `tauri-backup/`                                                    |
| 生成时间 | 2026-12-06                                                         |

## 基线

| 项       | 值                                                                                             |
| -------- | ---------------------------------------------------------------------------------------------- |
| 分支     | `main`                                                                                         |
| commit   | `ababc28427252ccd84af647b17c99a6aee4b8ddf`                                                     |
| 文件数   | 403（与 `git ls-tree -r --name-only` 一致）                                                    |
| 生成命令 | `git archive --format=tar.gz --prefix=tauri-backup/ -o ../tauri-backup-2026-12-06.tar.gz main` |

## 内容与排除

归档由 `git archive` 生成，只打包该 commit 下被 Git 跟踪的文件，因此下列目录一律不在归档内：

- `target`（Rust 构建目录，含 `src-tauri/target`）
- `dist`（前端构建产物）
- `node_modules`（依赖安装目录）
- `.next`、`.turbo` 等缓存目录
- `.git`（版本库元数据，由分支与 commit 承载）

工作树在打包时为干净状态，没有被跟踪文件之外的手写源码遗漏。

## 校验

```bash
# 归档内不含构建产物（应无输出）
tar -tzf ../tauri-backup-2026-12-06.tar.gz | grep -E '/(target|dist|node_modules|\.next)(/|$)'

# 文件数与 main 一致（应输出 403）
tar -tzf ../tauri-backup-2026-12-06.tar.gz | grep -v '/$' | wc -l
git ls-tree -r --name-only ababc28427252ccd84af647b17c99a6aee4b8ddf | wc -l
```

已实测：解压到临时目录得到 403 个文件，与 `main` 的跟踪文件列表逐项比对无差异；
归档条目 478 = 403 个文件 + 75 个目录条目。

## 恢复

```bash
mkdir tauri-backup && tar -xzf tauri-backup-2026-12-06.tar.gz -C tauri-backup
cd tauri-backup/tauri-backup
pnpm install --frozen-lockfile
cargo build --workspace
```

依赖版本由 `pnpm-lock.yaml` 与 `Cargo.lock` 锁定，恢复后无需联网重新解析版本。

## 说明

- 备份文件不纳入版本库，避免仓库膨胀；此处只记录位置、哈希与恢复方法。
- `main` 分支在重写期间保持 Tauri 版本可发布，备份是额外保险，不是唯一副本。
