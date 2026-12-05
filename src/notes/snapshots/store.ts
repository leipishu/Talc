import { createSignal } from "solid-js";

/** 正在查看历史版本的笔记（绝对路径）。null = 弹窗关着。
 *
 *  用信号而不是塞进 workspace：这是一个"看一眼就走"的浮层，
 *  没有需要随会话恢复的状态。 */

export const [snapshotPath, setSnapshotPath] = createSignal<string | null>(null);

export function openSnapshots(path: string): void {
  setSnapshotPath(path);
}

export function closeSnapshots(): void {
  setSnapshotPath(null);
}
