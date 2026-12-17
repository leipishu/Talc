/** 导出弹窗左侧预览：把后端渲染好的 HTML 塞进 Shadow DOM。
 *
 *  - HTML：直接按导出的样式滚动展示；
 *  - Word / PDF：按纸张尺寸与页边距在浏览器里分页，页面之间留缝，像翻页；
 *  - 样式全部在 Shadow DOM 内，不会污染应用外壳，也不会被外壳的暗色覆盖。 */

export interface PreviewMountOptions {
  mode: "html" | "page";
  pageNumbers: boolean;
  paper: "a4" | "letter";
  marginMm: number;
  scale: number;
  lineHeight: number;
  imageWidth: number;
}

export interface PreviewLayout {
  scale: number;
  lineHeight: number;
  imageWidth: number;
}

const MM = 96 / 25.4;
const PAGES: Record<"a4" | "letter", { w: number; h: number }> = {
  a4: { w: 210 * MM, h: 297 * MM },
  letter: { w: 216 * MM, h: 279 * MM },
};

const HTML_OVERRIDE = `
.exp-doc { min-height: 100%; padding: 28px 22px 40px !important; box-sizing: border-box; }
.exp-doc .doc { max-width: none !important; }
`;

const PAGE_OVERRIDE = `
.exp-doc { background: transparent !important; padding: 0 !important; min-height: 0 !important; }
.exp-doc .doc { max-width: none !important; margin: 0 !important; }
.exp-pages { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 18px 10px 28px; }
.exp-page { position: relative; box-sizing: border-box; width: var(--page-w); min-height: var(--page-h);
  padding: var(--page-pad); background: var(--paper); color: var(--ink);
  box-shadow: 0 0 0 1px var(--stroke), 0 2px 10px rgba(0, 0, 0, 0.08); }
.exp-page__content { display: flow-root; min-height: var(--content-h); }
.exp-page__content > *:first-child { margin-top: 0; }
.exp-page__content > *:last-child { margin-bottom: 0; }
.exp-page__num { position: absolute; left: 0; right: 0; bottom: calc(var(--page-pad) * 0.45);
  text-align: center; font-size: 11px; color: var(--muted); }
`;

/** 导出的样式是给整页 HTML 写的（`:root` / `html` / `body`）；Shadow DOM 里没有
 *  这些元素，统一改写到 `.exp-doc` 包裹层上。 */
function scopeCss(css: string): string {
  return css
    .replace(/:root/g, ".exp-doc")
    .replace(/(^|[\s,}])html(?=[\s,{])/g, "$1.exp-doc")
    .replace(/(^|[\s,}])body(?=[\s,{])/g, "$1.exp-doc");
}

