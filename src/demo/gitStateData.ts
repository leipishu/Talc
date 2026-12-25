import type { Commit, GitOutcome, RefSnapshot, RepoInfo, RepoStatus } from "../ipc";
import type { Change } from "../ipc/bindings/Change";
import { BLOG_ROOT } from "./paths";
import { buildCommits, buildRefs, buildStashes, makeHash, type DemoCommit } from "./gitData";

export interface GitRepoMockState {
  branch: string;
  ahead: number;
  commits: DemoCommit[];
  changes: Change[];
  branchOffset: number;
  stashes: ReturnType<typeof buildStashes>;
  remotes: { name: string; url: string; push_url: string }[];
  identity: { name: string; email: string };
}

const initial = buildCommits();

export const repo: GitRepoMockState = {
  branch: "main",
  ahead: 2,
  commits: initial.commits,
  branchOffset: 0,
  changes: [
    {
      path: "content/posts/fifteen-minute-city.md",
      code: "M",
      staged: "M",
      worktree: "",
      origin: null,
      conflicted: false,
    },
    { path: "hugo.toml", code: "M", staged: "", worktree: "M", origin: null, conflicted: false },
    {
      path: "content/posts/lane-memory-draft.md",
      code: "??",
      staged: "",
      worktree: "?",
      origin: null,
      conflicted: false,
    },
  ],
  stashes: buildStashes(),
  remotes: [
    {
      name: "origin",
      url: "https://github.com/linzhiyao/shiguangji.git",
      push_url: "https://github.com/linzhiyao/shiguangji.git",
    },
  ],
  identity: { name: "林知遥", email: "linzhiyao@example.com" },
};

export function toPublicCommit(c: DemoCommit): Commit {
  return {
    hash: c.hash,
    short: c.short,
    author: c.author,
    date: c.date,
    time: c.time,
    subject: c.subject,
    refs: c.refs,
    parents: c.parents,
    labels: c.labels.map((l) => ({ ...l, is_head: l.name === repo.branch && l.kind === "local" })),
  };
}

export function refreshHeadLabels(): void {
  const headHash = repo.commits[0]?.hash ?? "";
  for (const c of repo.commits) {
    c.labels = c.labels.filter(
      (l) => l.kind !== "local" || (l.name !== repo.branch && l.name !== "main"),
    );
  }
  const head = repo.commits[0];
  if (head) head.labels.unshift({ name: repo.branch, kind: "local", is_head: true });
  if (repo.commits[1] && headHash) {
    const originBranch = `origin/${repo.branch === "main" ? "main" : "main"}`;
    if (!repo.commits[1].labels.some((l) => l.name === originBranch)) {
      repo.commits[1].labels.push({ name: originBranch, kind: "remote", is_head: false });
    }
  }
}

export function gitStatus(): RepoStatus {
  const headBranch = repo.branch;
  return {
    branch: headBranch,
    ahead: repo.ahead,
    behind: 0,
    changes: repo.changes.map((c) => ({ ...c })),
    upstream: `origin/${headBranch === "feat/now-page" ? "feat/now-page" : "main"}`,
    merging: false,
    conflicted: 0,
    detached: false,
    operation: null,
    submodules: [],
  };
}

export function gitInfo(): RepoInfo {
  const s = gitStatus();
  return {
    root: BLOG_ROOT,
    toplevel: BLOG_ROOT,
    git_dir: `${BLOG_ROOT}/.git`,
    branch: s.branch,
    upstream: s.upstream,
    ahead: s.ahead,
    behind: s.behind,
    detached: false,
    has_head: true,
    operation: null,
    identity: repo.identity,
  };
}

export function gitRefsSnapshot(): RefSnapshot {
  refreshHeadLabels();
  return {
    head: repo.branch,
    detached: false,
    refs: buildRefs(repo.branch, repo.commits).map((r) => ({
      ...r,
      upstream: r.kind === "local" ? `origin/${r.name}` : r.upstream,
    })),
    remotes: repo.remotes.map((r) => ({ ...r })),
    stashes: repo.stashes.map((s, index) => ({ ...s, index })),
  };
}

export function gitLogSlice(limit: number, skip: number): Commit[] {
  return repo.commits.slice(skip, skip + limit).map(toPublicCommit);
}

export function outcome(kind: string, message = "", files: string[] = []): GitOutcome {
  return {
    kind,
    message,
    changed: files,
    conflicts: [],
    code: kind === "done" ? "" : "git.nothing_to_commit",
    hint: "",
    output: message,
    files,
    operation: null,
  };
}

export function commitNew(
  message: string,
  stageAll: boolean,
  applyCommitFiles: (hash: string, parents: string[]) => void,
): GitOutcome {
  if (stageAll) {
    for (const ch of repo.changes) {
      if (ch.worktree) {
        ch.staged = ch.code === "??" ? "A" : ch.worktree;
        ch.worktree = "";
      }
    }
  }
  const staged = repo.changes.filter((c) => c.staged !== "" && c.staged !== "?");
  if (staged.length === 0)
    return { ...outcome("blocked", "nothing to commit"), code: "git.nothing_to_commit" };
  const hash = makeHash((Date.now() % 100000) + repo.commits.length);
  const parents = repo.commits[0] ? [repo.commits[0].hash] : [];
  const now = Math.floor(Date.now() / 1000);
  const subject = message.split("\n")[0] ?? message;
  const body = message.split("\n").slice(1).join("\n").trim();
  applyCommitFiles(hash, parents);
  const entry: DemoCommit = {
    hash,
    short: hash.slice(0, 7),
    author: repo.identity.name,
    email: repo.identity.email,
    date: new Date().toISOString().slice(0, 16).replace("T", " "),
    time: now,
    subject,
    body,
    refs: repo.branch,
    parents,
    labels: [{ name: repo.branch, kind: "local", is_head: true }],
    files: staged.map((s) => ({
      path: s.path,
      status: s.staged === "A" ? "A" : s.staged === "D" ? "D" : "M",
      add: 0,
      del: 0,
      binary: false,
    })),
    branchLane: 0,
  };
  repo.commits.unshift(entry);
  repo.changes = repo.changes.filter((c) => !(c.staged !== "" && c.staged !== "?"));
  repo.ahead += 1;
  return outcome(
    "done",
    subject,
    staged.map((s) => s.path),
  );
}
