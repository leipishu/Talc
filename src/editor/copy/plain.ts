import type { Block, Inline } from "./model";
import type { RenderLabels } from "../../doc/callouts";
import { DEFAULT_CONTAINER_LABELS } from "../../doc/containers";

export type { RenderLabels };
export type CalloutLabels = RenderLabels;

function inlinePlain(nodes: Inline[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") out += node.text.replace(/[ \t]*\r?\n[ \t]*/g, " ");
    else if (node.type === "code") out += node.text;
    else if (node.type === "image") out += node.alt || "🖼";
    else if (node.type === "html") out += stripHtml(node.html);
    else if (node.type === "break") out += "\n";
    else out += inlinePlain(node.children);
  }
  return out;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function isTaskItem(blocks: Block[]): boolean {
  const first = blocks[0];
  if (!first || first.type !== "para") return false;
  const head = first.children[0];
  return head?.type === "text" && /^[☑☐]/.test(head.text);
}

function listPlain(block: Block & { type: "list" }, labels: RenderLabels): string {
  return block.items
    .map((blocks, index) => {
      const body = blocksPlain(blocks, labels, "\n");
      const task = isTaskItem(blocks);
      const marker = task ? "" : block.ordered ? `${block.start + index}. ` : "- ";
      return body
        .split("\n")
        .map((line, lineIndex) =>
          lineIndex === 0 ? marker + line : " ".repeat(marker.length) + line,
        )
        .join("\n");
    })
    .join("\n");
}

function tablePlain(block: Block & { type: "table" }): string {
  const rows = [block.header, ...block.rows];
  return rows
    .filter((row) => row.length > 0)
    .map((row) => row.map((cell) => inlinePlain(cell).trim()).join(" | "))
    .join("\n");
}

function quotePlain(block: Block & { type: "quote" }, labels: RenderLabels): string {
  const body = blocksPlain(block.blocks, labels);
  if (!block.callout) return body;
  return [labels[block.callout], body].filter(Boolean).join("\n");
}

function containerPlain(block: Block & { type: "container" }, labels: RenderLabels): string {
  const title = block.title ?? labels[block.kind] ?? DEFAULT_CONTAINER_LABELS[block.kind];
  const body = blocksPlain(block.blocks, labels);
  return [title, body].filter(Boolean).join("\n");
}

function blockPlain(block: Block, labels: RenderLabels): string {
  switch (block.type) {
    case "para":
      return inlinePlain(block.children).trim();
    case "heading":
      return inlinePlain(block.children).trim();
    case "code":
      return block.text;
    case "quote":
      return quotePlain(block, labels);
    case "container":
      return containerPlain(block, labels);
    case "list":
      return listPlain(block, labels);
    case "table":
      return tablePlain(block);
    case "hr":
      return "────────";
    case "html":
      return stripHtml(block.html).trim();
  }
}

function blocksPlain(blocks: Block[], labels: RenderLabels, separator = "\n\n"): string {
  return blocks
    .map((block) => blockPlain(block, labels).trimEnd())
    .filter((text) => text.length > 0)
    .join(separator);
}

/** 复制为纯文本：去掉 Markdown 标记，保留可读的段落、列表、表格与代码。 */
export function renderPlain(blocks: Block[], labels: RenderLabels): string {
  return blocksPlain(blocks, labels);
}
