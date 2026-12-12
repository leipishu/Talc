import { hoverTooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { noteEmbedHost } from "../app/embedHost";
import { buildEmbedCard, fillNoteEmbed } from "../preview/embeds";
import { scanEmbeds } from "./embedScan";
import type { NoteRef } from "./embedRef";
import { notePathReader } from "./notePath";

/** 浮窗的最大高度：标题 + 一段正文。用来**先**决定展开方向，与图片悬停同一套。 */
const MAX_HEIGHT = 420;

/** 源码模式：鼠标停在 `![[某篇笔记]]` 上时，把嵌入的内容摊开看一眼。
 *
 *  源码模式不渲染嵌入（那是混合与直观两档的事），但"这条嵌入指向谁、里面有什么"
 *  总不能先切视图。认法复用 `scanEmbeds`，渲染复用 `fillNoteEmbed`——
 *  与正文里的卡片是同一份内容，不会出现"悬停看到的和点进去看到的不一样"。
 *
 *  博客与简单模式没有库，也就没有宿主：直接不给浮窗，保持纯文本。 */
export function noteHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      if (!noteEmbedHost()) return null;

      const line = view.state.doc.lineAt(pos);
      const hit = scanEmbeds(view.state, { from: line.from, to: line.to }).find(
        (ref) => ref.kind === "note" && pos >= ref.from && pos <= ref.to,
      );
      if (!hit || hit.kind !== "note") return null;

      const from = view.state.facet(notePathReader)();
      const coords = view.coordsAtPos(hit.from);
      // 上方够放就朝上；不够就朝下（贴顶的行只能往下展开）
      const above = coords ? coords.top >= MAX_HEIGHT : true;
      return {
        pos: hit.from,
        end: hit.to,
        above,
        strictSide: true,
        create: () => ({ dom: card(hit, from) }),
      };
    },
    { hoverTime: 260 },
  );
}

/** 浮窗内容：与正文里的嵌入卡同一套结构，只是不带折叠按钮（鼠标一动就收起来）。 */
function card(ref: NoteRef, from: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "cm-imghover";

  const embed = buildEmbedCard({ fold: false });
  embed.classList.add("is-hover");
  void fillNoteEmbed(embed, {
    from,
    target: ref.target,
    heading: ref.heading,
    block: ref.block,
    alias: ref.alias,
    depth: 0,
    stack: [],
  });
  box.append(embed);
  return box;
}
