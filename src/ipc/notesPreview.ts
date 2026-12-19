import { invoke } from "@tauri-apps/api/core";
import type { GraphData } from "./bindings/GraphData";
import type { GraphQuery } from "./bindings/GraphQuery";
import type { NoteBrief } from "./bindings/NoteBrief";
import { requireDesktop } from "./desktop";

/** 启动台详情的只读查询。单独成模块，避免把笔记模式的首屏块重新拆出共享 chunk。 */

export async function notesMeta(root: string): Promise<NoteBrief[]> {
  requireDesktop();
  return invoke<NoteBrief[]>("notes_meta", { root });
}

export async function notesGraph(
  root: string,
  filter: Partial<GraphQuery> = {},
): Promise<GraphData> {
  requireDesktop();
  return invoke<GraphData>("notes_graph", {
    root,
    query: {
      tag: filter.tag ?? null,
      search: filter.search ?? null,
      focus: filter.focus ?? null,
      depth: filter.depth ?? 0,
      orphans: filter.orphans ?? true,
      unresolved: filter.unresolved ?? false,
    },
  });
}
