import { createEffect, createRoot, createSignal, on } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import {
  gitRefs,
  gitRepoInfo,
  gitStatus,
  gitWatch,
  isDesktop,
  type RefSnapshot,
  type RepoInfo,
  type RepoStatus,
} from "../ipc";
import { sessions } from "./modes/state";
import { fsRev, gitRev } from "./store";

/** 博客仓库状态的唯一来源。
 *
 *  侧栏脚注、文章库、Git 面板都读这里的信号，不再各自 `git status`。
 *  刷新由四类事件驱动并合并排队：
 *   - `gitRev`（保存、面板动作）→ 状态 + 引用，80ms 去抖；
 *   - `fsRev`（库文件监听）→ 只取状态，300ms 去抖；
 *   - `git://changed`（`.git` 目录监听）→ 状态 + 引用，并递增 `gen` 让提交图失效；
 *   - 窗口重新获得焦点 → 距上次超过 5 秒时补一次。
 *
 *  `gen` 是给提交图等派生查询用的失效计数：引用一变它就变，缓存键里带上它即可。 */

const [status, setStatus] = createSignal<RepoStatus | null>(null);
const [refs, setRefs] = createSignal<RefSnapshot | null>(null);
const [info, setInfo] = createSignal<RepoInfo | null>(null);
const [ready, setReady] = createSignal(false);
const [gen, setGen] = createSignal(0);

export function gitStatusOf(): RepoStatus | null {
  return status();
}

export function gitRefsOf(): RefSnapshot | null {
  return refs();
}

export function gitInfoOf(): RepoInfo | null {
  return info();
}

export function gitGen(): number {
  return gen();
}

export function gitStatusReady(): boolean {
  return ready();
}

/** 面板动作成功后调用：递增失效计数，提交图与历史据此重新取数。 */
export function invalidateGit(): void {
  setGen((value) => value + 1);
}

interface Job {
  status: boolean;
  refs: boolean;
}

let target: string | null = null;
let pending: Job | null = null;
let running = false;
let timer: number | undefined;
let lastLoaded = 0;

function merge(job: Job): void {
  pending = {
    status: (pending?.status ?? false) || job.status,
    refs: (pending?.refs ?? false) || job.refs,
  };
}

function resetFor(root: string | null): void {
  if (root === target) return;
  target = root;
  setStatus(null);
  setRefs(null);
  setInfo(null);
  setReady(false);
  setGen((value) => value + 1);
}

async function runJob(root: string, job: Job): Promise<void> {
  const wantStatus = job.status || job.refs;
  const tasks: Promise<unknown>[] = [];
  if (job.refs) {
    tasks.push(
      Promise.all([gitRefs(root), gitRepoInfo(root)])
        .then(([nextRefs, nextInfo]) => {
          if (sessions.blog.root !== root) return;
          setRefs(nextRefs);
          setInfo(nextInfo);
        })
        .catch(() => {
          if (sessions.blog.root !== root) return;
          setRefs(null);
          setInfo(null);
        }),
    );
  }
  if (wantStatus) {
    tasks.push(
      gitStatus(root)
        .then((next) => {
          if (sessions.blog.root === root) setStatus(next);
        })
        .catch(() => {
          if (sessions.blog.root === root) setStatus(null);
        }),
    );
  }
  await Promise.all(tasks);
  if (sessions.blog.root === root) {
    setReady(true);
    lastLoaded = Date.now();
    if (job.refs) setGen((value) => value + 1);
  }
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (pending) {
      const root = sessions.blog.root;
      resetFor(root);
      const job = pending;
      pending = null;
      if (!isDesktop || !root) {
        setReady(true);
        continue;
      }
      try {
        await runJob(root, job);
      } catch {
        // 单个任务失败不拖垮后续刷新
      }
    }
  } finally {
    running = false;
  }
}

function schedule(job: Job, delay: number): Promise<void> {
  merge(job);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void pump(), delay);
  return pump();
}

/** 只取工作区状态（文章库与脚注用）。 */
export function refreshGitStatus(): Promise<void> {
  return schedule({ status: true, refs: false }, 0);
}

/** 状态 + 引用 + 仓库信息一起取。 */
export function refreshGitAll(): Promise<void> {
  return schedule({ status: true, refs: true }, 0);
}

/** 延迟合并刷新：连续保存只算最后一轮。 */
export function scheduleGitRefresh(delay: number, withRefs = true): void {
  merge({ status: true, refs: withRefs });
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void pump(), delay);
}

/** 面板自己改了仓库（提交、切分支……）：刷新状态并让派生查询失效。 */
export async function afterGitChange(): Promise<void> {
  invalidateGit();
  await refreshGitAll();
}

let listening = false;
function startGitEvents(): void {
  if (listening || !isDesktop) return;
  listening = true;
  void listen<{ root: string }>("git://changed", (event) => {
    if (event.payload.root !== sessions.blog.root) return;
    invalidateGit();
    scheduleGitRefresh(0, true);
  });
}

createRoot(() => {
  createEffect(
    on(
      () => sessions.blog.root,
      (root) => {
        startGitEvents();
        resetFor(root);
        if (isDesktop && root) void gitWatch(root).catch(() => undefined);
        scheduleGitRefresh(0, true);
      },
    ),
  );

  createEffect(
    on(
      () => [sessions.blog.root, gitRev()] as const,
      () => scheduleGitRefresh(80, true),
    ),
  );

  createEffect(
    on(
      () => [sessions.blog.root, fsRev()] as const,
      () => scheduleGitRefresh(300, false),
    ),
  );

  if (typeof window !== "undefined") {
    window.addEventListener("focus", () => {
      if (Date.now() - lastLoaded > 5000) scheduleGitRefresh(0, true);
    });
  }
});
