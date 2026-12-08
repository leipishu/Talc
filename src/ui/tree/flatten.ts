import type { VaultNode } from "../../ipc";

export interface TreeRow {
  node: VaultNode;
  depth: number;
}

/** 目录折叠：记被收起的路径，子孙全部跳过。
 *  笔记文件树与博客文章库都把"树"拍平成一列再虚拟滚动，
 *  折叠只影响这一列的生成，不改变数据本身。 */
export function flattenVault(nodes: VaultNode[], closed: Set<string>): TreeRow[] {
  const out: TreeRow[] = [];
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
export function searchVault(nodes: VaultNode[], query: string): TreeRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return nodes
    .filter((node) => node.kind === "file" && node.name.toLowerCase().includes(needle))
    .map((node) => ({ node, depth: 0 }));
}
