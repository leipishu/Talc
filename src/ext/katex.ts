import katex from "katex";
import "katex/dist/katex.min.css";

/** 公式渲染。整块 KaTeX 只在这个模块里，模块本身按需 import：
 *  关掉公式的模式永远不会下载它，字体也只在真的有公式时被浏览器取用。 */
const CACHE = new Map<string, string>();
const LIMIT = 240;

function trim(): void {
  const oldest = CACHE.keys().next().value;
  if (oldest !== undefined) CACHE.delete(oldest);
}

/** 渲染失败不抛给调用方：把原文留在错误块里，用户还能改。
 *  `throwOnError: false` 已经让 KaTeX 自己降级成红字，这里的 catch 只兜底
 *  极端输入（例如控制字符）。 */
export function renderMath(tex: string, display: boolean): string {
  const key = `${display ? "d" : "i"}\u0000${tex}`;
  const hit = CACHE.get(key);
  if (hit !== undefined) return hit;

  let html: string;
  try {
    html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    });
  } catch {
    html = `<code class="ext-math-error">${tex.replace(/</g, "&lt;")}</code>`;
  }

  if (CACHE.size >= LIMIT) trim();
  CACHE.set(key, html);
  return html;
}
