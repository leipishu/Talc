import type { MessageKey } from "../../i18n";
import { capabilities } from "../../app/capabilities";
import { closeGraph, openGraph } from "../graph/store";
import { setWorkspace } from "../store/workspace";

/** 导览的一步：把某块界面亮出来，旁边放一张卡。
 *
 *  `target` 对应界面元素上的 `data-tour`。标题与正文**全部复用**帮助面板与概念卡
 *  的文案（`notes.help.*` / `notes.hint.*`），导览只是把它们挪到对应的板块旁边，
 *  不另写一套介绍——两处说法不一致比没有导览更糟。 */
export interface TourStep {
  id: string;
  target: string;
  title: MessageKey;
  body: MessageKey[];
  /** 这台机器上有没有这块功能（能力中心可关） */
  available?: () => boolean;
  /** 跳到这一步先把对应面板打开，否则没有可聚焦的目标 */
  prepare?: () => void;
  /** 离开这一步时收掉 prepare 打开的东西，别让它盖住下一步 */
  cleanup?: () => void;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "write",
    target: "editor",
    title: "notes.help.write",
    body: ["notes.help.write1", "notes.help.write2", "notes.help.write3"],
    prepare: () => {
      setWorkspace("left", "view", "files");
      setWorkspace("left", "open", true);
    },
  },
  {
    id: "link",
    target: "aside",
    title: "notes.help.link",
    body: ["notes.help.link1", "notes.hint.backlinksBody"],
    prepare: () => {
      setWorkspace("right", "view", "backlinks");
      setWorkspace("right", "open", true);
    },
  },
  {
    id: "search",
    target: "side",
    title: "notes.help.search",
    body: ["notes.help.search1", "notes.help.search2", "notes.help.search3"],
    prepare: () => {
      setWorkspace("left", "view", "search");
      setWorkspace("left", "open", true);
    },
  },
  {
    id: "daily",
    target: "ribbon-daily",
    title: "notes.help.daily",
    body: ["notes.help.daily1", "notes.help.daily2", "notes.help.daily3"],
    available: () => capabilities().daily,
  },
  {
    id: "graph",
    target: "graph",
    title: "notes.hint.graphTitle",
    body: ["notes.hint.graphBody", "notes.graph.tip"],
    available: () => capabilities().graph,
    // 图谱是整页：先把侧栏让开再进去，讲完退出来（下一步会把标签栏重新拉开）
    prepare: () => {
      setWorkspace("left", "open", false);
      setWorkspace("right", "open", false);
      openGraph(null);
    },
    cleanup: closeGraph,
  },
  {
    id: "organize",
    target: "side",
    title: "notes.help.organize",
    body: ["notes.help.organize1", "notes.help.organize2", "notes.help.organize3"],
    prepare: () => {
      setWorkspace("left", "view", "tags");
      setWorkspace("left", "open", true);
    },
  },
];

/** 能力中心关掉的板块不参与导览，步数也跟着变。 */
export function availableSteps(): TourStep[] {
  return TOUR_STEPS.filter((step) => step.available?.() !== false);
}

export function stepAt(index: number): TourStep | undefined {
  return availableSteps()[index];
}

export function stepCount(): number {
  return availableSteps().length;
}
