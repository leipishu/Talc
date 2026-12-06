import type { FeatureFlags } from "../app/features";
import type { ExtKind } from "./blockSource";
import { escapeHtml } from "./html";
import { parseScene } from "./scene";
import { sceneSvg } from "./sceneSvg";

/** 占位块 → 真内容。三个渲染器都按需加载：关掉的能力不会被下载，
 *  打开但没有用到对应块的文档也不会。 */

function take(el: HTMLElement): string | null {
  if (el.dataset.extDone === "1") return null;
  el.dataset.extDone = "1";
  return el.dataset.code ?? "";
}

function fail(el: HTMLElement, code: string, error?: unknown): void {
  if (error) console.warn("[talc] 扩展块渲染失败", error);
  el.classList.add("is-error");
  el.innerHTML = `<pre class="ext-block__raw">${escapeHtml(code)}</pre>`;
}

async function mathInto(el: HTMLElement, code: string, display: boolean): Promise<void> {
  if (!code.trim()) {
    el.textContent = "";
    return;
  }
  try {
    const { renderMath } = await import("./katex");
    el.innerHTML = renderMath(code, display);
  } catch (error) {
    fail(el, code, error);
  }
}

async function mermaidInto(el: HTMLElement, code: string): Promise<void> {
  try {
    const { fitMermaid, renderMermaid } = await import("./mermaid");
    el.innerHTML = await renderMermaid(code);
    fitMermaid(el);
  } catch (error) {
    fail(el, code, error);
  }
}

function canvasInto(el: HTMLElement, code: string): void {
  const scene = parseScene(code);
  if (!scene) {
    fail(el, code);
    return;
  }
  el.innerHTML = sceneSvg(scene);
}

async function fillMath(root: ParentNode): Promise<void> {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-ext-math]"));
  for (const el of nodes) {
    const code = take(el);
    if (code === null) continue;
    await mathInto(el, code, el.dataset.display === "1");
  }
}

function fillMermaid(root: ParentNode): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-ext-mermaid]"))) {
    const code = take(el);
    if (code === null) continue;
    void mermaidInto(el, code);
  }
}

function fillCanvas(root: ParentNode): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-ext-canvas]"))) {
    const code = take(el);
    if (code === null) continue;
    canvasInto(el, code);
  }
}

/** 给一块已经挂在文档里的容器补渲染。重复调用安全：处理过的块带 `data-ext-done`。 */
export function hydrateExt(root: ParentNode, flags: FeatureFlags): void {
  if (flags.math) void fillMath(root);
  if (flags.mermaid) fillMermaid(root);
  if (flags.canvas) fillCanvas(root);
}

/** 编辑器里的块 widget 自己就是一块容器，不需要经过 querySelector。 */
export function fillExtElement(el: HTMLElement, kind: ExtKind, code: string): void {
  if (kind === "math") void mathInto(el, code, true);
  else if (kind === "mermaid") void mermaidInto(el, code);
  else canvasInto(el, code);
}
