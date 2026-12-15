import mermaid from "mermaid";

/** Mermaid 整包很大（含布局引擎），只在真的遇到图表块时才 import 这个模块。
 *  渲染必须串行：`render` 会往 body 里插临时节点，并行调用时 id 与临时节点
 *  会互相踩，报错信息也会张冠李戴。 */
let activeConfig = "";
let queue: Promise<unknown> = Promise.resolve();
let seq = 0;

/** 渲染结果缓存：同一段源码 + 同一主题只算一次。
 *  编辑正文时预览每 160ms 重排一遍，没有缓存的话图会跟着重画。 */
const CACHE = new Map<string, { id: string; svg: string }>();
const CACHE_LIMIT = 24;

const PIE = ["#6f9df0", "#d9a441", "#d9708a", "#4f9d6b", "#8f7bd8"];

/** 从设计令牌取颜色。自定义属性里可能是 `color-mix()`，Mermaid 要的是
 *  能直接画的值，所以只取已经是具体颜色的那几个。 */
function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** 饼图沿用白板的六色预设；超过六块就循环，和图例里的顺序一致。 */
function pieVariables(
  accent: string,
  body: string,
  elevated: string,
  strokeStrong: string,
): Record<string, string> {
  // 第一个扇区用画布默认色（accent），其余按白板调色板的顺序循环
  const palette = [accent, ...PIE];
  const vars: Record<string, string> = {};
  for (let index = 1; index <= 12; index += 1) {
    vars[`pie${index}`] = palette[(index - 1) % palette.length] ?? accent;
  }
  return {
    ...vars,
    pieStrokeColor: elevated,
    pieOuterStrokeColor: strokeStrong,
    pieStrokeWidth: "1px",
    pieOpacity: "0.92",
    pieTitleTextColor: body,
    pieSectionTextColor: token("--text-1", body),
    pieLegendTextColor: body,
  };
}

/** 图表的配色跟应用走：节点用内嵌底色 + 强调色描边，文字用正文色，
 *  连线压低一档。默认的 Mermaid 主题（纯黑方块、亮蓝连线）放在这里太扎眼。 */
function themeVariables(): Record<string, string> {
  const accent = token("--accent", "#93b29a");
  const body = token("--text-body", "#e7e7ec");
  const muted = token("--text-3", "#6e6e73");
  const inset = token("--bg-inset", "rgba(120,120,128,0.2)");
  const elevated = token("--bg-elevated", "#303032");
  const stroke = token("--stroke", "rgba(255,255,255,0.085)");
  const strokeStrong = token("--stroke-strong", "rgba(255,255,255,0.14)");

  return {
    background: "transparent",
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    fontSize: "14px",
    primaryColor: inset,
    primaryTextColor: body,
    primaryBorderColor: accent,
    secondaryColor: inset,
    secondaryTextColor: body,
    secondaryBorderColor: strokeStrong,
    tertiaryColor: inset,
    tertiaryTextColor: body,
    tertiaryBorderColor: stroke,
    mainBkg: inset,
    nodeBorder: accent,
    nodeTextColor: body,
    textColor: body,
    lineColor: muted,
    clusterBkg: "transparent",
    clusterBorder: stroke,
    edgeLabelBackground: elevated,
    titleColor: body,
    actorBkg: inset,
    actorBorder: accent,
    actorTextColor: body,
    signalColor: muted,
    signalTextColor: body,
    labelBoxBkgColor: inset,
    labelBoxBorderColor: accent,
    labelTextColor: body,
    loopTextColor: body,
    noteBkgColor: inset,
    noteBorderColor: strokeStrong,
    noteTextColor: body,
    sectionBkgColor: inset,
    altSectionBkgColor: "transparent",
    gridColor: stroke,
    taskBkgColor: accent,
    taskTextColor: elevated,
    taskTextOutsideColor: body,
    ...pieVariables(accent, body, elevated, strokeStrong),
  };
}

/** 圆角与线宽：Mermaid 自己的样式带 id 选择器，只能靠 !important 压过去。 */
const THEME_CSS = `
  .node rect, .node polygon, .node circle, .node ellipse { rx: 8px !important; ry: 8px !important; }
  .edgePath path, .flowchart-link { stroke-width: 1.4px !important; }
  .label { font-weight: 400 !important; }
`;

