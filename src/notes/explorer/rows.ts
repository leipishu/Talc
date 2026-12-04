import type { VaultNode } from "../../ipc";

export interface Row {
  node: VaultNode;
  depth: number;
}

/** 行高必须与 CSS 的 `--n-row` 一致（notes.css）；虚拟滚动的位移全靠它换算。 */
export const ROW = 26;

/** 目录折叠：记被收起的路径，子孙全部跳过。 */
export function flatten(nodes: VaultNode[], closed: Set<string>): Row[] {
  const out: Row[] = [];
  let skipDepth: number | null = null;

  for (const node of nodes) {
    if (skipDepth !== null && node.depth > skipDepth) continue;
    skipDepth = null;
    out.push({ node, depth: node.depth });
    if (node.kind === "dir" && closed.has(node.path)) skipDepth = node.depth;
  }
  return out;
}

/** 筛选时把命中的文件拍平成一列，丢掉层级——结果里还看缩进反而更难扫。 */
export function search(nodes: VaultNode[], query: string): Row[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return nodes
    .filter((node) => node.kind === "file" && node.name.toLowerCase().includes(needle))
    .map((node) => ({ node, depth: 0 }));
}
