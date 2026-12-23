import type { CommitDetail, CompareResult } from "../ipc";
import type { Diff } from "../ipc/bindings/Diff";
import type { FileDiff } from "../ipc/bindings/FileDiff";
import type { Hunk } from "../ipc/bindings/Hunk";
import type { CommandHandler } from "./types";
import { bool, num, str } from "./types";
import { BLOG_ROOT, canonPath, joinPath } from "./paths";
import { baselineOf, readVfs } from "./vfs";
import { diffLines, type LineDiffResult } from "./markdown";
import { repo, toPublicCommit } from "./gitStateData";

function linesToHunks(diff: LineDiffResult): Hunk[] {
  const lines = diff.lines;
  const hunks: Hunk[] = [];
  let i = 0;
  while (i < lines.length) {
    while (i < lines.length && lines[i]?.kind === "ctx") i += 1;
    if (i >= lines.length) break;
    const start = Math.max(0, i - 3);
    let end = i;
    let lastChange = i;
    while (end < lines.length) {
      if (lines[end]?.kind !== "ctx") lastChange = end;
      if (end - lastChange > 6) break;
      end += 1;
    }
    const stop = Math.min(lines.length, lastChange + 4);
    const slice = lines.slice(start, stop);
    const firstOld = slice.find((l) => l.old !== null)?.old ?? 1;
    const firstNew = slice.find((l) => l.new !== null)?.new ?? 1;
    hunks.push({
      old_start: firstOld,
      old_lines: slice.filter((l) => l.old !== null).length,
      new_start: firstNew,
      new_lines: slice.filter((l) => l.new !== null).length,
      section: "",
      lines: slice.map((l) => ({ kind: l.kind, old: l.old, new: l.new, text: l.text })),
    });
    i = stop;
  }
  return hunks;
}

function fileDiffOf(relPath: string, before: string | null, after: string): FileDiff {
  const d = diffLines(before ?? "", after);
  return {
    old_path: before === null ? "/dev/null" : relPath,
    new_path: relPath,
    status: before === null ? "added" : "modified",
    binary: false,
    add: d.add,
    del: d.del,
    hunks: linesToHunks(d),
  };
}

function commitHunks(relPath: string, subject: string, index: number): FileDiff {
  const before = [
    `# ${relPath.split("/").pop() ?? "note"}`,
    "",
    "## 旧稿记录",
    "",
    "- 待整理的观察片段一",
    `- 关联草稿章节 ${index}`,
  ].join("\n");
  const after = [
    `# ${relPath.split("/").pop() ?? "note"}`,
    "",
    "## 修订后的正文",
    "",
    `- ${subject}：已核对的段落`,
    "- 补充了现场数据与来源注脚",
    "",
    "> 把抽象指标还原成街头的具体尺度，是这一节的主线。",
  ].join("\n");
  return fileDiffOf(relPath, before, after);
}

function workingDiff(file: string | null, staged: boolean): Diff {
  const list = repo.changes.filter((c) => {
    if (file && c.path !== file) return false;
    if (file) return true;
    return staged ? c.staged !== "" && c.staged !== "?" : c.worktree !== "" || c.code === "??";
  });
  const files: FileDiff[] = list.map((ch) => {
    const abs = joinPath(BLOG_ROOT, ch.path);
    const before = ch.code === "??" ? null : baselineOf(abs);
    const after = readVfs(abs) ?? "";
    return fileDiffOf(ch.path, before, after);
  });
  return {
    files,
    add: files.reduce((s, f) => s + f.add, 0),
    del: files.reduce((s, f) => s + f.del, 0),
  };
}

function commitDiff(commitHash: string | null): Diff {
  const target = repo.commits.find((c) => c.hash === commitHash) ?? repo.commits[0];
  if (!target) return { files: [], add: 0, del: 0 };
  const files = target.files.map((f, i) => commitHunks(f.path, target.subject, i + 1));
  return {
    files,
    add: files.reduce((s, f) => s + f.add, 0),
    del: files.reduce((s, f) => s + f.del, 0),
  };
}

export function commitDetailFor(hash: string): CommitDetail {
  const found = repo.commits.find((c) => c.hash === hash || c.short === hash) ?? repo.commits[0];
  if (!found) {
    return {
      hash: "",
      short: "",
      author: repo.identity.name,
      email: repo.identity.email,
      date: "",
      subject: "",
      body: "",
      parents: [],
      refs: "",
      files: [],
    };
  }
  return {
    hash: found.hash,
    short: found.short,
    author: found.author,
    email: found.email,
    date: found.date,
    subject: found.subject,
    body:
      found.body ||
      `这次提交围绕「${found.subject.replace(/^\w+(\([^)]*\))?:\s*/, "")}」整理了内容仓库，并同步更新了相关索引与配置。`,
    parents: found.parents,
    refs: found.refs,
    files: found.files,
  };
}

function compareFiles(base: string, head: string): FileDiff[] {
  return [
    fileDiffOf("hugo.toml", 'theme = "paper"\n', 'theme = "quartz"\n'),
    fileDiffOf(
      "content/now.md",
      null,
      `## 对比预览\n\n分支 ${head} 相比 ${base} 新增的页面草稿。\n`,
    ),
  ];
}

export const gitDiffHandlers: Record<string, CommandHandler> = {
  git_diff_structured: (args) => {
    const commit = args.commit ? str(args.commit) : null;
    return commit
      ? commitDiff(commit)
      : workingDiff(args.file ? str(args.file) : null, bool(args.staged));
  },
  git_file_baseline: (args) => {
    const root = canonPath(str(args.root));
    const file = str(args.file);
    const abs = canonPath(file).startsWith(root) ? canonPath(file) : joinPath(root, file);
    return baselineOf(abs);
  },
  git_commit_detail: (args) => commitDetailFor(str(args.hash)),
  git_compare: (args): CompareResult => {
    const base = str(args.base);
    const head = str(args.head);
    return {
      ahead: 2,
      behind: 1,
      merge_base: repo.commits[3]?.hash ?? null,
      commits: repo.commits.slice(0, 2).map(toPublicCommit),
      files: compareFiles(base, head).map((f) => ({
        path: f.new_path,
        status: f.status === "added" ? "A" : "M",
        add: f.add,
        del: f.del,
        binary: false,
      })),
    };
  },
  git_compare_diff: (args): Diff => {
    const files = compareFiles(str(args.base), str(args.head)).filter(
      (f) => !args.file || f.new_path === str(args.file),
    );
    return {
      files,
      add: files.reduce((s, f) => s + f.add, 0),
      del: files.reduce((s, f) => s + f.del, 0),
    };
  },
  git_stash_diff: (args): Diff => {
    const idx = num(args.index);
    const item = repo.stashes[idx];
    const files = [
      commitHunks("content/posts/plain-text-decade.md", item?.message ?? "stash", idx + 1),
    ];
    return {
      files,
      add: files.reduce((s, f) => s + f.add, 0),
      del: files.reduce((s, f) => s + f.del, 0),
    };
  },
};
