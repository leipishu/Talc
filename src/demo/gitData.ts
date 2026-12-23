import type { Commit, FileStat, RefInfo, StashInfo } from "../ipc";

export function makeHash(seed: number): string {
  let state = (seed * 2654435761 + 12345) >>> 0;
  let out = "";
  for (let i = 0; i < 40; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out += (state & 0xf).toString(16);
  }
  return out;
}

interface RawCommitSpec {
  subject: string;
  body?: string;
  hoursAgo: number;
  branch?: "main" | "feature";
  files: [string, string, number, number][];
}

const RAW_SPECS: RawCommitSpec[] = [
  {
    subject: "docs(posts): 修订十五分钟生活圈的路网衰减参数与插图",
    hoursAgo: 5,
    files: [
      ["content/posts/fifteen-minute-city.md", "M", 48, 22],
      ["static/images/walkability-map.svg", "M", 30, 18],
    ],
  },
  {
    subject: "content(essays): 补发《雨后的青石板路》与《末班公交窗外的城市》",
    hoursAgo: 22,
    files: [
      ["content/essays/rain-alley.md", "A", 21, 0],
      ["content/essays/night-bus.md", "A", 17, 0],
    ],
  },
  {
    subject: "chore(theme): 升级 paper 主题到 1.4.2 并收紧代码块行距",
    hoursAgo: 46,
    files: [
      ["themes/paper/theme.toml", "M", 3, 3],
      ["hugo.toml", "M", 2, 2],
    ],
  },
  {
    subject: "merge: 合入 essays 栏目的排期与封面样式分支",
    hoursAgo: 72,
    files: [
      ["hugo.toml", "M", 8, 0],
      ["data/friends.yml", "M", 6, 2],
    ],
  },
  {
    subject: "feat(menu): 增加「此刻」独立页与主导航入口",
    hoursAgo: 80,
    branch: "feature",
    files: [
      ["content/now.md", "A", 28, 0],
      ["hugo.toml", "M", 6, 0],
    ],
  },
  {
    subject: "style(data): 整理友链描述与标签别名表",
    hoursAgo: 92,
    branch: "feature",
    files: [["data/friends.yml", "M", 6, 4]],
  },
  {
    subject: "docs(posts): 发布《从卡片到长文：三次改写完成一篇文章》",
    hoursAgo: 120,
    files: [
      ["content/posts/notes-to-essay.md", "A", 74, 0],
      ["content/posts/_index.md", "M", 2, 1],
    ],
  },
  {
    subject: "content(posts): 发布《街道界面：被忽略的五十米》",
    hoursAgo: 170,
    files: [["content/posts/street-frontage.md", "A", 66, 0]],
  },
  {
    subject: "feat(site): 新增 tags.yml 分类表与文章归档说明",
    hoursAgo: 240,
    files: [
      ["data/tags.yml", "A", 18, 0],
      ["content/about.md", "M", 12, 5],
    ],
  },
  {
    subject: "docs(posts): 发布《把文章写进纯文本》并启用 YAML 属性规范",
    hoursAgo: 360,
    files: [
      ["content/posts/plain-text-decade.md", "A", 88, 0],
      ["archetypes/default.md", "M", 5, 2],
    ],
  },
  {
    subject: "chore: 初始化 Hugo 站点骨架并配置 markdown 渲染参数",
    hoursAgo: 720,
    files: [
      ["hugo.toml", "A", 46, 0],
      ["archetypes/default.md", "A", 8, 0],
      ["README.md", "A", 20, 0],
    ],
  },
];

export interface DemoCommit extends Commit {
  email: string;
  body: string;
  files: FileStat[];
  branchLane: number;
}

export interface BuiltRepoData {
  commits: DemoCommit[];
  hashes: string[];
}

