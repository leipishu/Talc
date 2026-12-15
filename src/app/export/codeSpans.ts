/** 代码块高亮：highlight.js 的类名映射到应用浅色代码色板，并压成逐行片段。 */

import type { CodeSpan } from "../../ipc/export";
import hljs from "../../preview/hljs";

/** highlight.js 的类名 → 与应用浅色代码块一致的颜色（见 tokens.css 的 --code-*）。 */
const HLJS_COLORS: Record<string, string> = {
  "hljs-keyword": "#a626a4",
  "hljs-selector-tag": "#a626a4",
  "hljs-literal": "#a626a4",
  "hljs-name": "#a626a4",
  "hljs-doctag": "#a626a4",
  "hljs-string": "#3f8f4a",
  "hljs-regexp": "#3f8f4a",
  "hljs-addition": "#3f8f4a",
  "hljs-number": "#986801",
  "hljs-symbol": "#986801",
  "hljs-bullet": "#986801",
  "hljs-comment": "#9a9ea6",
  "hljs-quote": "#9a9ea6",
  "hljs-meta": "#9a9ea6",
  "hljs-title": "#3a6fd8",
  "hljs-section": "#3a6fd8",
  "hljs-attr": "#b06f00",
  "hljs-attribute": "#b06f00",
  "hljs-variable": "#b06f00",
  "hljs-template-variable": "#b06f00",
  "hljs-type": "#0b7d99",
  "hljs-built_in": "#0b7d99",
  "hljs-deletion": "#d70015",
};

function classColor(element: Element): string | null {
  for (const name of element.classList) {
    const color = HLJS_COLORS[name];
    if (color) return color;
  }
  return null;
}

function pushText(lines: CodeSpan[][], text: string, color: string | null): void {
  const parts = text.split("\n");
  parts.forEach((part, index) => {
    if (index > 0) lines.push([]);
    if (!part) return;
    let line = lines[lines.length - 1];
    if (!line) {
      line = [];
      lines.push(line);
    }
    const last = line[line.length - 1];
    if (last && last.color === color) last.text += part;
    else line.push({ text: part, color });
  });
}

/** highlight.js 的 HTML → 逐行片段。颜色写死在片段里，后端不用再认识类名。 */
const CODE_CACHE = new Map<string, CodeSpan[][] | null>();
const CODE_LIMIT = 48;

export function codeSpans(lang: string, code: string): CodeSpan[][] | null {
  const key = `${lang}\u0000${code}`;
  if (CODE_CACHE.has(key)) return CODE_CACHE.get(key) ?? null;
  const result = computeSpans(lang, code);
  if (CODE_CACHE.size >= CODE_LIMIT) {
    const oldest = CODE_CACHE.keys().next().value;
    if (oldest !== undefined) CODE_CACHE.delete(oldest);
  }
  CODE_CACHE.set(key, result);
  return result;
}

function computeSpans(lang: string, code: string): CodeSpan[][] | null {
  if (!code || !hljs.getLanguage(lang)) return null;
  let html: string;
  try {
    html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  const lines: CodeSpan[][] = [[]];
  const walk = (node: Node, color: string | null): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText(lines, node.textContent ?? "", color);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const next = classColor(element) ?? color;
    element.childNodes.forEach((child) => walk(child, next));
  };
  doc.body.childNodes.forEach((child) => walk(child, null));
  return lines;
}
