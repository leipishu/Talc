import type { MessageKey } from "../../i18n";
import { COMMANDS as BASE, type KeyCommand } from "./commands";

/** 设置页用的命令目录：运行时定义（`commands.ts`）加上文案与分组。
 *  与运行时拆开是为了不让笔记首屏的共享块背上整份文案表。 */
export interface KeyCommandDef extends KeyCommand {
  label: MessageKey;
  group: MessageKey;
}

export const KEY_GROUPS: { label: MessageKey }[] = [
  { label: "shortcut.group.file" },
  { label: "shortcut.group.tab" },
  { label: "shortcut.group.view" },
  { label: "shortcut.group.format" },
  { label: "shortcut.group.notes" },
  { label: "shortcut.group.app" },
];

const META: Record<string, { label: MessageKey; group: MessageKey }> = {
  "file.new": { label: "launcher.newProject", group: "shortcut.group.file" },
  "file.save": { label: "cmd.save", group: "shortcut.group.file" },
  "file.open": { label: "cmd.openFile", group: "shortcut.group.file" },
  "file.openFolder": { label: "cmd.openFolder", group: "shortcut.group.file" },
  "app.export": { label: "export.action", group: "shortcut.group.file" },
  "app.home": { label: "cmd.home", group: "shortcut.group.file" },
  "tab.close": { label: "cmd.closeTab", group: "shortcut.group.tab" },
  "tab.next": { label: "cmd.nextTab", group: "shortcut.group.tab" },
  "tab.prev": { label: "shortcut.cmd.prevTab", group: "shortcut.group.tab" },
  "pane.close": { label: "notes.cmd.closePane", group: "shortcut.group.tab" },
  "pane.splitRight": { label: "cmd.splitRight", group: "shortcut.group.tab" },
  "pane.splitDown": { label: "cmd.splitDown", group: "shortcut.group.tab" },
  "view.cycle": { label: "notes.cmd.mode", group: "shortcut.group.view" },
  "view.sidebar": { label: "cmd.sidebar", group: "shortcut.group.view" },
  "view.preview": { label: "shortcut.cmd.preview", group: "shortcut.group.view" },
  "app.toggleTheme": { label: "cmd.theme", group: "shortcut.group.view" },
  "app.toggleImmersive": { label: "cmd.immersive", group: "shortcut.group.view" },
  "search.open": { label: "tool.search", group: "shortcut.group.view" },
  "search.global": { label: "notes.cmd.search", group: "shortcut.group.view" },
  "format.bold": { label: "fmt.bold", group: "shortcut.group.format" },
  "format.italic": { label: "fmt.italic", group: "shortcut.group.format" },
  "format.strike": { label: "fmt.strike", group: "shortcut.group.format" },
  "format.code": { label: "fmt.code", group: "shortcut.group.format" },
  "format.link": { label: "fmt.link", group: "shortcut.group.format" },
  "format.h1": { label: "fmt.h1", group: "shortcut.group.format" },
  "format.h2": { label: "fmt.h2", group: "shortcut.group.format" },
  "format.h3": { label: "fmt.h3", group: "shortcut.group.format" },
  "format.quote": { label: "fmt.quote", group: "shortcut.group.format" },
  "format.bullet": { label: "fmt.bullet", group: "shortcut.group.format" },
  "format.ordered": { label: "fmt.ordered", group: "shortcut.group.format" },
  "format.task": { label: "fmt.task", group: "shortcut.group.format" },
  "format.codeblock": { label: "fmt.codeblock", group: "shortcut.group.format" },
  "notes.quickSwitch": { label: "notes.cmd.switch", group: "shortcut.group.notes" },
  "notes.palette": { label: "shortcut.cmd.palette", group: "shortcut.group.notes" },
  "notes.back": { label: "notes.cmd.back", group: "shortcut.group.notes" },
  "notes.forward": { label: "notes.cmd.forward", group: "shortcut.group.notes" },
  "notes.daily": { label: "cmd.today", group: "shortcut.group.notes" },
  "notes.backlinks": { label: "cmd.links", group: "shortcut.group.notes" },
  "notes.bookmark": { label: "notes.cmd.bookmark", group: "shortcut.group.notes" },
  "notes.random": { label: "notes.cmd.random", group: "shortcut.group.notes" },
  "notes.graph": { label: "notes.cmd.graph", group: "shortcut.group.notes" },
  "notes.snapshots": { label: "notes.cmd.snapshots", group: "shortcut.group.notes" },
  "app.settings": { label: "cmd.settings", group: "shortcut.group.app" },
  "app.help": { label: "notes.cmd.group.help", group: "shortcut.group.app" },
};

const FALLBACK = {
  label: "cmd.settings" as MessageKey,
  group: "shortcut.group.app" as MessageKey,
};

export const COMMANDS: KeyCommandDef[] = BASE.map((command) => ({
  ...command,
  ...(META[command.id] ?? FALLBACK),
}));

export function labelOf(id: string): MessageKey {
  return (META[id] ?? FALLBACK).label;
}