function themeName(): string {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** 预览与导出共用一份 Mermaid 全局配置；每次真正 render 之前都要确保配置是
 *  这一趟要的那一份。只按 key 跳过会踩坑：预览把配置切回应用主题后，导出若
 *  以为"上次初始化过"就直接渲染，导出的图会变成深色文字 + 浅色半透明底。 */
function applyConfig(key: string, options: Parameters<typeof mermaid.initialize>[0]): void {
  if (activeConfig === key) return;
  activeConfig = key;
  mermaid.initialize(options);
}

function previewKey(): string {
  return `${themeName()}|${document.documentElement.dataset.accent ?? ""}`;
}

function ensureConfig(): void {
  applyConfig(previewKey(), {
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    themeVariables: themeVariables(),
    themeCSS: THEME_CSS,
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    flowchart: { htmlLabels: true, curve: "basis", padding: 12, useMaxWidth: false },
    // 甘特图默认按窗口宽度铺开（1440），放进笔记栏会横向溢出；收窄到 720
    gantt: { useWidth: 720 },
  });
}

/** Mermaid 算出来的 viewBox 有时比实际内容窄（中文标签测量偏小），
 *  右侧节点会被裁掉。渲染完按真实包围盒重设一次，永远不漏内容。 */
function fit(svg: SVGSVGElement): void {
  const declared = svg.viewBox.baseVal;
  const box = svg.getBBox();
  if (box.width <= 0 || box.height <= 0) return;
  // 只修"略超出"的情况。甘特图的背景/时间轴会把 bbox 撑到几万像素，
  // 而它自己的 viewBox 是对的——数量级不对就按它声明的尺寸定自然大小。
  if (box.width > declared.width * 2 || box.height > declared.height * 2) {
    svg.setAttribute("width", String(Math.ceil(declared.width)));
    svg.setAttribute("height", String(Math.ceil(declared.height)));
    svg.removeAttribute("style");
    return;
  }
  const pad = 6;
  const width = Math.ceil(box.width + pad * 2);
  const height = Math.ceil(box.height + pad * 2);
  svg.setAttribute("viewBox", `${box.x - pad} ${box.y - pad} ${width} ${height}`);
  // 自然尺寸交给 CSS 的 max-width / max-height 收缩，小图不放大
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.removeAttribute("style");
}

async function draw(code: string): Promise<{ id: string; svg: string }> {
  const id = `talc-mermaid-${++seq}`;
  const { svg } = await mermaid.render(id, code);
  return { id, svg };
}

function remember(key: string, value: { id: string; svg: string }): void {
  if (CACHE.size >= CACHE_LIMIT) {
    const oldest = CACHE.keys().next().value;
    if (oldest !== undefined) CACHE.delete(oldest);
  }
  CACHE.set(key, value);
}

export function renderMermaid(code: string): Promise<string> {
  const key = `${previewKey()}\u0000${code}`;
  const hit = CACHE.get(key);
  if (hit) {
    // 同一份 SVG 会在多个位置出现；换一个 id，避免文档里出现重复 id
    const id = `talc-mermaid-${++seq}`;
    return Promise.resolve(hit.svg.replaceAll(hit.id, id));
  }

  const job = queue
    .then(() => {
      // 初始化与 render 放在同一个队列任务里，别的请求插不进来改配置
      ensureConfig();
      return draw(code);
    })
    .then((result) => {
      remember(key, result);
      return result.svg;
    });
  // 队列本身不能因为一次语法错误断掉：后面还有别的图要画
  queue = job.catch(() => undefined);
  return job;
}

/** 挂进 DOM 之后修正视口。必须在插入之后调用：`getBBox` 需要布局。 */
export function fitMermaid(root: ParentNode): void {
  const svg = root.querySelector("svg");
  if (svg instanceof SVGSVGElement) fit(svg);
}

/* ── 导出专用 ───────────────────────────────────────────── */

/** 导出用的固定配色：导出时不该跟着用户当前的深浅色偏好走——
 *  Word/PDF 是打印主题，HTML 由调用方显式指定。 */
const EXPORT_PALETTE = {
  light: {
    body: "#2b2b2e",
    muted: "#6e6e73",
    inset: "#ebebed",
    elevated: "#ffffff",
    accent: "#5e7a66",
    stroke: "rgba(0,0,0,0.10)",
    strokeStrong: "rgba(0,0,0,0.18)",
  },
  dark: {
    body: "#e7e7ec",
    muted: "#9a9aa2",
    inset: "#2a2a2d",
    elevated: "#242426",
    accent: "#93b29a",
    stroke: "rgba(255,255,255,0.10)",
    strokeStrong: "rgba(255,255,255,0.18)",
  },
} as const;

function exportVariables(dark: boolean): Record<string, string> {
  const tone = dark ? EXPORT_PALETTE.dark : EXPORT_PALETTE.light;
  const palette = [tone.accent, ...PIE];
  const pie: Record<string, string> = {};
  for (let index = 1; index <= 12; index += 1) {
    pie[`pie${index}`] = palette[(index - 1) % palette.length] ?? tone.accent;
  }
  return {
    ...pie,
    background: "transparent",
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    fontSize: "14px",
    primaryColor: tone.inset,
    primaryTextColor: tone.body,
    primaryBorderColor: tone.accent,
    secondaryColor: tone.inset,
    secondaryTextColor: tone.body,
    secondaryBorderColor: tone.strokeStrong,
    tertiaryColor: tone.inset,
    tertiaryTextColor: tone.body,
    tertiaryBorderColor: tone.stroke,
    mainBkg: tone.inset,
    nodeBorder: tone.accent,
    nodeTextColor: tone.body,
    textColor: tone.body,
    lineColor: tone.muted,
    clusterBkg: "transparent",
    clusterBorder: tone.stroke,
    edgeLabelBackground: tone.elevated,
    titleColor: tone.body,
    actorBkg: tone.inset,
    actorBorder: tone.accent,
    actorTextColor: tone.body,
    signalColor: tone.muted,
    signalTextColor: tone.body,
    labelBoxBkgColor: tone.inset,
    labelBoxBorderColor: tone.accent,
    labelTextColor: tone.body,
    loopTextColor: tone.body,
    noteBkgColor: tone.inset,
    noteBorderColor: tone.strokeStrong,
    noteTextColor: tone.body,
    sectionBkgColor: tone.inset,
    altSectionBkgColor: "transparent",
    gridColor: tone.stroke,
    taskBkgColor: tone.accent,
    taskTextColor: tone.elevated,
    taskTextOutsideColor: tone.body,
    pieStrokeColor: tone.elevated,
    pieOuterStrokeColor: tone.strokeStrong,
    pieTitleTextColor: tone.body,
    pieSectionTextColor: tone.body,
    pieLegendTextColor: tone.body,
  };
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** 把 `<foreignObject>` 里的 HTML 标签压成 SVG `<text>`。
 *
 *  mermaid 12 的 `htmlLabels: false` 只对部分图表生效：流程图照样把标签塞进
 *  `foreignObject`。浏览器里没问题，但 Canvas 栅格化（DOCX 位图）与浏览器打印（PDF）都画不出
 *  外来命名空间里的 HTML——产物里就是一串空框，也就是"图表丢文字"。
 *
 *  这里按 foreignObject 的尺寸把文字摆到正中；多行标签拆成 `<tspan>`。
 *  颜色与字号由 mermaid 自己写进根 `<style>` 的选择器继承下来，不另设。 */
function flattenLabels(svg: string, ink: string): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const boxes = Array.from(doc.querySelectorAll("foreignObject"));
  for (const box of boxes) {
    const width = Number(box.getAttribute("width") ?? 0);
    const height = Number(box.getAttribute("height") ?? 0);
    const text = (box.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) {
      box.remove();
      continue;
    }

    const node = doc.createElementNS(SVG_NS, "text");
    // 颜色必须写死：`currentColor` 在 Canvas / 打印路径里解析不出来，
    // PDF 与 Word 里的节点标签会整片消失（只剩空框）。
    // `ink` 由调用方按导出主题给（浅色主题给深墨色，深色主题给浅墨色）。
    node.setAttribute("fill", ink);
    node.setAttribute("x", String(width / 2));
    node.setAttribute("y", String(height / 2));
    node.setAttribute("text-anchor", "middle");
    node.setAttribute("dominant-baseline", "central");
    const lineHeight = 18;
    const lines = text.split(/\s{2,}|\n/).filter(Boolean);
    if (lines.length <= 1) {
      node.textContent = text;
    } else {
      const start = height / 2 - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, index) => {
        const span = doc.createElementNS(SVG_NS, "tspan");
        span.setAttribute("x", String(width / 2));
        span.setAttribute("y", String(start + index * lineHeight));
        span.textContent = line;
        node.append(span);
      });
    }
    box.replaceWith(node);
  }
  return new XMLSerializer().serializeToString(doc.documentElement);
}

