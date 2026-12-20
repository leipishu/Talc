import { setNoteEmbedHost } from "../../app/embedHost";
import type { NoteEmbedAsk, NoteEmbedResult } from "../../app/embedHost";
import { splitFrontMatter } from "../../doc/frontmatter";
import { featuresOf } from "../../ext/features";
import { renderLabels } from "../../i18n/callouts";
import { loadRenderer } from "../../preview/renderer";
import { relativeOf } from "../fs";
import { briefOf, resolveTarget, stem } from "../index/lookup";
import { headings } from "../index/api";
import { openPath, openWikiTarget } from "../links/open";
import { workspace } from "../store/workspace";
import { noteText } from "./cache";
import { blockOf, sectionOf } from "./section";

/** 笔记嵌入的宿主实现：解析目标、读正文、切小节、渲染成 HTML。
 *
 *  挂到 `app/embedHost` 的注册表上，编辑器与预览只认那张契约。
 *  这里可以放心 import 笔记模式的东西——它本身就在笔记的包里。 */

function titleOf(path: string): string {
  return briefOf(path)?.title || stem(path);
}

/** `路径#小节`：循环检测的键。同一条笔记的不同小节可以互相嵌，
 *  同一节嵌自己才是循环。 */
function keyOf(path: string, heading: string | null, block: string | null): string {
  if (block) return `${path}#^${block}`;
  return `${path}#${heading ?? ""}`;
}

async function load(ask: NoteEmbedAsk): Promise<NoteEmbedResult> {
  const root = workspace.vault;
  if (!root) return { ok: false, reason: "host", title: ask.target };

  const target = ask.target.trim();
  const from = ask.from ? relativeOf(root, ask.from) : "";
  const path = target ? resolveTarget(ask.from, target) : from;
  if (!path) return { ok: false, reason: "missing", title: target };

  const key = keyOf(path, ask.heading, ask.block);
  // 一级嵌入的宿主文档本身也要进链：`A` 里嵌 `![[A]]` 立刻就是循环
  const stack = ask.depth === 0 ? [...ask.stack, `${from}#`] : ask.stack;
  if (stack.includes(key)) return { ok: false, reason: "cycle", title: titleOf(path) };

  let text: string;
  try {
    text = await noteText(root, path);
  } catch {
    return { ok: false, reason: "unreadable", title: titleOf(path) };
  }

  const body = splitFrontMatter(text).body;
  const slice = ask.block
    ? blockOf(body, ask.block)
    : ask.heading
      ? sectionOf(body, ask.heading)
      : body;
  if (slice === null) return { ok: false, reason: "section", title: titleOf(path) };

  const renderer = await loadRenderer();
  const html = renderer.renderNoteBody(slice, featuresOf("notes"), path, renderLabels());
  const title = ask.heading ? `${titleOf(path)} › ${ask.heading}` : titleOf(path);
  return { ok: true, path, key, title, html };
}

/** 打开嵌入指向的笔记；带小节时滚到那一节。解析不到就按同名新建，
 *  与正文里点未解析的双链是同一套行为。 */
async function openRef(ask: {
  from: string;
  target: string;
  heading: string | null;
}): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  const target = ask.target.trim();
  const path = target ? resolveTarget(ask.from, target) : relativeOf(root, ask.from);
  if (!path) {
    await openWikiTarget(target);
    return;
  }

  let line = 1;
  if (ask.heading) {
    const list = await headings(root, path).catch(() => []);
    const wanted = ask.heading.trim().toLowerCase();
    const hit = list.find((item) => item.text.trim().toLowerCase() === wanted);
    if (hit) line = hit.line;
  }
  await openPath(path, line);
}

/** 嵌进来的正文里点了 `[[目标#小节]]`：拆成两段再走同一条路。 */
function openWiki(from: string, target: string): void {
  const at = target.indexOf("#");
  const name = (at < 0 ? target : target.slice(0, at)).trim();
  const heading = at < 0 ? null : target.slice(at + 1).trim() || null;
  void openRef({ from, target: name, heading });
}

setNoteEmbedHost({
  load,
  openRef: (ask) => void openRef(ask),
  openWiki,
});
