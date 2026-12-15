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

function mountHtml(shadow: ShadowRoot, doc: Document, css: string): void {
  const style = document.createElement("style");
  style.textContent = `${css}${HTML_OVERRIDE}`;
  const root = document.createElement("div");
  root.className = "exp-doc";
  const source = sourceContent(doc);
  root.append(...Array.from(source.childNodes).map((node) => node.cloneNode(true)));
  shadow.replaceChildren(style, root);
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

function mountPages(
  shadow: ShadowRoot,
  host: HTMLElement,
  doc: Document,
  css: string,
  options: PreviewMountOptions,
): () => void {
  const style = document.createElement("style");
  style.textContent = `${css}${PAGE_OVERRIDE}`;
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
  shadow.replaceChildren(style, root);

  const createPage = (): { page: HTMLElement; content: HTMLElement } => {
    const page = document.createElement("div");
    page.className = "exp-page";
    const content = document.createElement("div");
    content.className = "exp-page__content";
    page.append(content);
    pages.append(page);
    return { page, content };
  };

  let current = createPage();
  for (const node of Array.from(sourceContent(doc).children)) {
    current.content.append(node);
    const tooTall = current.content.getBoundingClientRect().height > size.contentH + 1;
    if (tooTall && current.content.childNodes.length > 1) {
      current.content.removeChild(node);
      current = createPage();
      current.content.append(node);
    }
  }

  const list = Array.from(pages.querySelectorAll<HTMLElement>(".exp-page"));
  if (options.pageNumbers) {
    list.forEach((page, index) => {
      const num = document.createElement("div");
      num.className = "exp-page__num";
      num.textContent = String(index + 1);
      page.append(num);
    });
  }

  const fit = (): void => {
    const avail = Math.max(120, host.clientWidth - 20);
    pages.style.setProperty("zoom", String(Math.min(1, Math.max(0.35, avail / size.w))));
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(host);
  return () => observer.disconnect();
}

export function mountPreview(
  host: HTMLElement,
  html: string,
  options: PreviewMountOptions,
): () => void {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const css = scopeCss(doc.querySelector("style")?.textContent ?? "");
  if (options.mode === "html") {
    mountHtml(shadow, doc, css);
    return () => undefined;
  }
  return mountPages(shadow, host, doc, css, options);
}
