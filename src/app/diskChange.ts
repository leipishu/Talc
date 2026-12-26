import { parentOf } from "./paths";
import type { ModeId } from "./modes/types";

/** 磁盘内容变了之后该怎么处理。
 *
 *  三个版本参与比较：磁盘上的 `disk`、编辑器缓冲里的 `text`、我们上次写下的
 *  `saved`。判据的顺序很重要：
 *
 *  1. `disk === text`：磁盘与我们手里的正文一致，清掉脏标记即可。
 *  2. `disk === saved`：磁盘上就是我们上次写下的那一版——**这是自动保存自己的
 *     写盘，不是外部改动**。缓冲区比磁盘新只说明用户又敲了几个字，不该弹冲突条。
 *  3. 两边都改过（`dirty`）：真的冲突，交给用户选。
 *  4. 只有磁盘变了：直接重载。
 *
 *  少了第 2 条，每次自动保存都会弹一次冲突提示，要等下一次写盘才消失。 */
export type DiskVerdict = "same" | "self" | "conflict" | "reload";

export interface DiskSnapshot {
  disk: string;
  text: string;
  saved: string;
  dirty: boolean;
}

export function judgeDisk(input: DiskSnapshot): DiskVerdict {
  if (input.disk === input.text) return "same";
  if (input.disk === input.saved) return "self";
  return input.dirty ? "conflict" : "reload";
}

/** 写盘前的快照根：博客用仓库根，简单模式按文件所在目录（与它的 `.talc` 约定一致）。 */
export function snapshotRootFor(modeId: ModeId, root: string | null, target: string): string {
  const base = modeId === "simple" ? parentOf(target) : (root ?? parentOf(target));
  return base || parentOf(target);
}

export interface WriteGuard {
  root?: string;
  expectedMtime?: number;
  encoding: string;
}

/** 写盘守卫：带上快照根与预期 mtime（磁盘指纹不符时 Rust 侧拒写并报 `file.changed`）。 */
export function writeGuardFor(input: {
  modeId: ModeId;
  root: string | null;
  target: string;
  expectedMtime: number;
  encoding: string;
}): WriteGuard {
  const root = snapshotRootFor(input.modeId, input.root, input.target);
  return {
    ...(root ? { root } : {}),
    expectedMtime: input.expectedMtime,
    encoding: input.encoding || "utf-8",
  };
}
