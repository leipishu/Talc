/** 围栏语言与块类型的对应。别名只收常见的几种，不追求覆盖所有写法。 */
export type ExtKind = "math" | "mermaid" | "canvas";

const LANGS: Record<string, ExtKind> = {
  math: "math",
  latex: "math",
  katex: "math",
  mermaid: "mermaid",
  mmd: "mermaid",
  canvas: "canvas",
  whiteboard: "canvas",
};

/** 入参可以是围栏信息串（`mermaid`），也可以整行围栏（```mermaid）——
 *  编辑器按行取语言，预览拿的是 markdown-it 的 info。 */
export function extKindOf(info: string): ExtKind | null {
  const text = info
    .trim()
    .replace(/^(`{3,}|~{3,})/, "")
    .trim();
  const lang = text.split(/\s+/)[0]?.toLowerCase() ?? "";
  return LANGS[lang] ?? null;
}

/** 去掉围栏（或 `$$` 行），只留内容。手写的块与可视化编辑器写回的块共用它。 */
export function parseBlock(kind: ExtKind, source: string): string {
  const text = source.replace(/\r\n/g, "\n").trim();
  if (text === "") return "";
  if (kind === "math") {
    if (text.startsWith("$$") && text.endsWith("$$") && text.length > 4) {
      return text.slice(2, -2).trim();
    }
  }
  const lines = text.split("\n");
  const first = lines[0] ?? "";
  const last = lines[lines.length - 1] ?? "";
  const fenced = /^\s{0,3}(`{3,}|~{3,})/.test(first) && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(last);
  return fenced && lines.length >= 2 ? lines.slice(1, -1).join("\n") : text;
}

/** 写回 Markdown 的完整块。公式用 `$$`（通用写法），图表与白板用围栏。 */
export function composeBlock(kind: ExtKind, body: string): string {
  const clean = body.replace(/\s+$/, "");
  if (kind === "math") return `$$\n${clean}\n$$`;
  return ["```" + kind, clean, "```"].join("\n");
}
