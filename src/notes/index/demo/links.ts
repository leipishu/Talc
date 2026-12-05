import type {
  BacklinkRef,
  GraphData,
  GraphEdge,
  GraphFilter,
  GraphNode,
  LinkInfo,
  OutgoingRef,
  TagNode,
} from "../../../ipc/notes";
import { parsedAll, resolve } from "./parse";

/** 示例库里的链接与标签：形状与 `talc-index` 返回的完全一致。 */

const WIKI = /!?\[\[([^\]\n]+)\]\]/g;

export function demoLinks(path: string): LinkInfo {
  const backlinks: BacklinkRef[] = [];
  const outgoing: OutgoingRef[] = [];

  for (const item of parsedAll()) {
    item.meta.lines.forEach((line, index) => {
      WIKI.lastIndex = 0;
      for (;;) {
        const match = WIKI.exec(line);
        if (!match) break;
        const target = match[1].split("|")[0].split("#")[0].trim();
        if (!target) continue;
        const resolved = resolve(target);
        const embed = match[0].startsWith("!");

        if (item.path === path) {
          outgoing.push({ target, resolved, line: index + 1, text: line.trim(), embed });
        }
        if (resolved === path && item.path !== path) {
          backlinks.push({ path: item.path, line: index + 1, text: line.trim(), embed });
        }
      }
    });
  }

  return { backlinks, outgoing };
}

export function demoTags(): TagNode[] {
  const counts = new Map<string, Set<string>>();

  for (const item of parsedAll()) {
    for (const tag of item.meta.tags) {
      let prefix = "";
      for (const part of tag.split("/").filter(Boolean)) {
        prefix = prefix ? `${prefix}/${part}` : part;
        const set = counts.get(prefix) ?? new Set<string>();
        set.add(item.path);
        counts.set(prefix, set);
      }
    }
  }

  const build = (base: string): TagNode[] =>
    [...counts.keys()]
      .filter((tag) => {
        if (!tag.startsWith(base ? `${base}/` : "")) return false;
        const rest = tag.slice(base ? base.length + 1 : 0);
        return !rest.includes("/");
      })
      .sort()
      .map((tag) => ({
        name: tag.split("/").pop() ?? tag,
        count: counts.get(tag)?.size ?? 0,
        children: build(tag),
      }));

  return build("");
}

/** 示例库的图谱。
 *
 *  规则与 `talc-index` 的 `Index::graph` 逐条对齐：自链接不画、同一条边只画一次、
 *  未解析节点 id 加 `?` 前缀、局部图谱在完整邻接关系上做无向 BFS。
 *  浏览器预览里看到的形状必须和桌面端一致，否则"看起来能用"只是错觉。 */
export function demoGraph(filter: GraphFilter): GraphData {
  const { edges, degree } = linkEdges(filter.unresolved === true);
  const nodes = seedNodes(edges, filter.unresolved === true);
  for (const [id, node] of nodes) node.degree = degree.get(id) ?? 0;

  const depth = Math.min(filter.depth ?? 0, 3);
  const focus = filter.focus ?? null;
  const reachable = focus && depth > 0 ? within(edges, focus, depth) : null;
  const keep = (id: string, node: GraphNode): boolean => {
    if (reachable && !reachable.has(id)) return false;
    if (!matchesTag(node, filter.tag ?? null)) return false;
    // 局部图谱的中心节点可能度数为 0，它必须留下，否则视图是空的
    if (!reachable && node.degree === 0 && filter.orphans === false) return false;
    return matchesSearch(node, filter.search ?? "");
  };
  for (const [id, node] of [...nodes]) if (!keep(id, node)) nodes.delete(id);

  return {
    nodes: [...nodes.values()],
    edges: edges.filter((edge) => nodes.has(edge.source) && nodes.has(edge.target)),
  };
}

function linkEdges(unresolved: boolean): { edges: GraphEdge[]; degree: Map<string, number> } {
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const degree = new Map<string, number>();

  for (const item of parsedAll()) {
    for (const line of item.meta.lines) {
      WIKI.lastIndex = 0;
      for (;;) {
        const match = WIKI.exec(line);
        if (!match) break;
        const target = match[1].split("|")[0].split("#")[0].trim();
        if (!target) continue;
        const id = resolve(target) ?? (unresolved ? `?${target}` : null);
        if (!id || id === item.path) continue;
        const key = `${item.path}\u0000${id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        degree.set(item.path, (degree.get(item.path) ?? 0) + 1);
        degree.set(id, (degree.get(id) ?? 0) + 1);
        edges.push({ source: item.path, target: id });
      }
    }
  }
  return { edges, degree };
}

function seedNodes(edges: GraphEdge[], unresolved: boolean): Map<string, GraphNode> {
  const nodes = new Map<string, GraphNode>();
  for (const item of parsedAll()) {
    nodes.set(item.path, {
      id: item.path,
      label: item.meta.title || item.path.replace(/\.md$/, ""),
      tags: item.meta.tags,
      degree: 0,
      resolved: true,
    });
  }
  if (!unresolved) return nodes;

  for (const edge of edges) {
    for (const id of [edge.source, edge.target]) {
      if (!id.startsWith("?") || nodes.has(id)) continue;
      nodes.set(id, { id, label: id.slice(1), tags: [], degree: 0, resolved: false });
    }
  }
  return nodes;
}

function matchesTag(node: GraphNode, tag: string | null): boolean {
  if (!tag) return true;
  return node.tags.some((item) => item === tag || item.startsWith(`${tag}/`));
}

function matchesSearch(node: GraphNode, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return `${node.label}\n${node.id}`.toLowerCase().includes(needle);
}

function within(edges: GraphEdge[], focus: string, depth: number): Set<string> {
  const adjacency = new Map<string, string[]>();
  const link = (from: string, to: string): void => {
    const list = adjacency.get(from) ?? [];
    list.push(to);
    adjacency.set(from, list);
  };
  for (const edge of edges) {
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const visited = new Set([focus]);
  let frontier = [focus];
  for (let step = 0; step < depth; step++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbor of adjacency.get(id) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        next.push(neighbor);
      }
    }
    if (next.length === 0) break;
    frontier = next;
  }
  return visited;
}
