import { saveFile, openFolder } from "../document";
import { openFile } from "../openFiles";
import { runFormat, type FormatAction } from "../../editor/format";
import {
  activeTab,
  activeView,
  currentMode,
  cycleTab,
  enterRoute,
  focusPane,
  isVirtualTab,
  paneTab,
  patch,
  patchPreview,
  previewOf,
  route,
  sessions,
  setTabView,
} from "../modes";
import { MODES } from "../modes/registry";
import { splitPane } from "../modes/layout";
import { newLeafId } from "../modes/migrate";
import type { ViewMode } from "../modes/types";
import { newFor } from "../newMode";
import { requestClose, requestCloseGroup } from "../closeConfirm";
import { openExportForActive } from "../export/state";
import { openNotesExport } from "../../notes/export";
import { focusSearchPanel } from "../searchFocus";
import { setSettingsOpen, setTheme, theme } from "../settings";
import { toggleImmersive } from "../immersive";
import type { CommandHandlers } from "./dispatch";

function inEditor(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return typeof target?.closest === "function" && target.closest(".cm-editor") !== null;
}

/** Ctrl+Shift+B：博客收起/展开侧栏；简单模式没有侧栏，按键落空。 */
function togglePanel(): boolean {
  const id = currentMode();
  if (!id || MODES[id].tools.length === 0) return false;
  patch(id, { panelOpen: !sessions[id].panelOpen });
  return true;
}

/** 侧栏搜索：没有搜索工具的模式不处理，好过弹一个空框。 */
function openSearch(): boolean {
  const id = currentMode();
  if (!id || !MODES[id].tools.some((tool) => tool.id === "search")) return false;
  patch(id, { tool: "search", panelOpen: true });
  focusSearchPanel();
  return true;
}

const VIEW_ORDER: ViewMode[] = ["wysiwyg", "hybrid", "source"];

/** Ctrl+E：当前这一篇的视图按 直观 → 混合 → 源码 循环。 */
function cycleView(): boolean {
  const id = currentMode();
  if (!id) return false;
  const tab = activeTab(id);
  if (!tab) return false;
  const current = tab.view ?? sessions[id].view;
  const next = VIEW_ORDER[(VIEW_ORDER.indexOf(current) + 1) % VIEW_ORDER.length];
  if (next) setTabView(id, tab.id, next);
  return true;
}

function toggleTheme(): boolean {
  setTheme(theme() === "dark" ? "light" : "dark");
  return true;
}

function split(side: "right" | "bottom"): boolean {
  const id = currentMode();
  if (!id) return false;
  splitPane(id, focusPane(id), side, newLeafId());
  return true;
}

function closePane(): boolean {
  const id = currentMode();
  if (!id) return false;
  requestCloseGroup(id, focusPane(id));
  return true;
}

function togglePreview(): boolean {
  const id = currentMode();
  if (!id) return false;
  const leaf = focusPane(id);
  const tabId = paneTab(id, leaf);
  if (!tabId) return false;
  // 虚拟标签没有 markdown 正文：封面工作台 / 站点控制台等不参与源码预览
  if (isVirtualTab(id, tabId)) return true;
  patchPreview(id, leaf, { open: !previewOf(id, leaf).open });
  return true;
}

function newDocument(): boolean {
  const id = currentMode();
  if (!id) return false;
  newFor(id);
  return true;
}

function formatHandler(action: FormatAction) {
  return (event: KeyboardEvent): boolean => {
    if (!inEditor(event)) return false;
    const view = activeView();
    if (!view) return false;
    runFormat(view, action);
    return true;
  };
}

const FORMAT_ACTIONS: [string, FormatAction][] = [
  ["format.bold", "bold"],
  ["format.italic", "italic"],
  ["format.strike", "strike"],
  ["format.code", "code"],
  ["format.link", "link"],
  ["format.h1", "h1"],
  ["format.h2", "h2"],
  ["format.h3", "h3"],
  ["format.quote", "quote"],
  ["format.bullet", "bullet"],
  ["format.ordered", "ordered"],
  ["format.task", "task"],
  ["format.codeblock", "codeblock"],
];

const FORMAT_HANDLERS: CommandHandlers = Object.fromEntries(
  FORMAT_ACTIONS.map(([id, action]) => [id, formatHandler(action)]),
);

/** 博客 / 简单 / 启动台共用的命令处理器。笔记模式有自己的一套（见 notes/keys.ts）。 */
export const sharedHandlers: CommandHandlers = {
  ...FORMAT_HANDLERS,
  "file.new": () => newDocument(),
  "file.save": () => {
    if (!currentMode()) return false;
    void saveFile();
    return true;
  },
  "file.open": () => {
    if (!currentMode()) return false;
    void openFile();
    return true;
  },
  "file.openFolder": () => {
    // 简单模式的单位是文件：它没有"换文件夹"这个动作，按键落空
    if (currentMode() !== "blog") return false;
    void openFolder();
    return true;
  },
  "app.export": () => {
    const id = currentMode();
    if (!id) return false;
    if (id === "notes") openNotesExport();
    else openExportForActive();
    return true;
  },
  "app.home": () => {
    if (route() === "home") return false;
    enterRoute("home");
    return true;
  },
  "app.settings": () => {
    setSettingsOpen(true);
    return true;
  },
  "app.toggleTheme": () => toggleTheme(),
  "app.toggleImmersive": () => {
    if (!currentMode()) return false;
    toggleImmersive();
    return true;
  },
  "search.open": () => openSearch(),
  "search.global": () => openSearch(),
  "tab.close": () => {
    const id = currentMode();
    if (!id) return false;
    const tabId = paneTab(id, focusPane(id));
    if (!tabId) return false;
    requestClose(id, [tabId]);
    return true;
  },
  "tab.next": () => {
    cycleTab(1);
    return true;
  },
  "tab.prev": () => {
    cycleTab(-1);
    return true;
  },
  "pane.close": () => closePane(),
  "pane.splitRight": () => split("right"),
  "pane.splitDown": () => split("bottom"),
  "view.cycle": () => cycleView(),
  "view.sidebar": () => togglePanel(),
  "view.preview": () => togglePreview(),
};

/** 笔记模式允许继承的共享命令：只保留不依赖 `sessions[...]` 投影的应用级动作。
 *  文件、标签、窗格、视图、搜索、格式在笔记里都有自己的实现（见 notes/keys.ts），
 *  不能再让共享表兜底——那会读写 `sessions["notes"]` 这个空壳。 */
export const notesSharedHandlers: CommandHandlers = {
  "app.export": sharedHandlers["app.export"],
  "app.home": sharedHandlers["app.home"],
  "app.settings": sharedHandlers["app.settings"],
  "app.toggleTheme": sharedHandlers["app.toggleTheme"],
  "app.toggleImmersive": sharedHandlers["app.toggleImmersive"],
};
