/** GitHub 社交语法。三种都写全标记，避免正文里的 `@邮箱` / `#123` 被误认：
 *
 *  - `@[gh-user]octocat` → `@octocat`，指向用户主页；
 *  - `#[gh-issue ; proj="https://github.com/o/r"]123` → `#123`，指向 issue；
 *  - `#[gh-pr ; proj="https://github.com/o/r"]123` → `#123`，指向 PR。
 *
 *  直观模式只显示后半段（`@xxx` / `#123`），悬停出资料卡；源码与导出保留
 *  完整链接。编辑器装饰、预览与导出各有一份解析，三处必须共用这个文件。 */

export type GithubKind = "user" | "issue" | "pr";

export interface GithubLink {
  kind: GithubKind;
  /** 直观模式显示的文字（含 @ 或 #） */
  label: string;
  href: string;
  /** 用户 / issue 编号，供悬停卡片用 */
  value: string;
  /** issue / PR 的项目地址 */
  project?: string;
}

interface GithubSpan extends GithubLink {
  from: number;
  to: number;
  /** 标记区间：直观模式隐藏这一段 */
  markFrom: number;
  markTo: number;
}

const LOGIN = "[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?";
/** 标记部分与显示部分分开捕获；项目地址用双引号包住，避免分号歧义。 */
const PATTERN = new RegExp(
  `(@\\[gh-user\\]|#\\[gh-(?:issue|pr)\\s*;\\s*proj="[^"]+"\\])([a-zA-Z0-9][a-zA-Z0-9_-]*)`,
  "g",
);

export function profileUrl(login: string): string {
  return `https://github.com/${login}`;
}

/** 浮窗输入与工具栏模板共用同一份源码拼装，避免编辑器与导出各写一套。 */
export function githubSource(kind: GithubKind, value: string, project?: string): string {
  return kind === "user" ? `@[gh-user]${value}` : `#[gh-${kind} ; proj="${project ?? ""}"]${value}`;
}

/** `@octocat` / `octocat` 都收，输出不带 @ 的规范用户名。 */
export function normalizeGithubLogin(input: string): string | null {
  const login = input.trim().replace(/^@+/, "");
  return new RegExp(`^${LOGIN}$`).test(login) ? login : null;
}

