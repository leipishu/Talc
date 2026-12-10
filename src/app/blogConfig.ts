import { createSignal } from "solid-js";
import { sessions } from "./modes";

/** 博客仓库的本地配置：按仓库根分开存，换仓库跟着换。 */

export interface BlogConfig {
  version: 1;
  /** 新文章目录；空串 = 自动探测第一个 content root */
  articleDir: string;
  /** 新文章默认 draft: true */
  draft: boolean;
  /** 文章库的视图：按草稿状态分组，或按目录分节 */
  view: "status" | "dir";
  /** 按目录视图里收起的目录（相对路径），跨会话记住 */
  closedSections: string[];
}

const KEY = "talc.blog.config.v1";

const DEFAULTS: BlogConfig = {
  version: 1,
  articleDir: "",
  draft: true,
  view: "status",
  closedSections: [],
};

type ConfigMap = Record<string, BlogConfig>;

function read(): ConfigMap {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    const out: ConfigMap = {};
    for (const [root, value] of Object.entries(raw)) {
      const item = (value ?? {}) as Partial<BlogConfig>;
      out[root] = {
        version: 1,
        articleDir: typeof item.articleDir === "string" ? item.articleDir : "",
        draft: item.draft !== false,
        view: item.view === "dir" ? "dir" : "status",
        closedSections: Array.isArray(item.closedSections)
          ? item.closedSections.filter((value) => typeof value === "string")
          : [],
      };
    }
    return out;
  } catch {
    return {};
  }
}

const [configs, setConfigs] = createSignal<ConfigMap>(read());

function currentRoot(): string | null {
  return sessions.blog.root;
}

export function blogConfig(): BlogConfig {
  const root = currentRoot();
  if (!root) return DEFAULTS;
  return configs()[root] ?? DEFAULTS;
}

export function updateBlogConfig(patch: Partial<BlogConfig>): void {
  const root = currentRoot();
  if (!root) return;
  const next = { ...blogConfig(), ...patch, version: 1 as const };
  const map = { ...configs(), [root]: next };
  setConfigs(map);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // 配额不足时放弃持久化
  }
}
