import { createSignal } from "solid-js";
import { notesConfig } from "../store/config";
import { markChecklist } from "../onboarding/checklistStore";

/** 图谱的视图状态。
 *
 *  不进 `workspace` 会话：图谱是"打开看一眼"的东西，不值得为它加一个
 *  需要迁移的持久化字段。过滤条件留在内存里，关掉再开是干净的全局图。 */

export interface GraphFilters {
  tag: string;
  search: string;
  orphans: boolean;
  unresolved: boolean;
  /** 局部图谱的中心（库内相对路径）；null = 全局 */
  focus: string | null;
  /** 局部图谱的跳数，1–3 */
  depth: number;
}

function defaults(): GraphFilters {
  const config = notesConfig();
  return {
    tag: "",
    search: "",
    orphans: config.graphOrphans,
    unresolved: config.graphUnresolved,
    focus: null,
    depth: 1,
  };
}

export const [graphOpen, setGraphOpen] = createSignal(false);
export const [filters, setFilters] = createSignal<GraphFilters>(defaults());

/** 打开全局图谱；给了 `focus` 就是那篇笔记的局部图谱。 */
export function openGraph(focus: string | null = null): void {
  setFilters({ ...defaults(), focus, depth: focus ? 1 : 0 });
  setGraphOpen(true);
  markChecklist("graph");
}

export function closeGraph(): void {
  setGraphOpen(false);
}

export function patchFilters(patch: Partial<GraphFilters>): void {
  setFilters({ ...filters(), ...patch });
}
