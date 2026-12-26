import type { MarkdownIt } from "markdown-it";
import type { FeatureFlags } from "../app/features";
import type { RenderLabels } from "../doc/callouts";
import { blockSpans } from "./blockSplit";

export interface PreviewBlock {
  /** 块在源文档里的起始行（0-based，含 front-matter 偏移） */
  line: number;
  html: string;
}

/** 渲染环境：开关决定扩展块怎么出，base 是当前文档路径（相对图片解析用）。 */
export interface RenderEnv {
  [key: string | symbol]: unknown;
  flags: FeatureFlags;
  base?: string;
  labels?: RenderLabels;
}

/** 逐顶层块渲染：每块一份独立 HTML，配合 `data-source-line` 做增量替换与滚动同步。
 *  与整篇 `md.render` 共用同一套规则与 env；坏块（规则抛错）退化为原文段落，不让整篇白掉。 */
export interface BlockRenderOptions {
  flags: FeatureFlags;
  base?: string;
  labels?: RenderLabels;
  /** front-matter 等前置行数：块行号要加上它才对得上编辑器行 */
  offset?: number;
}

export function renderPreviewBlocks(
  instance: MarkdownIt,
  source: string,
  options: BlockRenderOptions,
): PreviewBlock[] {
  const { flags, base, labels, offset = 0 } = options;
  const env: RenderEnv = { flags, base, labels };
  const tokens = instance.parse(source, env);
  const blocks: PreviewBlock[] = [];
  for (const span of blockSpans(tokens, offset)) {
    const group = tokens.slice(span.start, span.end);
    let html: string;
    try {
      html = instance.renderer.render(group, instance.options, env);
    } catch {
      html = `<p>${source}</p>`;
    }
    if (html) blocks.push({ line: span.line, html });
  }
  return blocks;
}
