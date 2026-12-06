import mermaid from "mermaid";

/** Mermaid 整包很大（含布局引擎），只在真的遇到图表块时才 import 这个模块。
 *  渲染必须串行：`render` 会往 body 里插临时节点，并行调用时 id 与临时节点
 *  会互相踩，报错信息也会张冠李戴。 */
let themeKey = "";
let queue: Promise<unknown> = Promise.resolve();
let seq = 0;

function themeName(): "dark" | "default" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "default";
}

function ensureConfig(): void {
  const name = themeName();
  if (name === themeKey) return;
  themeKey = name;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: name,
    fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    flowchart: { htmlLabels: false, curve: "basis" },
  });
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