function sourceContent(doc: Document): HTMLElement {
  const article = doc.querySelector<HTMLElement>(".doc");
  return article ?? doc.body;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 行高 / 字号缩放 / 图片宽度在预览里只改 CSS 变量：不用重新请求后端，
 *  HTML 预览即时生效，Word/PDF 重分页时也复用同一份已解析 DOM。 */
function varsCss(layout: PreviewLayout): string {
  const scale = clamp(layout.scale, 0.85, 1.25);
  const bodyPt = Math.round(10.5 * scale * 10) / 10;
  const codePt = Math.round(9.0 * scale * 10) / 10;
  const line = (1.68 * clamp(layout.lineHeight, 0.85, 1.35)).toFixed(2);
  const width = clamp(layout.imageWidth, 40, 100).toFixed(0);
  return (
    `.exp-doc { --body: ${((bodyPt * 4) / 3).toFixed(1)}px !important;` +
    ` --code: ${((codePt * 4) / 3).toFixed(1)}px !important;` +
    ` --line: ${line} !important; --image-width: ${width}% !important; }`
  );
}

interface ParsedPreview {
  html: string;
  css: string;
  content: HTMLElement;
}

let parsedCache: ParsedPreview | null = null;

function prepare(html: string): ParsedPreview {
  if (parsedCache?.html === html) return parsedCache;
  const doc = new DOMParser().parseFromString(html, "text/html");
  parsedCache = {
    html,
    css: scopeCss(doc.querySelector("style")?.textContent ?? ""),
    content: sourceContent(doc),
  };
  return parsedCache;
}

export function releasePreviewCache(): void {
  parsedCache = null;
}

function varsStyle(layout: PreviewLayout): HTMLStyleElement {
  const style = document.createElement("style");
  style.dataset.expVars = "";
  style.textContent = varsCss(layout);
  return style;
}

export function updatePreviewVars(host: HTMLElement, layout: PreviewLayout): void {
  const style = host.shadowRoot?.querySelector<HTMLStyleElement>("style[data-exp-vars]");
  if (style) style.textContent = varsCss(layout);
}

function mountHtml(shadow: ShadowRoot, parsed: ParsedPreview, options: PreviewMountOptions): void {
  const style = document.createElement("style");
  style.textContent = `${parsed.css}${HTML_OVERRIDE}`;
  const root = document.createElement("div");
  root.className = "exp-doc";
  root.append(...Array.from(parsed.content.childNodes, (node) => node.cloneNode(true)));
  shadow.replaceChildren(style, varsStyle(options), root);
}

function pageSize(options: PreviewMountOptions): {
  w: number;
  h: number;
  pad: number;
  contentH: number;
} {
  const size = PAGES[options.paper];
  const pad = options.marginMm * MM;
  const footer = options.pageNumbers ? 24 : 0;
  return { ...size, pad, contentH: Math.max(80, size.h - pad * 2 - footer) };
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

interface PageBox {
  page: HTMLElement;
  content: HTMLElement;
}

function newPage(pages: HTMLElement): PageBox {
  const page = document.createElement("div");
  page.className = "exp-page";
  const content = document.createElement("div");
  content.className = "exp-page__content";
  page.append(content);
  pages.append(page);
  return { page, content };
}

function fitPages(pages: HTMLElement, host: HTMLElement, width: number): void {
  const avail = Math.max(120, host.clientWidth - 20);
  pages.style.setProperty("zoom", String(Math.min(1, Math.max(0.35, avail / width))));
}

function numberPages(pages: HTMLElement): void {
  pages.querySelectorAll<HTMLElement>(".exp-page").forEach((page, index) => {
    const num = document.createElement("div");
    num.className = "exp-page__num";
    num.textContent = String(index + 1);
    page.append(num);
  });
}

/** 代码块在 HTML 里已经按行输出成块级 span，这里按行切成多个 `<pre>` 碎片。
 *  每片复制原 pre 的底色、边框与圆角；语言标签只留在第一片，避免每页重复。 */
function splitPre(pages: HTMLElement, box: PageBox, pre: HTMLElement, contentH: number): PageBox {
  const code = pre.querySelector("code");
  const lines = code ? Array.from(code.children) : [];
  if (lines.length < 2) return box;

  let target = box;
  target.content.removeChild(pre);
  let first = true;
  for (const line of lines) {
    const shell = pre.cloneNode(false) as HTMLElement;
    shell.replaceChildren();
    if (first) {
      const lang = pre.querySelector(":scope > .code-lang");
      if (lang) shell.append(lang.cloneNode(true));
    }
    const body = document.createElement("code");
    body.append(line.cloneNode(true));
    shell.append(body);

    const used = target.content.getBoundingClientRect().height;
    target.content.append(shell);
    if (
      used + shell.getBoundingClientRect().height > contentH + 1 &&
      target.content.childNodes.length > 1
    ) {
      target.content.removeChild(shell);
      target = newPage(pages);
      const fragment = pre.cloneNode(false) as HTMLElement;
      fragment.replaceChildren();
      const fragmentBody = document.createElement("code");
      fragmentBody.append(line.cloneNode(true));
      fragment.append(fragmentBody);
      target.content.append(fragment);
    }
    first = false;
  }
  return target;
}

function placeBlock(pages: HTMLElement, box: PageBox, node: Element, contentH: number): PageBox {
  box.content.append(node);
  const tooTall = box.content.getBoundingClientRect().height > contentH + 1;
  if (!tooTall) return box;
  if (box.content.childNodes.length <= 1) {
    // 单个块超高时，代码块可以拆成多页；其它块（表格、图片）仍整块挪到下一页
    return node instanceof HTMLElement && node.tagName === "PRE"
      ? splitPre(pages, box, node, contentH)
      : box;
  }
  box.content.removeChild(node);
  const next = newPage(pages);
  // 新页上再判一次：超高块整块挪过去之后仍要拆，否则预览里还是一块到底
  return placeBlock(pages, next, node, contentH);
}

/** 分页渲染按块分批推进：大文档不会一口气占住主线程，切换选项/关弹窗都能立刻响应。 */
function mountPages(
  shadow: ShadowRoot,
  host: HTMLElement,
  parsed: ParsedPreview,
  options: PreviewMountOptions,
): () => void {
  let cancelled = false;
  let observer: ResizeObserver | null = null;
  const style = document.createElement("style");
  style.textContent = `${parsed.css}${PAGE_OVERRIDE}`;
  const root = document.createElement("div");
  root.className = "exp-doc";
  const pages = document.createElement("div");
  pages.className = "exp-pages";
  root.append(pages);
  const size = pageSize(options);
  pages.style.setProperty("--page-w", `${size.w}px`);
  pages.style.setProperty("--page-h", `${size.h}px`);
  pages.style.setProperty("--page-pad", `${size.pad}px`);
  pages.style.setProperty("--content-h", `${size.contentH}px`);
  shadow.replaceChildren(style, varsStyle(options), root);

  fitPages(pages, host, size.w);
  observer = new ResizeObserver(() => fitPages(pages, host, size.w));
  observer.observe(host);

  const nodes = Array.from(parsed.content.children, (node) => node.cloneNode(true) as Element);
  let current = newPage(pages);
  let index = 0;
  const chunk = (): void => {
    if (cancelled) return;
    const end = Math.min(nodes.length, index + 8);
    for (; index < end; index += 1) {
      const node = nodes[index];
      if (node) current = placeBlock(pages, current, node, size.contentH);
    }
    if (index < nodes.length) {
      void nextFrame().then(chunk);
      return;
    }
    if (options.pageNumbers) numberPages(pages);
  };
  chunk();
  return () => {
    cancelled = true;
    observer?.disconnect();
    observer = null;
  };
}

export function mountPreview(
  host: HTMLElement,
  html: string,
  options: PreviewMountOptions,
): () => void {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const parsed = prepare(html);
  if (options.mode === "html") {
    mountHtml(shadow, parsed, options);
    return () => undefined;
  }
  return mountPages(shadow, host, parsed, options);
}