function parentsFor(idx: number, hashes: string[]): string[] {
  const total = hashes.length;
  if (idx >= total - 1) return [];
  if (idx === 3) return [hashes[2] ?? "", hashes[6] ?? ""].filter(Boolean);
  if (idx === 4) return [hashes[5] ?? ""].filter(Boolean);
  if (idx === 5 || idx === 6) return [hashes[7] ?? ""].filter(Boolean);
  return [hashes[idx + 1] ?? ""].filter(Boolean);
}

function labelsFor(idx: number): Commit["labels"] {
  if (idx === 0)
    return [
      { name: "main", kind: "local", is_head: true },
      { name: "origin/main", kind: "remote", is_head: false },
    ];
  if (idx === 5) return [{ name: "feat/now-page", kind: "local", is_head: false }];
  if (idx === 4) return [{ name: "v0.4.0", kind: "tag", is_head: false }];
  return [];
}

function formatCommitDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildCommits(): BuiltRepoData {
  const hashes = RAW_SPECS.map((_, idx) => makeHash(idx + 11));
  const now = Date.now();
  const list: DemoCommit[] = RAW_SPECS.map((spec, idx) => {
    const ts = now - spec.hoursAgo * 3600_000;
    const hash = hashes[idx] ?? makeHash(idx + 99);
    const labels = labelsFor(idx);
    return {
      hash,
      short: hash.slice(0, 7),
      author: "林知遥",
      email: "linzhiyao@example.com",
      date: formatCommitDate(ts),
      time: Math.floor(ts / 1000),
      subject: spec.subject,
      body: spec.body ?? "",
      refs: labels.map((l) => l.name).join(", "),
      parents: parentsFor(idx, hashes),
      labels,
      files: spec.files.map(([path, status, add, del]) => ({
        path,
        status,
        add,
        del,
        binary: false,
      })),
      branchLane: spec.branch === "feature" ? 1 : 0,
    };
  });
  return { commits: list, hashes };
}

function refInfoOf(
  fullName: string,
  name: string,
  kind: string,
  item: DemoCommit,
  extra: Partial<RefInfo> = {},
): RefInfo {
  return {
    full_name: fullName,
    name,
    kind,
    remote_name: "",
    target: item.hash,
    short: item.short,
    upstream: "",
    ahead: 0,
    behind: 0,
    is_head: false,
    tag_kind: "",
    subject: item.subject,
    date: item.date,
    time: item.time,
    ...extra,
  };
}

export function buildRefs(headBranch: string, commits: DemoCommit[]): RefInfo[] {
  const head = commits[0];
  if (!head) return [];
  const branchItem = commits.find((c) => c.branchLane === 1) ?? head;
  return [
    refInfoOf("refs/heads/main", "main", "local", head, {
      upstream: "origin/main",
      ahead: headBranch === "main" ? 2 : 0,
      is_head: headBranch === "main",
    }),
    refInfoOf("refs/heads/feat/now-page", "feat/now-page", "local", branchItem, {
      upstream: "origin/feat/now-page",
      is_head: headBranch === "feat/now-page",
    }),
    refInfoOf("refs/heads/draft/winter-column", "draft/winter-column", "local", head, {
      is_head: headBranch === "draft/winter-column",
    }),
    refInfoOf("refs/remotes/origin/main", "origin/main", "remote", head, { remote_name: "origin" }),
    refInfoOf("refs/remotes/origin/feat/now-page", "origin/feat/now-page", "remote", branchItem, {
      remote_name: "origin",
    }),
    refInfoOf("refs/tags/v0.4.0", "v0.4.0", "tag", commits[4] ?? head, { tag_kind: "annotated" }),
  ];
}

export function buildStashes(): StashInfo[] {
  return [
    {
      index: 0,
      message: "WIP: 专栏首页横幅的两种配色备选",
      date: "2 天前",
      time: Math.floor(Date.now() / 1000) - 172800,
    },
    {
      index: 1,
      message: "实验：给文章列表加阅读时长徽标",
      date: "9 天前",
      time: Math.floor(Date.now() / 1000) - 777600,
    },
  ];
}
