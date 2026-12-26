import type { CommandHandler, IpcArgs } from "./types";
import { bool, num, str, strArray } from "./types";
import { buildGraphRows } from "./gitLanes";
import { gitDiffHandlers } from "./gitDiffMock";
import {
  commitNew,
  gitInfo,
  gitLogSlice,
  gitRefsSnapshot,
  gitStatus,
  outcome,
  refreshHeadLabels,
  repo,
} from "./gitStateData";
import { makeHash } from "./gitData";
import { updateBaseline, writeVfs, baselineOf } from "./vfs";
import { BLOG_ROOT, joinPath } from "./paths";

function syncStashIndices(): void {
  repo.stashes.forEach((item, index) => {
    item.index = index;
  });
}

function stageFiles(files: string[]): void {
  for (const file of files) {
    const existing = repo.changes.find((c) => c.path === file);
    if (!existing) continue;
    existing.staged = existing.code === "??" ? "A" : existing.worktree || "M";
    existing.worktree = "";
  }
}

function unstageFiles(files: string[]): void {
  for (const file of files) {
    const existing = repo.changes.find((c) => c.path === file);
    if (!existing) continue;
    if (existing.staged === "A") {
      existing.staged = "";
      existing.code = "??";
      existing.worktree = "?";
    } else {
      existing.staged = "";
      existing.worktree = existing.worktree || "M";
      existing.code = "M";
    }
  }
}

function discardFiles(files: string[]): void {
  for (const file of files) {
    const abs = joinPath(BLOG_ROOT, file);
    const base = baselineOf(abs);
    if (base !== null) writeVfs(abs, base);
    updateBaseline(abs);
    repo.changes = repo.changes.filter((c) => c.path !== file);
  }
}

