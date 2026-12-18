import { hoverTooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { assetLabel, resolveAsset } from "./assets";
import { notePathReader } from "./notePath";
import { scanEmbeds } from "./embedScan";
import { failCard } from "./imageFail";

/** 预览卡的最大高度：图片 320 + 文件名与留白。用来**先**决定展开方向。 */
const MAX_HEIGHT = 360;

/** 源码模式：鼠标停在图片链接上时给一张预览。
 *
 *  源码模式不渲染图片，但要判断"这条链接对不对"总不能先切视图。
 *  三种写法（`![]()`、`![[]]`、`@image#`）都由 `scanEmbeds` 认，
 *  所以悬停和渲染认的是同一套规则，不会出现"这里显示、那里不认"。
 *  笔记嵌入（`![[某篇笔记]]`）不在这里：它不是图片，源码模式下保持纯文本。
 *
 *  方向在交给 CodeMirror 之前就算好：它默认先放下面、量完发现放不下再翻到
 *  上面，那一下翻转就是"弹动"。`strictSide` 让它不再自己改主意，空间不够时
 *  宁可把卡片压矮。 */
export function imageHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      const line = view.state.doc.lineAt(pos);
      const hit = scanEmbeds(view.state, { from: line.from, to: line.to }).find(
        (embed) => embed.kind === "image" && pos >= embed.from && pos <= embed.to,
      );
      if (!hit || hit.kind !== "image") return null;

      const coords = view.coordsAtPos(hit.from);
      // 上方够放就朝上；不够就朝下（贴顶的行只能往下展开）
      const above = coords ? coords.top >= MAX_HEIGHT : true;
      const base = view.state.facet(notePathReader)();
      return {
        pos: hit.from,
        end: hit.to,
        above,
        strictSide: true,
        create: () => ({
          dom: preview(hit.src, hit.alt, base, hit.rootRelative),
        }),
      };
    },
    { hoverTime: 220 },
  );
}

/** 预览卡：图片 + 文件名。加载失败就换成同一张占位卡（带重载）。 */
function preview(src: string, alt: string, base: string, rootRelative: boolean): HTMLElement {
  const box = document.createElement("div");
  box.className = "cm-imghover";
  const lookup = { base, rootRelative };

  const show = (): void => {
    const img = document.createElement("img");
    img.alt = alt;
    img.src = resolveAsset(src, lookup);
    img.addEventListener("error", () => {
      box.replaceChildren(failCard({ src, alt, base, rootRelative, retry: show }));
    });

    const name = document.createElement("span");
    name.className = "cm-imghover__name";
    name.textContent = assetLabel(src);
    box.replaceChildren(img, name);
  };

  show();
  return box;
}
