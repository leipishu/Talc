import type { PreviewBlock } from "./blocks";

/** 一个块对应的 DOM 节点组：内容没变就整组复用。 */
export interface CachedBlock {
  html: string;
  line: number;
  nodes: Node[];
}

function parseNodes(html: string): Node[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return Array.from(template.content.childNodes);
}

/** 给块里的顶层元素打上源行号：滚动同步靠它把编辑器行映射到预览位置。 */
function markLine(nodes: readonly Node[], line: number): void {
  for (const node of nodes) {
    if (node.nodeType === 1) (node as Element).setAttribute("data-source-line", String(line));
  }
}

/** 把期望节点序列对齐到容器上：已就位的节点不动，缺的插进去，多的删掉。 */
function reconcile(container: HTMLElement, desired: readonly Node[]): void {
  let cursor = container.firstChild;
  for (const node of desired) {
    if (node === cursor) {
      cursor = cursor.nextSibling;
      continue;
    }
    container.insertBefore(node, cursor);
  }
  while (cursor) {
    const next = cursor.nextSibling;
    cursor.remove();
    cursor = next;
  }
}

/** 块级增量渲染：内容相同的块复用原 DOM 节点，只替换变化的块。
 *
 *  这是"打字停顿不闪烁"的关键：`<details>` 的展开状态、已渲染的公式 / Mermaid /
 *  白板、已加载的图片都挂在节点上，节点不换它们就不会重来一遍。
 *  返回新的缓存，调用方保存下来供下一次比对与滚动同步使用。 */
export function applyBlocks(
  container: HTMLElement,
  blocks: readonly PreviewBlock[],
  cache: readonly CachedBlock[],
): CachedBlock[] {
  const pools = new Map<string, CachedBlock[]>();
  for (const entry of cache) {
    const pool = pools.get(entry.html);
    if (pool) pool.push(entry);
    else pools.set(entry.html, [entry]);
  }

  const next: CachedBlock[] = [];
  const desired: Node[] = [];
  for (const block of blocks) {
    const reused = pools.get(block.html)?.shift();
    const nodes = reused ? reused.nodes : parseNodes(block.html);
    markLine(nodes, block.line);
    next.push({ html: block.html, line: block.line, nodes });
    desired.push(...nodes);
  }
  reconcile(container, desired);
  return next;
}
