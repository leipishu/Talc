import { createSignal } from "solid-js";
import { openVirtual } from "./modes/store";

/** 封面工作台的定位参数：从文章库、侧栏面板或命令进入时带一份，工作台据此切视图与选中项。 */
export type CoverView = "articles" | "covers";
export type CoverStatusFilter = "all" | "none" | "repo" | "repo_missing" | "remote";

export interface CoverFocus {
  view?: CoverView;
  group?: string;
  status?: CoverStatusFilter;
  article?: string;
  folder?: string;
  /** 仓库封面用 `repo:<路径>`，图床封面用 `remote:<URL>` */
  cover?: string;
  query?: string;
}

interface FocusStamp extends CoverFocus {
  seq: number;
}

const [focus, setFocus] = createSignal<FocusStamp>({ seq: 0 });

/** 当前定位参数。`seq` 每次打开递增，重复点同一篇文章也能重新聚焦。 */
export function coverFocus(): FocusStamp {
  return focus();
}

/** 打开封面工作台并定位。每个仓库只有一个工作台标签，已打开时只更新定位。 */
export function openCovers(root: string, next: CoverFocus = {}): void {
  if (!root) return;
  setFocus({ ...next, seq: focus().seq + 1 });
  openVirtual("covers", root);
}
