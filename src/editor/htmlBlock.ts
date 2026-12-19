import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import { sanitizeBlock } from "../ext/htmlRules";
import { hydrateImages } from "../preview/images";
import { resolveAsset } from "./assets";
import { cssLength, ghModeClass, htmlBlockKind } from "./htmlTags";
import { isHtmlRevealed, revealHtml } from "./htmlReveal";
import { notePathReader } from "./notePath";
import { TableWidget } from "./table/view";
import type { TableLinkOptions } from "./table/inline";
import { scanHtmlTable } from "./table/html";

export { htmlBlockKind };

/** 一段 HTML 块的整块装饰：表格交给可编辑网格，其余 HTML 交给只读块 widget。
 *  正露着源码时返回 null，让逐行标签处理接管。 */
export function htmlBlockDecoration(
  state: EditorState,
  from: number,
  to: number,
  links: TableLinkOptions,
): Range<Decoration> | null {
  if (isHtmlRevealed(state, from, to)) return null;
  const raw = state.doc.sliceString(from, to);
  const kind = htmlBlockKind(raw);
  if (kind === "table") {
    const grid = scanHtmlTable(raw);
    if (!grid) return null;
    return Decoration.replace({
      block: true,
      widget: new TableWidget(grid, { syntax: "html", from, to, source: raw, links }),
      atomic: true,
    }).range(from, to);
  }
  if (kind !== "html") return null;
  const base = state.facet(notePathReader)();
  return Decoration.replace({
    block: true,
    widget: new HtmlBlockWidget(raw, from, to, base),
    atomic: true,
  }).range(from, to);
}

/** 原始 HTML 块在直观 / 混合模式下的呈现。
 *
 *  逐行加行内样式做不到 HTML 的排版语义：`<p align="center">` 里几张
 *  徽章各占一行、`<br>` 不会真的换行。这里把整块按白名单重建后交给浏览器
 *  排版，和预览 / GitHub README 看起来一致；点一下块内空白或文字就露出
 *  源码（压暗显示），光标移走自动收起。 */
export class HtmlBlockWidget extends WidgetType {
  constructor(
    private readonly raw: string,
    private readonly from: number,
    private readonly to: number,
    private readonly base: string,
  ) {
    super();
  }

  override eq(other: HtmlBlockWidget): boolean {
    return (
      other.raw === this.raw &&
      other.from === this.from &&
      other.to === this.to &&
      other.base === this.base
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const host = document.createElement("div");
    host.className = "cm-html-block";
    // `.cm-content` 是 pre-wrap：HTML 块里的换行与缩进必须按普通 HTML 折叠
    host.style.whiteSpace = "normal";
    host.style.margin = "0";
    host.innerHTML = sanitizeBlock(this.raw);
    const base = this.base || view.state.facet(notePathReader)();
    prepareImages(host, base);
    styleBlock(host);
    hydrateImages(host, base, () => view.requestMeasure());
    host.addEventListener("mousedown", (event) => this.reveal(event, view));
    return host;
  }

  /** 点块内非链接区域（或普通左键点链接）：露出源码就地编辑。 */
  private reveal(event: MouseEvent, view: EditorView): void {
    if (event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    const anchor = target?.closest("a[href]");
    if (anchor && (event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    view.dispatch({
      selection: { anchor: this.from },
      effects: revealHtml.of({ from: this.from, to: this.to }),
    });
    view.focus();
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** 地址解析 + 尺寸规范化：`width="100%"` 转成 CSS，`#gh-*-mode-only`
 *  挂上明暗模式类。真正的加载 / 失败占位交给 `hydrateImages`。 */
function prepareImages(host: HTMLElement, base: string): void {
  for (const img of host.querySelectorAll("img")) {
    const raw = img.getAttribute("src") ?? "";
    if (!raw) continue;
    const mode = ghModeClass(raw);
    if (mode) img.classList.add(mode);
    img.setAttribute("data-talc-src", raw);
    const width = cssLength(img.getAttribute("width"));
    const height = cssLength(img.getAttribute("height"));
    if (width) img.style.width = width;
    if (height) img.style.height = height;
    if (width || height) {
      img.removeAttribute("width");
      img.removeAttribute("height");
    }
    img.style.maxWidth = "100%";
    if (!height) img.style.height = "auto";
    img.setAttribute("src", resolveAsset(raw, { base }));
  }
}

/** 行内样式补齐：编辑器里没有 `.pv` 那套排版，HTML 块自带标签的默认
 *  间距会让高度图算不准，链接 / 行内代码也要和正文同一个语言。 */
function styleBlock(host: HTMLElement): void {
  for (const el of host.querySelectorAll<HTMLElement>(
    "p,div,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,li,pre,figure,figcaption,table,tr,td,th",
  )) {
    el.style.margin = "0";
  }
  for (const a of host.querySelectorAll<HTMLAnchorElement>("a")) {
    a.style.color = "var(--accent)";
    a.style.textDecoration = "underline";
    a.style.textUnderlineOffset = "2px";
  }
  for (const code of host.querySelectorAll<HTMLElement>("code")) {
    code.style.fontFamily = "var(--font-source)";
    code.style.fontSize = "0.88em";
    code.style.color = "var(--accent)";
    code.style.background = "var(--accent-soft)";
    code.style.borderRadius = "var(--r-sm)";
    code.style.padding = "0.1em 0.32em";
  }
}
