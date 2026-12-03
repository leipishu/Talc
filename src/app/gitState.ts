import { createEffect, createRoot, createSignal, on } from "solid-js";
import { gitStatus, isDesktop, type RepoStatus } from "../ipc";
import { sessions } from "./modes/state";
import { gitRev } from "./store";

/** 仓库状态只取一次，谁要谁读。
 *
 *  以前侧栏脚注、文章库各挂一个 resource，每次存盘都各起一次 `git status`，
 *  加上变更面板的 snapshot，一次保存要跑三遍同样的活。现在合成一个信号：
 *  一次请求、一次 IPC，三处共享；连按保存也只补跑最后一轮。 */

const [status, setStatus] = createSignal<RepoStatus | null>(null);
const [ready, setReady] = createSignal(false);

let target: string | null = null;
let inFlight: Promise<void> | null = null;
let queued = false;
let timer: number | undefined;

export function gitStatusOf(): RepoStatus | null {
  return status();
}

export function gitStatusReady(): boolean {
  return ready();
}

/** 取一次状态。root 变了立刻清空旧值，避免上一个仓库的分支名串台。 */
export async function refreshGitStatus(): Promise<void> {
  window.clearTimeout(timer);
  const root = sessions.blog.root;
  if (root !== target) {
    target = root;
    setStatus(null);
    setReady(false);
  }
  if (!isDesktop || !root) {
    setStatus(null);
    setReady(true);
    return;
  }
  if (inFlight) {
    queued = true;
    return inFlight;
  }

  inFlight = (async () => {
    try {
      setStatus(await gitStatus(root));
    } catch {
      setStatus(null);
    } finally {
      setReady(true);
      inFlight = null;
      if (queued) {
        queued = false;
        void refreshGitStatus();
      }
    }
  })();
  return inFlight;
}

/** 存盘、提交、切分支之后都会 bump gitRev。攒 80ms：连按几次保存只算一次。 */
createRoot(() => {
  createEffect(
    on(
      () => [sessions.blog.root, gitRev()] as const,
      () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void refreshGitStatus(), 80);
      },
    ),
  );
});
