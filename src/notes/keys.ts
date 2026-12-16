import { showAside } from "./aside/Aside";
import { capabilities } from "../app/capabilities";
import { exitImmersive, immersive } from "../app/immersive";
import {
  registerHandlers,
  type CommandHandler,
  type CommandHandlers,
} from "../app/keybindings/registry";
import { isKeyRecording } from "../app/keybindings/recording";
import { viewOf } from "./editor/cache";
import type { FormatAction } from "../editor/format";
import { openDaily } from "./daily/daily";
import { openNewNote } from "./templates/store";
import { closeGraph, graphOpen, openGraph } from "./graph/store";
import { relativeOf } from "./fs";
import { titleOf } from "./index/lookup";
import { saveTab } from "./io";
import { navigate, openPath } from "./links/open";
import { openPalette } from "./palette/store";
import { closeHelp, helpOpen, openHelp } from "./help/store";
import { closeLeaf, splitActive } from "./store/pane";
import { toggleBookmark } from "./store/bookmarks";
import { activeTab, closeActiveTab, cycleTab, toggleTabMode } from "./store/tabs";
import { setWorkspace, workspace } from "./store/workspace";
import { openRandom } from "./random";
import { openSnapshots } from "./snapshots/store";

function inEditor(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return typeof element?.closest === "function" && element.closest(".cm-editor") !== null;
}

function inField(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (typeof element?.closest !== "function") return false;
  return element.closest("input, textarea, select, [contenteditable='true']") !== null;
}

/** 分屏打开当前这一篇。只建一个空窗格的话，用户还得再选一次文件。 */
function handleSplit(shift: boolean): void {
  const tab = activeTab();
  const side = shift ? "bottom" : "right";
  if (tab?.path) void openPath(tab.path, 1, { split: true, side });
  else splitActive(side);
}

function showSearch(): void {
  setWorkspace("left", "view", "search");
  setWorkspace("left", "open", true);
}

function toggleBookmarkOfActive(): void {
  const tab = activeTab();
  const root = workspace.vault;
  if (!tab?.path || !root) return;
  // 书签存相对路径：库整体搬走之后还能用
  toggleBookmark({ path: relativeOf(root, tab.path), title: titleOf(tab.path) });
}

function saveActive(): void {
  const tab = activeTab();
  if (tab) void saveTab(tab.id);
}

/** 编辑器里的格式动作按需取格式化模块：静态导入会把整个编辑器塞进笔记首屏的
 *  依赖闭包。按键发生时编辑器必然已经挂载，动态导入只是取缓存。 */
let formatModule: Promise<typeof import("../editor/format")> | null = null;

