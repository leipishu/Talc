import { createSignal } from "solid-js";
import { coversScan, type CoverIndex } from "../../../ipc";
import { bumpCoverRevision } from "./coverDisplay";

/** 封面索引的共享状态：侧栏面板与工作台读同一份，避免同一仓库扫两遍。
 *  索引是只读缓存，磁盘一改（`fsRev`）由使用方触发重扫。 */

const [index, setIndex] = createSignal<CoverIndex | null>(null);
const [rootOf, setRootOf] = createSignal("");
const [loading, setLoading] = createSignal(false);
const [error, setError] = createSignal<string | null>(null);
let ticket = 0;

export function coverIndex(): CoverIndex | null {
  return index();
}

export function coverIndexRoot(): string {
  return rootOf();
}

export function coverLoading(): boolean {
  return loading();
}

export function coverError(): string | null {
  return error();
}

/** 载入指定仓库的封面索引。同一仓库已有结果时不重复扫描，除非 `force`。 */
export async function loadCovers(root: string, force = false): Promise<void> {
  if (!root) return;
  if (!force && rootOf() === root && index()) return;
  const current = ++ticket;
  setLoading(true);
  setError(null);
  try {
    const data = await coversScan(root);
    if (current !== ticket) return;
    bumpCoverRevision();
    setIndex(data);
    setRootOf(root);
  } catch (err) {
    if (current !== ticket) return;
    setError((err as { code?: string }).code ?? "unknown");
    setIndex(null);
    setRootOf(root);
  } finally {
    if (current === ticket) setLoading(false);
  }
}