function ensureExportConfig(dark: boolean): void {
  applyConfig(`export|${dark ? "dark" : "light"}`, {
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    themeVariables: exportVariables(dark),
    themeCSS: THEME_CSS,
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    flowchart: { htmlLabels: false, curve: "basis", padding: 12, useMaxWidth: false },
    gantt: { useWidth: 720 },
  });
}

/** 导出用的静态渲染。
 *
 *  与预览的唯一实质差别是 `htmlLabels: false`：默认的 `foreignObject` 在
 *  Canvas 栅格化（DOCX 位图）与浏览器打印（PDF）里都渲染不出来，产物会是一个空白框。
 *  配色也换成固定的一套，导出不受当前界面深浅影响。
 *
 *  渲染仍然串行：`mermaid.render` 会往 body 插临时节点，和预览的调用撞上
 *  就会互相踩 id。 */
export function renderMermaidStatic(code: string, dark: boolean): Promise<string> {
  const job = queue
    .then(() => {
      ensureExportConfig(dark);
      return mermaid.render(`talc-mermaid-${++seq}`, code);
    })
    // 与导出的正文用同一个墨色：浅色主题深字、深色主题浅字
    .then((result) => flattenLabels(result.svg, dark ? "#e7e7ec" : "#2b2b2e"));
  queue = job.catch(() => undefined);
  return job;
}
