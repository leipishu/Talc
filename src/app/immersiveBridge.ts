import { createSignal } from "solid-js";
import type { ViewMode } from "./modes/types";

/** 沉浸写作与笔记模式之间的窄桥：笔记的视图切换与侧栏状态都在笔记自己的 store 里，
 *  共享的沉浸浮层 / 控制器不直接 import 笔记模块，避免把笔记 store 拆成额外共享块。 */
export interface NotesImmersiveBridge {
  /** 当前窗格活动标签的视图档位（与顶栏视图切换同一口径） */
  views: () => ViewMode[];
  /** 把所有笔记切到某一档视图 */
  pick: (view: ViewMode) => void;
  /** 收起左侧栏面板并返回收起前的展开状态 */
  collapseSidebar: () => boolean;
  /** 恢复左侧栏面板的展开状态 */
  restoreSidebar: (open: boolean) => void;
}

const [bridge, setBridge] = createSignal<NotesImmersiveBridge | null>(null);
export { bridge };

export function setImmersiveBridge(next: NotesImmersiveBridge | null): void {
  setBridge(next);
}
