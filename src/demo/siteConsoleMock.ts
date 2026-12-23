import type { CommandHandler, IpcArgs } from "./types";
import { str } from "./types";
import { BLOG_ROOT, canonPath, joinPath } from "./paths";
import { readVfs, writeVfs, existsVfs } from "./vfs";
import { HUGO_PROFILE, patchTomlKey, siteConfigEntries } from "./siteConfig";
import { computeSiteIssues, patchDataField, siteDataFiles, siteThemesList } from "./siteData";
import { AUTHORS_YML, FRIENDS_YML, HUGO_TOML, TAGS_YML } from "./blogData";
import { emitDemoEvent } from "./events";
import { articleHandlers } from "./siteArticles";

const dev = {
  running: false,
  logs: ["hugo v0.139.4+extended windows/amd64 BuildDate=unknown", "Using config file: hugo.toml"],
};

function devStatus(): {
  state: "running" | "stopped";
  url: string | null;
  pid: number | null;
  port: number;
} {
  return {
    state: dev.running ? "running" : "stopped",
    url: dev.running ? "http://127.0.0.1:1313" : null,
    pid: dev.running ? 42880 : null,
    port: 1313,
  };
}

function configFileInfos() {
  const specs = [
    { path: "hugo.toml", format: "toml", role: "site", parse: "strict" },
    { path: "data/authors.yml", format: "yaml", role: "data", parse: "heuristic" },
    { path: "data/friends.yml", format: "yaml", role: "data", parse: "heuristic" },
    { path: "data/tags.yml", format: "yaml", role: "data", parse: "heuristic" },
  ];
  return specs.map((item) => ({
    ...item,
    writable: true,
    bytes: (readVfs(joinPath(BLOG_ROOT, item.path)) ?? "").length,
  }));
}

function defaultConfigText(file: string): string {
  if (file === "hugo.toml") return HUGO_TOML;
  if (file.endsWith("authors.yml")) return AUTHORS_YML;
  if (file.endsWith("tags.yml")) return TAGS_YML;
  return FRIENDS_YML;
}

function readConfigFile(args: IpcArgs): string {
  const file = str(args.file);
  return readVfs(joinPath(BLOG_ROOT, file)) ?? defaultConfigText(file);
}

function writeConfigFile(args: IpcArgs): {
  applied: boolean;
  line: number | null;
  reason: string | null;
} {
  writeVfs(joinPath(BLOG_ROOT, str(args.file)), str(args.text));
  return { applied: true, line: 1, reason: null };
}

function emitTaskLater(): void {
  const batches = [
    { delay: 120, line: "Start building sites ...\nHugo Deploying | EN\n", percent: 20 },
    {
      delay: 550,
      line: "Building sites for language zh-CN ...\n  Processed images | 18\n",
      percent: 55,
    },
    {
      delay: 1100,
      line: "Rendering pages in parallel (8 workers)\n  Built 14 pages, 32 taxonomies\n",
      percent: 90,
    },
  ];
  for (const batch of batches) {
    window.setTimeout(() => {
      emitDemoEvent("site://task", {
        id: 9001,
        state: "running",
        percent: batch.percent,
        message: null,
        detail: null,
        line: batch.line,
      });
    }, batch.delay);
  }
  window.setTimeout(() => {
    emitDemoEvent("site://task", {
      id: 9001,
      state: "done",
      percent: 100,
      message: null,
      detail: "0.51s",
      line: "Total in 512 ms\n",
    });
  }, 1650);
}

const devHandlers: Record<string, CommandHandler> = {
  dev_command: () => ({
    display: "hugo server -D --port 1313",
    program: "hugo",
    args: ["server", "-D", "--port", "1313"],
    port: 1313,
    tool: "hugo",
    available: true,
    needs_install: false,
  }),
  site_scripts: () => [
    { id: "build", display: "hugo --minify", kind: "build" },
    { id: "drafts", display: "hugo server -D -p 1313", kind: "server" },
    { id: "check", display: "hugo --printI18nWarnings", kind: "check" },
  ],
  dev_run_task: () => {
    emitTaskLater();
    return { applied: true, reason: null, job: 9001 };
  },
  dev_start: () => {
    dev.running = true;
    dev.logs = [
      "hugo v0.139.4+extended windows/amd64 BuildDate=unknown",
      "Using config file: hugo.toml",
      "Environment: development",
      "Running in Fast Render mode. For full rebuild pass --noFastRender",
      "Web Server is available at http://127.0.0.1:1313/ (bind address 127.0.0.1)",
      "Built in 42 ms (pages: 14, drafts: 2)",
    ];
    window.setTimeout(() => emitDemoEvent("dev://status", devStatus()), 120);
    return devStatus();
  },
  dev_stop: () => {
    dev.running = false;
    dev.logs.push("Stopping server...");
    window.setTimeout(() => emitDemoEvent("dev://status", devStatus()), 120);
    return devStatus();
  },
  dev_status: () => devStatus(),
  dev_log: () => dev.logs,
  dev_frame_blocked: () => false,
  preview_proxy: () => `${window.location.origin}${import.meta.env.BASE_URL}demo-preview/`,
  preview_path: () => "/",
};

export const siteHandlers: Record<string, CommandHandler> = {
  ...articleHandlers,
  ...devHandlers,
  detect_site: (args) => (canonPath(str(args.path)) === BLOG_ROOT ? HUGO_PROFILE : null),
  site_config: () => siteConfigEntries(),
  site_patch_config: (args) => patchTomlKey(str(args.key), str(args.value)),
  site_config_files: () => configFileInfos(),
  site_read_config: (args) => readConfigFile(args),
  site_write_config: (args) => writeConfigFile(args),
  site_data: () => siteDataFiles(),
  site_patch_data: (args) =>
    patchDataField(str(args.file), str(args.entry), str(args.field), str(args.value)),
  site_themes: () => siteThemesList(),
  site_theme_switch: (args) => patchTomlKey("theme", str(args.name)),
  site_theme_remove: (args) => `themes/${str(args.name)}`,
  site_theme_install: () => ({ applied: true, reason: null, job: 9002 }),
  site_theme_update: () => ({ applied: true, reason: null, job: 9003 }),
  site_theme_cancel: () => true,
  site_git_available: () => true,
  site_check: () => computeSiteIssues(),
  site_create: () => ({ root: BLOG_ROOT, framework: "hugo", files: 6 }),
  asset_probe: (args) => {
    const p = str(args.path);
    return existsVfs(p) ? (readVfs(p)?.length ?? 0) : null;
  },
  notes_index_open: () => ({
    state: "ready",
    rev: 1,
    notes: 32,
    links: 120,
    root: null,
    builtAt: Date.now(),
  }),
  notes_index_rebuild: () => ({
    state: "ready",
    rev: 2,
    notes: 32,
    links: 120,
    root: null,
    builtAt: Date.now(),
  }),
  notes_index_close: () => null,
  site_asset_dirs: (args) =>
    canonPath(str(args.path)) === BLOG_ROOT
      ? [{ path: "static/images", url: "/images", exists: true, recommended: true }]
      : [],
};
