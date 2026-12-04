import { createEffect, createMemo, createResource, createSignal } from "solid-js";
import type { VaultNode } from "../../ipc";
import { listNotes } from "../fs";
import { fsRev, setNoteCount, setNoteNames } from "../store/status";
import { workspace } from "../store/workspace";
import { flatten, search } from "./rows";
import type { Row } from "./rows";

/** 目录数据 + 折叠 + 筛选。`fsRev` 一变就重读磁盘，所以刷新只是 `bumpFs()`。 */
export function useTreeRows() {
  const [closed, setClosed] = createSignal<Set<string>>(new Set());
  const [query, setQuery] = createSignal("");

  const [nodes] = createResource(
    () => [workspace.vault, fsRev()] as const,
    async ([root]) => {
      if (!root) return [] as VaultNode[];
      try {
        return await listNotes(root);
      } catch {
        return [] as VaultNode[];
      }
    },
  );

  createEffect(() => {
    const files = (nodes() ?? []).filter((node) => node.kind === "file");
    setNoteCount(files.length);
    setNoteNames(files.map((node) => node.name.replace(/\.mdx?$/, "")));
  });

  const rows = createMemo<Row[]>(() => {
    const list = nodes() ?? [];
    return query().trim() ? search(list, query()) : flatten(list, closed());
  });

  const toggle = (path: string): void => {
    const next = new Set(closed());
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setClosed(next);
  };

  return { closed, query, setQuery, rows, toggle };
}
