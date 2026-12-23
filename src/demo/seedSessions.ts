import { BLOG_ROOT, SIMPLE_ROOT, joinPath } from "./paths";
import { readVfs } from "./vfs";
import { DEMO_NOTE_FILES } from "./notesContent";
import type { ModeSession, TabState } from "../app/modes/types";
import type { NotesTab, NotesWorkspace } from "../notes/store/types";

const SESSIONS_KEY = "talc.sessions.v3";
const NOTES_WS_KEY = "talc.notes.workspace.v1";

function makeTab(
  id: string,
  path: string,
  view: "source" | "hybrid" | "wysiwyg",
  text?: string,
): TabState {
  const body = text ?? readVfs(path) ?? "";
  return {
    id,
    path,
    text: body,
    saved: body,
    dirty: false,
    external: false,
    scroll: 0,
    group: "main",
    view,
  };
}

function sessionFromTabs(root: string, tabs: TabState[], extra: Partial<ModeSession>): ModeSession {
  const active = tabs[0];
  return {
    root,
    tabs,
    layout: { kind: "leaf", id: "main", tabs: tabs.map((t) => t.id), active: active?.id ?? null },
    activeLeaf: "main",
    activeTab: active?.id ?? "",
    docPath: active?.path ?? null,
    text: active?.text ?? "",
    saved: active?.text ?? "",
    dirty: false,
    view: "hybrid",
    tool: "",
    panelOpen: true,
    aside: "",
    asideOpen: true,
    reload: 0,
    reloadTab: "",
    scroll: 0,
    previews: { main: { open: true, size: 420, height: 260 } },
    external: false,
    ...extra,
  };
}

export function curatedBlogSession(): ModeSession {
  const primary = makeTab(
    "t-blog-1",
    joinPath(BLOG_ROOT, "content/posts/fifteen-minute-city.md"),
    "hybrid",
  );
  const t2 = makeTab("t-blog-2", joinPath(BLOG_ROOT, "content/posts/street-frontage.md"), "source");
  const t3 = makeTab("t-blog-3", joinPath(BLOG_ROOT, "content/posts/notes-to-essay.md"), "wysiwyg");
  const draft = makeTab(
    "t-blog-4",
    joinPath(BLOG_ROOT, "content/posts/lane-memory-draft.md"),
    "source",
  );
  return sessionFromTabs(BLOG_ROOT, [primary, t2, t3, draft], {
    tool: "articles",
    panelOpen: true,
    view: "source",
  });
}

export function curatedSimpleSession(): ModeSession {
  const p1 = makeTab("t-simple-1", joinPath(SIMPLE_ROOT, "散步笔记.md"), "wysiwyg");
  const p2 = makeTab("t-simple-2", joinPath(SIMPLE_ROOT, "周末桌面整理清单.md"), "hybrid");
  return sessionFromTabs(SIMPLE_ROOT, [p1, p2], {
    tool: "",
    panelOpen: false,
    asideOpen: false,
    view: "wysiwyg",
    previews: { main: { open: false, size: 440, height: 260 } },
  });
}

function notesTab(id: string, path: string, mode: "source" | "hybrid" | "wysiwyg"): NotesTab {
  const text = DEMO_NOTE_FILES.find((item) => item.path === path)?.text ?? "";
  return {
    id,
    path,
    kind: "note",
    text,
    saved: text,
    dirty: false,
    stale: false,
    external: false,
    mode,
    encoding: "utf-8",
    scroll: 0,
    cursor: null,
    pinned: id === "nt-1",
    lastActive: Date.now() - Number(id.slice(3)),
  };
}

export function seedCuratedSessions(): void {
  const blog = curatedBlogSession();
  const simple = curatedSimpleSession();
  window.localStorage.setItem(SESSIONS_KEY, JSON.stringify({ blog, simple }));

  const tabs: Record<string, NotesTab> = {};
  const order = [
    notesTab("nt-1", "首页.md", "wysiwyg"),
    notesTab("nt-2", "城市/十五分钟生活圈.md", "hybrid"),
    notesTab("nt-3", "项目/城市系列专栏.md", "source"),
  ];
  for (const t of order) tabs[t.id] = t;
  const workspace: NotesWorkspace = {
    version: 1,
    vault: "demo://vault",
    layout: { kind: "leaf", id: "leaf-main", tabs: order.map((t) => t.id), active: "nt-1" },
    tabs,
    activeLeaf: "leaf-main",
    left: { open: true, width: 268, view: "files" },
    right: { open: true, width: 300, view: "backlinks" },
    preview: { open: true, width: 380, height: 260 },
    ribbon: "files",
    statusBar: true,
  };
  window.localStorage.setItem(NOTES_WS_KEY, JSON.stringify(workspace));
  window.localStorage.setItem("talc.notes.migrated.v1", "1");
}
