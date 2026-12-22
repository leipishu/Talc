import { syntaxTree } from "@codemirror/language";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "../../doc/markdownEmphasis";
import type { EditorState } from "@codemirror/state";
import { scanContainers } from "../../doc/containers";
import { parseDocument } from "./block";
import { renderHtmlFragment, type RenderOptions } from "./html";
import { renderPlain } from "./plain";

const PARSER = (
  markdownLanguage.parser as unknown as {
    configure(extensions: unknown[]): typeof markdownLanguage.parser;
  }
).configure([relaxedEmphasis]);

export interface SelectionContent {
  plain: string;
  /** 带内联样式的 HTML 片段，由调用方包进完整文档外壳 */
  fragment: string;
}

/** 选区 Markdown → 纯文本 + 富文本片段。纯函数：只读语法树与文档，
 *  不碰剪贴板与设置，方便单独测试。 */
function maskedTree(state: EditorState, containers: ReturnType<typeof scanContainers>) {
  if (containers.length === 0) return syntaxTree(state);
  const lines = state.doc.toString().split("\n");
  for (const block of containers) {
    lines[block.openLine - 1] = " ".repeat(lines[block.openLine - 1]?.length ?? 0);
    lines[block.closeLine - 1] = " ".repeat(lines[block.closeLine - 1]?.length ?? 0);
  }
  return PARSER.parse(lines.join("\n"));
}

export function convertSelection(
  state: EditorState,
  from: number,
  to: number,
  opts: RenderOptions & { containers?: boolean },
): SelectionContent {
  const containers = opts.containers === false ? [] : scanContainers(state);
  const tree = maskedTree(state, containers);
  const blocks = parseDocument(tree.topNode, { state, clip: { from, to } }, containers);
  return {
    plain: renderPlain(blocks, opts.labels),
    fragment: renderHtmlFragment(blocks, opts),
  };
}