function runFormatAction(action: FormatAction): void {
  const view = viewOf(workspace.activeLeaf);
  if (!view) return;
  void (formatModule ??= import("../editor/format")).then((module) =>
    module.runFormat(view, action),
  );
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

function inEditorOnly(handler: CommandHandler): CommandHandler {
  return (event) => (inEditor(event.target) ? handler(event) : false);
}

function localOnly(handler: CommandHandler): CommandHandler {
  return (event) => {
    const editor = inEditor(event.target);
    if (!editor && inField(event.target)) return false;
    return handler(event);
  };
}

const FORMAT_HANDLERS: CommandHandlers = Object.fromEntries(
  FORMAT_ACTIONS.map(([id, action]) => [
    id,
    inEditorOnly(() => {
      runFormatAction(action);
      return true;
    }),
  ]),
);

/** 导航类快捷键：无论焦点在哪都生效。输入框里按 Ctrl+O 也想快速切换。
 *  应用级命令（设置、导出、返回启动台、主题、沉浸）由共享处理器按模式分发。 */
const GLOBAL_HANDLERS: CommandHandlers = {
  "file.save": () => {
    saveActive();
    return true;
  },
  "search.global": () => {
    showSearch();
    return true;
  },
  "notes.quickSwitch": () => {
    openPalette("notes");
    return true;
  },
  "notes.palette": () => {
    openPalette("commands");
    return true;
  },
  "notes.back": () => {
    void navigate("back");
    return true;
  },
  "notes.forward": () => {
    void navigate("forward");
    return true;
  },
  "notes.daily": () => {
    if (!capabilities().daily) return false;
    void openDaily(0);
    return true;
  },
  "app.help": () => {
    openHelp();
    return true;
  },
};

/** 依赖焦点不在输入框里的编辑区命令（标签、视图、窗格、面板）。 */
const LOCAL_HANDLERS: CommandHandlers = {
  "file.new": localOnly(() => {
    openNewNote();
    return true;
  }),
  "tab.close": localOnly(() => {
    closeActiveTab();
    return true;
  }),
  "tab.next": localOnly(() => {
    cycleTab(1);
    return true;
  }),
  "tab.prev": localOnly(() => {
    cycleTab(-1);
    return true;
  }),
  "view.cycle": localOnly(() => {
    const tab = activeTab();
    if (!tab) return false;
    toggleTabMode(tab.id);
    return true;
  }),
  "view.sidebar": localOnly(() => {
    setWorkspace("left", "open", !workspace.left.open);
    return true;
  }),
  "view.preview": localOnly(() => {
    setWorkspace("preview", "open", !workspace.preview.open);
    return true;
  }),
  "pane.close": localOnly(() => {
    // 关掉整个窗格（含里面的标签）：分屏之后总得有办法收回去
    closeLeaf(workspace.activeLeaf);
    return true;
  }),
  "pane.splitRight": localOnly(() => {
    handleSplit(false);
    return true;
  }),
  "pane.splitDown": localOnly(() => {
    handleSplit(true);
    return true;
  }),
  "notes.backlinks": localOnly(() => {
    showAside("backlinks");
    return true;
  }),
  "notes.bookmark": localOnly(() => {
    toggleBookmarkOfActive();
    return true;
  }),
  "notes.random": localOnly(() => {
    openRandom();
    return true;
  }),
  "notes.graph": localOnly(() => {
    if (!capabilities().graph) return false;
    openGraph(null);
    return true;
  }),
  "notes.snapshots": localOnly(() => {
    const path = activeTab()?.path;
    if (!path) return false;
    openSnapshots(path);
    return true;
  }),
};

const NOTES_HANDLERS: CommandHandlers = {
  ...FORMAT_HANDLERS,
  ...GLOBAL_HANDLERS,
  ...LOCAL_HANDLERS,
};

/** Esc 属于浮层：先于命令分发处理。F1 走命令表（可改键）。 */
function handleOverlay(event: KeyboardEvent): boolean {
  if (event.key !== "Escape") return false;
  if (helpOpen()) {
    event.preventDefault();
    closeHelp();
    return true;
  }
  if (graphOpen()) {
    event.preventDefault();
    closeGraph();
    return true;
  }
  // 其他弹窗（设置、命令面板、快照…）自己处理 Esc：别越过它们去退沉浸
  const target = event.target as HTMLElement | null;
  if (typeof target?.closest === "function" && target.closest(".ui-dialog")) return false;
  if (immersive()) {
    event.preventDefault();
    exitImmersive();
    return true;
  }
  return false;
}

function handle(event: KeyboardEvent): void {
  if (event.defaultPrevented || isKeyRecording()) return;
  handleOverlay(event);
}

/** 鼠标侧键：后退/前进。笔记本上没有侧键，桌面鼠标上很自然。 */
function handleMouse(event: MouseEvent): void {
  if (event.button === 3) {
    event.preventDefault();
    void navigate("back");
  } else if (event.button === 4) {
    event.preventDefault();
    void navigate("forward");
  }
}

/** 捕获阶段注册 Esc 浮层与鼠标侧键，并把笔记的命令处理器表交给共享快捷键监听。
 *  由 `NotesApp` 动态加载后调用，笔记首屏不必为键盘表与录制状态买单。
 *  返回清理函数，供组件卸载时摘掉监听与处理器表。 */
export function installNotesKeys(): () => void {
  const unregister = registerHandlers("notes", NOTES_HANDLERS);
  const onKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    handle(event);
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mousedown", handleMouse, true);
  return () => {
    unregister();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousedown", handleMouse, true);
  };
}
