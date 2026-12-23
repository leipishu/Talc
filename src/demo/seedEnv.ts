import { seedBlogVfs } from "./blogData";
import { SIMPLE_ROOT, joinPath } from "./paths";
import { seedVfsFile } from "./vfs";
import {
  DEMO_NOTE_FILES,
  DEMO_ATTACHMENT_FILES,
  DEMO_BOOKMARKS,
  DEMO_RECENT,
} from "./notesContent";
import { seedDemoSnapshots } from "./snapshots";
import { seedDemoFiles } from "../notes/demo";
import { themePreviewUrl } from "./assets";
import simpleWalk from "./content/simple/散步笔记.md?raw";
import simpleDesk from "./content/simple/周末桌面整理清单.md?raw";

export const SIMPLE_FILES: [string, string][] = [
  [joinPath(SIMPLE_ROOT, "散步笔记.md"), simpleWalk],
  [joinPath(SIMPLE_ROOT, "周末桌面整理清单.md"), simpleDesk],
];

function seedSimpleFiles(): void {
  for (const [path, text] of SIMPLE_FILES) seedVfsFile(path, text);
}

function seedNotesConfig(): void {
  const key = "talc.notes.config.v2";
  let map: Record<string, unknown>;
  try {
    map = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
  } catch {
    map = {};
  }
  map["demo://vault"] = {
    version: 2,
    dailyDir: "日记",
    dailyFormat: "YYYY-MM-DD",
    dailyTemplate: "模板/日记模板.md",
    templateDir: "模板",
    newNoteLocation: "root",
    newNoteDir: "",
    archiveDirs: ["归档"],
    attachmentDir: "附件",
    notesView: "hybrid",
    statusBar: true,
    graphOrphans: true,
    graphUnresolved: true,
    autosaveDelayMs: 1200,
  };
  window.localStorage.setItem(key, JSON.stringify(map));
}

const MARKET_THEMES = [
  {
    name: "PaperMod",
    repo: "adityatelange/hugo-PaperMod",
    summary: "简洁、快速、响应式的 Hugo 博客主题，支持暗色与目录导航",
    stars: 11200,
    license: "MIT",
    bg: "#ffffff",
    ink: "#1d1d1f",
    accent: "#5e7a66",
  },
  {
    name: "Stack",
    repo: "CaiJimmy/hugo-theme-stack",
    summary: "卡片式布局与侧边栏信息架构，适合写作者与作品集",
    stars: 6800,
    license: "GPL-3.0",
    bg: "#f3f4f6",
    ink: "#222831",
    accent: "#4b7d67",
  },
  {
    name: "Congo",
    repo: "jpanther/congo",
    summary: "现代化、高度可配置的 Hugo 主题，配色方案丰富",
    stars: 3400,
    license: "MIT",
    bg: "#fbfcfe",
    ink: "#1f2937",
    accent: "#0ea5e9",
  },
  {
    name: "Hugo Themes 索引精选",
    repo: "theNewDynamic/gohugo-theme-ananke",
    summary: "经典多用途主题，内置丰富短代码与页面结构",
    stars: 2100,
    license: "MIT",
    bg: "#f8f5ef",
    ink: "#2d2a26",
    accent: "#b45309",
  },
  {
    name: "Terminal",
    repo: "panr/hugo-theme-terminal",
    summary: "复古终端美学，等宽字体与极简单栏布局",
    stars: 3400,
    license: "MIT",
    bg: "#1b1d1e",
    ink: "#e6e6e6",
    accent: "#33cc33",
  },
  {
    name: "FixIt",
    repo: "Lruihao/FixIt",
    summary: "功能完备的写作者主题，支持图表、公式与代码增强",
    stars: 1900,
    license: "MIT",
    bg: "#ffffff",
    ink: "#2c3e50",
    accent: "#3b82f6",
  },
  {
    name: "LoveIt",
    repo: "dillonzq/LoveIt",
    summary: "优雅排版与丰富组件的 Hugo 主题",
    stars: 5600,
    license: "MIT",
    bg: "#fdfcfa",
    ink: "#262626",
    accent: "#e11d48",
  },
  {
    name: "MemE",
    repo: "memoio/hugo-theme-meme",
    summary: "为极简主义者打造的干净阅读体验",
    stars: 1300,
    license: "MIT",
    bg: "#ffffff",
    ink: "#333333",
    accent: "#5e7a66",
  },
];

function seedMarketCache(): void {
  const items = MARKET_THEMES.map((t) => ({
    id: t.repo,
    name: t.name,
    repo: `https://github.com/${t.repo}`,
    demo: `https://github.com/${t.repo}`,
    license: t.license,
    summary: t.summary,
    target: `themes/${t.name.toLowerCase()}`,
    preview: themePreviewUrl(t.bg, t.ink, t.accent, t.name),
    stars: t.stars,
  }));
  window.localStorage.setItem(
    "talc.market.v5.hugo-theme.topic.1.0",
    JSON.stringify({ at: Date.now(), items, total: items.length, page: 1 }),
  );
}

export function seedDemoEnvironment(): void {
  seedDemoFiles(DEMO_NOTE_FILES, DEMO_ATTACHMENT_FILES);
  seedBlogVfs();
  seedSimpleFiles();
  window.localStorage.setItem(
    "talc.extensions.v1",
    JSON.stringify({
      blog: {
        math: true,
        mermaid: true,
        canvas: true,
        github: true,
        callout: true,
        container: true,
      },
      notes: {
        math: true,
        mermaid: true,
        canvas: true,
        github: true,
        callout: true,
        container: true,
      },
      simple: {
        math: true,
        mermaid: true,
        canvas: true,
        github: true,
        callout: true,
        container: true,
      },
    }),
  );
  window.localStorage.setItem("talc.onboarding.v1", JSON.stringify({ done: true, version: 1 }));
  window.localStorage.setItem("talc.tour.v1", JSON.stringify({ done: true, version: 1 }));
  window.localStorage.setItem(
    "talc.hints.v1",
    JSON.stringify({ link: true, backlinks: true, graph: true }),
  );
  window.localStorage.setItem("talc.notes.migrated.v1", "1");
  seedNotesConfig();
  if (!window.localStorage.getItem("talc.notes.bookmarks.v1")) {
    window.localStorage.setItem("talc.notes.bookmarks.v1", JSON.stringify(DEMO_BOOKMARKS));
  }
  if (!window.localStorage.getItem("talc.notes.recent.v1")) {
    window.localStorage.setItem("talc.notes.recent.v1", JSON.stringify(DEMO_RECENT));
  }
  seedMarketCache();
  seedDemoSnapshots(DEMO_NOTE_FILES);
}