/** 序号允许带任意个 `#`；只认十进制正整数，避免把整段 URL 塞进编号。 */
export function normalizeGithubNumber(input: string): string | null {
  const value = input.trim().replace(/^#+/, "");
  return /^[0-9]+$/.test(value) ? value : null;
}

/** `owner/repo`、GitHub 项目链接、issue / PR 链接都能落成项目地址。 */
export function normalizeGithubProject(input: string): string | null {
  const value = input.trim();
  const match =
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)(?:[/?#][^\s]*)?$/i.exec(value) ??
    /^([a-zA-Z0-9][a-zA-Z0-9_.-]*)\/([a-zA-Z0-9][a-zA-Z0-9_.-]*)$/.exec(value);
  if (!match) return null;
  const owner = match[1] ?? "";
  const repo = (match[2] ?? "").replace(/\.git$/i, "");
  // 第一段正则已经限过字符集；这里再收一次，挡住 `..` 之类的路径段
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(owner) || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(repo)) {
    return null;
  }
  return `https://github.com/${owner}/${repo}`;
}

function hrefOf(marker: string, value: string): GithubLink | null {
  if (marker === "@[gh-user]") {
    if (!new RegExp(`^${LOGIN}$`).test(value)) return null;
    return { kind: "user", label: `@${value}`, href: profileUrl(value), value };
  }
  const project = /proj="([^"]+)"/.exec(marker)?.[1] ?? "";
  // 只放行 http(s)：非法地址宁可当普通文字，也不把 javascript: 带进产物
  if (!/^https?:\/\/[^\s"]+$/i.test(project)) return null;
  const base = project.replace(/\/+$/, "");
  const kind: GithubKind = marker.includes("gh-pr") ? "pr" : "issue";
  return {
    kind,
    label: `#${value}`,
    // GitHub 的 issue 与 PR 共用编号空间，`/issues/N` 对 PR 会自动跳到 `/pull/N`；
    // 两种语法因此等价，悬停时再用 API 分辨真实类型。
    href: `${base}/issues/${value}`,
    value,
    project: base,
  };
}

/** 扫出一段文字里的 GitHub 链接。`offset` 是这段文字在文档里的起点。 */
export function scanGithubLinks(text: string, offset: number): GithubSpan[] {
  if (!text.includes("[")) return [];
  const out: GithubSpan[] = [];
  PATTERN.lastIndex = 0;
  let match = PATTERN.exec(text);
  while (match) {
    const marker = match[1] ?? "";
    const value = match[2] ?? "";
    const link = hrefOf(marker, value);
    const at = match.index;
    if (link) {
      out.push({
        ...link,
        from: offset + at,
        markFrom: offset + at,
        markTo: offset + at + marker.length,
        to: offset + at + marker.length + value.length,
      });
    }
    match = PATTERN.exec(text);
  }
  return out;
}

export interface Profile {
  login: string;
  name: string | null;
  bio: string | null;
  avatar: string | null;
}

const CACHE = new Map<string, Profile | null>();

/** 取用户资料。失败返回 null，调用方降级成"名字 + 链接"。 */
export async function fetchProfile(login: string): Promise<Profile | null> {
  const key = login.toLowerCase();
  if (CACHE.has(key)) return CACHE.get(key) ?? null;

  let profile: Profile | null = null;
  try {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (response.ok) {
      const data = (await response.json()) as {
        login?: string;
        name?: string | null;
        bio?: string | null;
        avatar_url?: string | null;
      };
      profile = {
        login: data.login ?? login,
        name: data.name ?? null,
        bio: data.bio ?? null,
        avatar: data.avatar_url ?? null,
      };
    }
  } catch {
    profile = null;
  }
  // 失败也缓存：一个不存在的用户名不该每次悬停都再打一次 API
  CACHE.set(key, profile);
  return profile;
}

export interface ThreadDetails {
  kind: "issue" | "pr";
  title: string;
  state: "open" | "closed";
  merged: boolean;
  draft: boolean;
  author: string | null;
  comments: number;
  labels: string[];
  url: string;
  repo: string;
  body: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
  mergedAt: string | null;
  base: string | null;
  head: string | null;
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
}

const THREAD_CACHE = new Map<string, ThreadDetails | null>();

interface RepoRef {
  owner: string;
  repo: string;
}

interface IssuePayload {
  title?: string;
  state?: string;
  user?: { login?: string } | null;
  comments?: number;
  html_url?: string;
  pull_request?: unknown;
  labels?: Array<string | { name?: string }>;
  body?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  closed_at?: string | null;
}

interface PullState {
  merged: boolean;
  draft: boolean;
  mergedAt: string | null;
  base: string | null;
  head: string | null;
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
}

const EMPTY_PULL: PullState = {
  merged: false,
  draft: false,
  mergedAt: null,
  base: null,
  head: null,
  additions: null,
  deletions: null,
  changedFiles: null,
};

function parseRepo(project: string): RepoRef | null {
  const match = /github\.com\/([^/]+)\/([^/]+)/i.exec(project);
  if (!match) return null;
  return {
    owner: match[1] ?? "",
    repo: (match[2] ?? "").replace(/\.git$/i, ""),
  };
}

function labelsOf(labels: IssuePayload["labels"]): string[] {
  return (labels ?? [])
    .map((label) => (typeof label === "string" ? label : (label.name ?? "")))
    .filter(Boolean)
    .slice(0, 6);
}

function threadFrom(
  project: string,
  ref: RepoRef,
  number: string,
  data: IssuePayload,
  pull: PullState,
): ThreadDetails {
  return {
    kind: data.pull_request ? "pr" : "issue",
    title: data.title ?? `#${number}`,
    state: data.state === "closed" ? "closed" : "open",
    merged: pull.merged,
    draft: pull.draft,
    author: data.user?.login ?? null,
    comments: typeof data.comments === "number" ? data.comments : 0,
    labels: labelsOf(data.labels),
    url: data.html_url ?? `${project.replace(/\/+$/, "")}/issues/${number}`,
    repo: `${ref.owner}/${ref.repo}`,
    body: data.body ?? null,
    createdAt: data.created_at ?? null,
    updatedAt: data.updated_at ?? null,
    closedAt: data.closed_at ?? null,
    mergedAt: pull.mergedAt,
    base: pull.base,
    head: pull.head,
    additions: pull.additions,
    deletions: pull.deletions,
    changedFiles: pull.changedFiles,
  };
}

async function fetchPullState(base: string, number: string): Promise<PullState> {
  try {
    const response = await fetch(`${base}/pulls/${encodeURIComponent(number)}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return EMPTY_PULL;
    const data = (await response.json()) as {
      merged?: boolean;
      draft?: boolean;
      merged_at?: string | null;
      base?: { ref?: string } | null;
      head?: { ref?: string } | null;
      additions?: number;
      deletions?: number;
      changed_files?: number;
    };
    return {
      merged: data.merged === true,
      draft: data.draft === true,
      mergedAt: data.merged_at ?? null,
      base: data.base?.ref ?? null,
      head: data.head?.ref ?? null,
      additions: typeof data.additions === "number" ? data.additions : null,
      deletions: typeof data.deletions === "number" ? data.deletions : null,
      changedFiles: typeof data.changed_files === "number" ? data.changed_files : null,
    };
  } catch {
    return EMPTY_PULL;
  }
}

async function loadThread(
  project: string,
  ref: RepoRef,
  number: string,
): Promise<ThreadDetails | null> {
  const base = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  try {
    const response = await fetch(`${base}/issues/${encodeURIComponent(number)}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as IssuePayload;
    const pull = data.pull_request ? await fetchPullState(base, number) : EMPTY_PULL;
    return threadFrom(project, ref, number, data, pull);
  } catch {
    return null;
  }
}

/** 取 issue / PR 详情。两者编号共用，用 `/issues/N` 查；返回 `pull_request`
 *  就说明真实类型是 PR，再查一次 `/pulls/N` 补合并与草稿状态。 */
export async function fetchThread(project: string, number: string): Promise<ThreadDetails | null> {
  const key = `${project}#${number}`;
  if (THREAD_CACHE.has(key)) return THREAD_CACHE.get(key) ?? null;
  const ref = parseRepo(project);
  const details = ref ? await loadThread(project, ref, number) : null;
  // 失败也缓存：断网或限流时不要每次悬停都重打 API
  THREAD_CACHE.set(key, details);
  return details;
}