function checkout(reference: string): void {
  const clean = reference.replace(/^origin\//, "");
  repo.branch = clean || "main";
  refreshHeadLabels();
}

function createBranch(name: string, checkoutFlag: boolean): void {
  if (checkoutFlag) checkout(name);
}

function deleteBranch(name: string): void {
  if (name === repo.branch) return;
  repo.commits.forEach((c) => {
    c.labels = c.labels.filter((l) => l.name !== name);
  });
}

function pushToOrigin(): void {
  repo.ahead = 0;
  for (const c of repo.commits) c.labels = c.labels.filter((l) => !l.name.startsWith("origin/"));
  const head = repo.commits[0];
  if (head) head.labels.push({ name: `origin/${repo.branch}`, kind: "remote", is_head: false });
}

function gitGraphHandler(args: IpcArgs) {
  const query = (args.query ?? {}) as { scope?: string; name?: string | null };
  const search = query.scope === "branch" && query.name ? query.name : null;
  let list = repo.commits;
  if (search && !search.startsWith("main")) {
    list = repo.commits.filter((c) => c.branchLane === 1 || c.subject.startsWith("merge"));
  }
  const publicList = list.map((c) => ({ ...c }));
  const offset = num(args.query && (args.query as { offset?: number }).offset, 0);
  const limit = num(args.query && (args.query as { limit?: number }).limit, 150);
  const allRows = buildGraphRows(publicList);
  const page = allRows.slice(offset, offset + limit);
  return {
    rows: page,
    next_offset: offset + limit < allRows.length ? offset + limit : null,
    complete: offset + limit >= allRows.length,
    truncated: false,
  };
}

export const gitHandlers: Record<string, CommandHandler> = {
  ...gitDiffHandlers,
  git_repo_info: () => gitInfo(),
  git_status: () => gitStatus(),
  git_refs: () => gitRefsSnapshot(),
  git_log: (args) => gitLogSlice(num(args.limit, 60), num(args.skip, 0)),
  git_snapshot: (args) => ({ status: gitStatus(), log: gitLogSlice(num(args.limit, 60), 0) }),
  git_graph: (args) => gitGraphHandler(args),
  git_identity: () => repo.identity,
  git_identity_set: (args) => {
    repo.identity = {
      name: str(args.name, repo.identity.name),
      email: str(args.email, repo.identity.email),
    };
    return repo.identity;
  },
  git_stage: (args) => {
    const files = strArray(args.files);
    stageFiles(files);
    return outcome("done", "staged", files);
  },
  git_unstage: (args) => {
    const files = strArray(args.files);
    unstageFiles(files);
    return outcome("done", "unstaged", files);
  },
  git_stage_hunk: (args) => {
    const file = str(args.file);
    if (!bool(args.staged)) stageFiles([file]);
    return outcome("done", "hunk staged", [file]);
  },
  git_discard: (args) => {
    const files = strArray(args.files);
    discardFiles(files);
    return outcome("done", "discarded", files);
  },
  git_commit: (args) => {
    const message = str(args.message) || "更新文章内容";
    return commitNew(message, bool(args.stageAll), () => {
      for (const ch of repo.changes) {
        if (ch.staged) updateBaseline(joinPath(BLOG_ROOT, ch.path));
      }
    });
  },
  git_checkout: (args) => {
    checkout(str(args.reference, "main"));
    return outcome("done", "checkout");
  },
  git_create_branch: (args) => {
    const name = str(args.name);
    createBranch(name, bool(args.checkout, true));
    return outcome("done", "branch created", [name]);
  },
  git_rename_branch: (args) => {
    const oldName = str(args.old);
    const newName = str(args.new);
    if (repo.branch === oldName) checkout(newName);
    return outcome("done", "renamed", [newName]);
  },
  git_delete_branch: (args) => {
    deleteBranch(str(args.name));
    return outcome("done", "deleted");
  },
  git_set_upstream: () => outcome("done"),
  git_merge: (args) => {
    const ref = str(args.reference);
    const parents = repo.commits[0] ? [repo.commits[0].hash, makeHash(Date.now() % 99991)] : [];
    repo.commits.unshift({
      hash: makeHash(Date.now() % 55555),
      short: "m" + String(repo.commits.length).padStart(6, "0"),
      author: repo.identity.name,
      email: repo.identity.email,
      date: new Date().toISOString().slice(0, 16).replace("T", " "),
      time: Math.floor(Date.now() / 1000),
      subject: `merge: 合入分支 ${ref}`,
      body: "",
      refs: "",
      parents,
      labels: [{ name: repo.branch, kind: "local", is_head: true }],
      files: [],
      branchLane: 0,
    });
    refreshHeadLabels();
    return outcome("done", "merged");
  },
  git_rebase: () => outcome("done", "rebase complete"),
  git_operation: () => outcome("done"),
  git_resolve: () => outcome("done"),
  git_reset: () => outcome("done"),
  git_cherry_pick: () => outcome("done", "cherry-picked"),
  git_revert: () => outcome("done", "reverted"),
  git_push: () => {
    pushToOrigin();
    return outcome("done", "pushed to origin");
  },
  git_fetch: () => outcome("done", "fetched"),
  git_pull: () => outcome("done", "up to date"),
  git_sync: () => {
    pushToOrigin();
    return outcome("done", "synced");
  },
  git_undo_last_commit: () => {
    if (repo.commits.length > 1) {
      repo.commits.shift();
      repo.ahead = Math.max(0, repo.ahead - 1);
      refreshHeadLabels();
    }
    return outcome("done", "undone");
  },
  git_stash_push: (args) => {
    const message = str(args.message) || "WIP: 暂存工作区改动";
    if (repo.changes.length > 0) {
      repo.stashes.unshift({
        index: 0,
        message,
        date: "刚刚",
        time: Math.floor(Date.now() / 1000),
      });
      repo.changes = [];
      syncStashIndices();
    }
    return outcome("done", "stashed");
  },
  git_stash_apply: (args) => {
    const item = repo.stashes[num(args.index, 0)];
    if (item && repo.changes.length === 0) {
      repo.changes = [
        {
          path: "content/posts/plain-text-decade.md",
          code: "M",
          staged: "",
          worktree: "M",
          origin: null,
          conflicted: false,
        },
      ];
    }
    if (bool(args.pop) && item) {
      repo.stashes.splice(num(args.index, 0), 1);
      syncStashIndices();
    }
    return outcome("done", "stash applied");
  },
  git_stash_drop: (args) => {
    repo.stashes.splice(num(args.index, 0), 1);
    syncStashIndices();
    return outcome("done", "stash dropped");
  },
  git_remote_add: (args) => {
    const name = str(args.name);
    const url = str(args.url);
    if (name && !repo.remotes.some((r) => r.name === name))
      repo.remotes.push({ name, url, push_url: url });
    return outcome("done");
  },
  git_remote_remove: (args) => {
    const name = str(args.name);
    repo.remotes = repo.remotes.filter((r) => r.name !== name);
    return outcome("done");
  },
  git_tag_create: (args) => {
    const target = repo.commits.find((c) => c.hash === str(args.target)) ?? repo.commits[0];
    if (target && str(args.name))
      target.labels.push({ name: str(args.name), kind: "tag", is_head: false });
    return outcome("done", "tag created");
  },
  git_tag_delete: (args) => {
    const name = str(args.name);
    for (const c of repo.commits)
      c.labels = c.labels.filter((l) => !(l.kind === "tag" && l.name === name));
    return outcome("done");
  },
  git_tag_push: () => outcome("done"),
  git_submodule_update: () => outcome("done", "submodules up to date"),
  git_submodule_sync: () => outcome("done", "submodule urls synced"),
};
