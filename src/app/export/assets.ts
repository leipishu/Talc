import { extKindOf } from "../../ext/blockSource";
import { renderMermaidStatic } from "../../ext/mermaid";
import { parseScene } from "../../ext/scene";
import { sceneSvg } from "../../ext/sceneSvg";
import type { RenderedAsset } from "../../ipc/export";

/** 导出前把图表渲染成 SVG。
 *
 *  Rust 侧没有 mermaid 引擎，白板又依赖 CSS 变量——这两样只能在 WebView 里
 *  画好再交过去。按「种类 + 原文」配对，不传哈希：两边各算一次哈希，等于白送
 *  一个"导出的图和预览里的图对不上"的机会。 */

export interface ExtBlock {
  kind: "mermaid" | "canvas";
  source: string;
}

/** 扫出正文里的图表围栏。与 `ext/blockSource.ts` 认的语言集合一致。 */
export function scanBlocks(text: string): ExtBlock[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: ExtBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const open = /^\s{0,3}(`{3,}|~{3,})\s*(\S*)/.exec(line);
    if (!open) {
      index += 1;
      continue;
    }
    const fence = open[1] ?? "```";
    const marker = fence[0] ?? "`";
    const kind = extKindOf(open[2] ?? "");
    const body: string[] = [];
    let at = index + 1;
    for (; at < lines.length; at += 1) {
      const candidate = lines[at] ?? "";
      if (new RegExp(`^\\s{0,3}${marker}{${fence.length},}\\s*$`).test(candidate)) break;
      body.push(candidate);
    }
    if (kind === "mermaid" || kind === "canvas") {
      out.push({ kind, source: body.join("\n").replace(/\s+$/, "") });
    }
    index = at + 1;
  }

  return out;
}

/** 逐个渲染。单个图表失败不该让整次导出失败——记下来，交给 Rust 降级成代码块。 */
export async function collectAssets(text: string, dark: boolean): Promise<RenderedAsset[]> {
  const blocks = scanBlocks(text);
  const assets: RenderedAsset[] = [];

  for (const block of blocks) {
    if (assets.some((item) => item.kind === block.kind && item.source === block.source)) continue;
    if (block.kind === "canvas") {
      const scene = parseScene(block.source);
      if (!scene) continue;
      assets.push({
        kind: "canvas",
        source: block.source,
        svg: sceneSvg(scene, { standalone: true }),
        html: null,
      });
      continue;
    }
    try {
      const svg = await renderMermaidStatic(block.source, dark);
      assets.push({ kind: "mermaid", source: block.source, svg, html: null });
    } catch {
      // 语法错误：不塞资产，Rust 那边会按代码块导出并给一条告警
    }
  }

  return assets;
}
