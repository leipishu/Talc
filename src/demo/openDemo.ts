import type { ModeId } from "../app/modes/types";
import { BLOG_ROOT, DEMO_NOTES_ROOT, SIMPLE_ROOT, joinPath } from "./paths";

const BLOG_OPEN_ORDER = [
  "content/posts/street-frontage.md",
  "content/posts/notes-to-essay.md",
  "content/posts/fifteen-minute-city.md",
];

async function openBlogDemo(): Promise<void> {
  const s = await import("../app/modes/store");
  const doc = await import("../app/document");
  s.enterRoute("blog");
  s.resetRoot("blog", BLOG_ROOT);
  s.patch("blog", { view: "source", tool: "articles", panelOpen: true });
  s.patchPreview("blog", "main", { open: true, size: 420 });
  for (const rel of BLOG_OPEN_ORDER) await doc.readInto(rel);
}

async function openSimpleDemo(): Promise<void> {
  const s = await import("../app/modes/store");
  const doc = await import("../app/document");
  s.enterRoute("simple");
  s.resetRoot("simple", SIMPLE_ROOT);
  s.patch("simple", { view: "wysiwyg", tool: "", panelOpen: false });
  s.patchPreview("simple", "main", { open: false });
  await doc.readInto(joinPath(SIMPLE_ROOT, "周末桌面整理清单.md"));
  await doc.readInto(joinPath(SIMPLE_ROOT, "散步笔记.md"));
}

async function openNotesDemo(): Promise<void> {
  const io = await import("../notes/io");
  const ws = await import("../notes/store/workspace");
  const onboarding = await import("../notes/onboarding/store");
  const s = await import("../app/modes/store");
  io.openVault(DEMO_NOTES_ROOT);
  onboarding.markOnboardingDone();
  s.enterRoute("notes");
  ws.setWorkspace("left", { open: true, view: "files" });
  ws.setWorkspace("right", { open: true, width: 300, view: "backlinks" });
  await io.loadInto("城市/十五分钟生活圈.md");
  await io.loadInto("项目/城市系列专栏.md");
  await io.loadInto("首页.md");
}

export async function openDemoWorkspace(mode: ModeId): Promise<void> {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("demo", mode);
    window.history.replaceState(null, "", url.toString());
  } catch {
    // history 写入失败不影响演示内容切换
  }
  if (mode === "notes") await openNotesDemo();
  else if (mode === "simple") await openSimpleDemo();
  else await openBlogDemo();
}
