import type { ModeId } from "../modes/types";

/** 命令的运行时定义：只有 id、默认键、适用模式与沉浸限制。
 *  文案与分组在 `catalog.ts`，只给设置页用——笔记首屏不为此买单。 */
export interface KeyCommand {
  id: string;
  defaults: string[];
  modes?: ModeId[];
  needsSidebar?: boolean;
}

const NOTES: ModeId[] = ["notes"];
const BLOG: ModeId[] = ["blog"];
const SHARED: ModeId[] = ["blog", "simple"];

function note(id: string, defaults: string[], extra: Partial<KeyCommand> = {}): KeyCommand {
  return { id, defaults, modes: NOTES, ...extra };
}

export const COMMANDS: KeyCommand[] = [
  // 文件
  { id: "file.new", defaults: ["Ctrl+N"] },
  { id: "file.save", defaults: ["Ctrl+S"] },
  { id: "file.open", defaults: ["Ctrl+O"], modes: SHARED },
  { id: "file.openFolder", defaults: ["Ctrl+Shift+O"], modes: BLOG },
  { id: "app.export", defaults: ["Ctrl+Shift+E"] },
  { id: "app.home", defaults: ["Ctrl+Shift+H"] },
  // 标签与窗格
  { id: "tab.close", defaults: ["Ctrl+W"] },
  { id: "tab.next", defaults: ["Ctrl+Tab"] },
  { id: "tab.prev", defaults: ["Ctrl+Shift+Tab"] },
  { id: "pane.close", defaults: ["Ctrl+Shift+W"] },
  { id: "pane.splitRight", defaults: ["Ctrl+\\"] },
  { id: "pane.splitDown", defaults: ["Ctrl+Shift+\\"] },
  // 视图与搜索
  { id: "view.cycle", defaults: ["Ctrl+E"] },
  { id: "view.sidebar", defaults: ["Ctrl+Shift+B"], needsSidebar: true },
  { id: "view.preview", defaults: ["Ctrl+Alt+P"] },
  { id: "app.toggleTheme", defaults: ["Ctrl+Shift+T"] },
  { id: "app.toggleImmersive", defaults: ["F11"] },
  { id: "search.open", defaults: ["Ctrl+K", "Ctrl+P"], modes: BLOG, needsSidebar: true },
  { id: "search.global", defaults: ["Ctrl+Shift+F"], needsSidebar: true },
  // 编辑与格式
  { id: "format.bold", defaults: ["Ctrl+B"] },
  { id: "format.italic", defaults: ["Ctrl+I"] },
  { id: "format.strike", defaults: ["Ctrl+Shift+X"] },
  { id: "format.code", defaults: ["Ctrl+`"] },
  { id: "format.link", defaults: ["Ctrl+Shift+K"] },
  { id: "format.h1", defaults: ["Ctrl+Alt+1"] },
  { id: "format.h2", defaults: ["Ctrl+Alt+2"] },
  { id: "format.h3", defaults: ["Ctrl+Alt+3"] },
  { id: "format.quote", defaults: ["Ctrl+Alt+Q"] },
  { id: "format.bullet", defaults: ["Ctrl+Shift+8"] },
  { id: "format.ordered", defaults: ["Ctrl+Shift+7"] },
  { id: "format.task", defaults: ["Ctrl+Shift+9"] },
  { id: "format.codeblock", defaults: ["Ctrl+Alt+C"] },
  // 笔记专属
  note("notes.quickSwitch", ["Ctrl+O"]),
  note("notes.palette", ["Ctrl+P", "Ctrl+K"]),
  note("notes.back", ["Ctrl+Alt+Left"]),
  note("notes.forward", ["Ctrl+Alt+Right"]),
  note("notes.daily", ["Ctrl+Alt+D"]),
  note("notes.backlinks", ["Ctrl+Shift+L"], { needsSidebar: true }),
  note("notes.bookmark", ["Ctrl+Alt+B"]),
  note("notes.random", ["Ctrl+Alt+R"]),
  note("notes.graph", ["Ctrl+Alt+G"]),
  note("notes.snapshots", ["Ctrl+Alt+H"]),
  // 应用
  { id: "app.settings", defaults: ["Ctrl+,"] },
  { id: "app.help", defaults: ["F1"], modes: NOTES },
];

export const COMMAND_BY_ID = new Map<string, KeyCommand>(
  COMMANDS.map((command) => [command.id, command]),
);
