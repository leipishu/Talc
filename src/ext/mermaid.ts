import mermaid from "mermaid";

/** Mermaid 整包很大（含布局引擎），只在真的遇到图表块时才 import 这个模块。
 *  渲染必须串行：`render` 会往 body 里插临时节点，并行调用时 id 与临时节点
 *  会互相踩，报错信息也会张冠李戴。 */
let themeKey = "";
let queue: Promise<unknown> = Promise.resolve();
let seq = 0;

const PIE = ["#6f9df0", "#d9a441", "#d9708a", "#4f9d6b", "#8f7bd8", "#93b29a"];

/** 从设计令牌取颜色。自定义属性里可能是 `color-mix()`，Mermaid 要的是
 *  能直接画的值，所以只取已经是具体颜色的那几个。 */
function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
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
    pie1: PIE[0] ?? accent,
    pie2: PIE[1] ?? accent,
    pie3: PIE[2] ?? accent,
    pie4: PIE[3] ?? accent,
    pie5: PIE[4] ?? accent,
    pie6: PIE[5] ?? accent,
    pie7: PIE[0] ?? accent,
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

function ensureConfig(): void {
  const key = `${themeName()}|${document.documentElement.dataset.accent ?? ""}`;
  if (key === themeKey) return;
  themeKey = key;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    themeVariables: themeVariables(),
    themeCSS: THEME_CSS,
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    flowchart: { htmlLabels: true, curve: "basis", padding: 12, useMaxWidth: false },
  });
}

/** Mermaid 算出来的 viewBox 有时比实际内容窄（中文标签测量偏小），
 *  右侧节点会被裁掉。渲染完按真实包围盒重设一次，永远不漏内容。 */
function fit(svg: SVGSVGElement): void {
  const box = svg.getBBox();
  if (box.width <= 0 || box.height <= 0) return;
  const pad = 6;
  const width = Math.ceil(box.width + pad * 2);
  const height = Math.ceil(box.height + pad * 2);
  svg.setAttribute("viewBox", `${box.x - pad} ${box.y - pad} ${width} ${height}`);
  // 自然尺寸交给 CSS 的 max-width / max-height 收缩，小图不放大
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.removeAttribute("style");
}

async function draw(code: string): Promise<string> {
  ensureConfig();
  const { svg } = await mermaid.render(`talc-mermaid-${++seq}`, code);
  return svg;
}

export function renderMermaid(code: string): Promise<string> {
  const job = queue.then(() => draw(code));
  // 队列本身不能因为一次语法错误断掉：后面还有别的图要画
  queue = job.catch(() => undefined);
  return job;
}

/** 挂进 DOM 之后修正视口。必须在插入之后调用：`getBBox` 需要布局。 */
export function fitMermaid(root: ParentNode): void {
  const svg = root.querySelector("svg");
  if (svg instanceof SVGSVGElement) fit(svg);
}
