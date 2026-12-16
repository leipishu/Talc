import { setSettingsOpen } from "../../app/settings";
import { toggleImmersive } from "../../app/immersive";
import { capabilities } from "../../app/capabilities";
import type { MessageKey } from "../../i18n";
import { insertTemplate, openDaily } from "../daily/daily";
import { relativeOf } from "../fs";
import { openGraph } from "../graph/store";
import { titleOf } from "../index/lookup";
import { rebuildIndex } from "../index/state";
import { pickVault } from "../io";
import { navigate } from "../links/open";
import { openRandom } from "../random";
import { openSnapshots } from "../snapshots/store";
import { openNewNote } from "../templates/store";
import { toggleBookmark } from "../store/bookmarks";
import { closeLeaf, splitActive } from "../store/pane";
import { activeTab, closeActiveTab, toggleTabMode } from "../store/tabs";
import { setWorkspace, workspace } from "../store/workspace";
import { openPalette } from "./store";

/** 笔记模式的命令表。
 *
 *  每一项都必须在界面上有别的入口——命令面板是加速器，不是唯一路径。
 *  `hint` 是快捷键提示，与 `keys.ts` 注册的键位保持一致。 */

export interface NotesCommand {
  id: string;
  label: MessageKey;
  hint?: string;
  group: MessageKey;
  run: () => void;
}

function showPanel(side: "left" | "right", view: string): void {
  setWorkspace(side, "open", true);
  setWorkspace(side, "view", view);
}

function noteGroup(): NotesCommand[] {
  return [
    {
      id: "note.new",
      label: "notes.cmd.new",
      hint: "Ctrl+N",
      group: "notes.cmd.group.note",
      run: () => openNewNote(),
    },
    {
      id: "note.switch",
      label: "notes.cmd.switch",
      hint: "Ctrl+O",
      group: "notes.cmd.group.note",
      run: () => openPalette("notes"),
    },
    {
      id: "note.search",
      label: "notes.cmd.search",
      hint: "Ctrl+Shift+F",
      group: "notes.cmd.group.note",
      run: () => showPanel("left", "search"),
    },
    {
      id: "note.bookmark",
      label: "notes.cmd.bookmark",
      group: "notes.cmd.group.note",
      run: () => {
        const tab = activeTab();
        const root = workspace.vault;
        if (!tab?.path || !root) return;
        // 书签存相对路径：库整体搬走之后还能用，面板里也不必显示一长串盘符
        toggleBookmark({ path: relativeOf(root, tab.path), title: titleOf(tab.path) });
      },
    },
    {
      id: "note.random",
      label: "notes.cmd.random",
      group: "notes.cmd.group.note",
      run: () => openRandom(),
    },
  ];
}

function viewGroup(): NotesCommand[] {
  return [
    {
      id: "view.mode",
      label: "notes.cmd.mode",
      hint: "Ctrl+E",
      group: "notes.cmd.group.view",
      run: () => {
        const tab = activeTab();
        if (tab) toggleTabMode(tab.id);
      },
    },
    {
      id: "view.immersive",
      label: "cmd.immersive",
      hint: "F11",
      group: "notes.cmd.group.view",
      run: () => toggleImmersive(),
    },
    {
      id: "view.split",
      label: "notes.cmd.split",
      hint: "Ctrl+\\",
      group: "notes.cmd.group.view",
      run: () => splitActive("right"),
    },
    {
      id: "view.closePane",
      label: "notes.cmd.closePane",
      hint: "Ctrl+Shift+W",
      group: "notes.cmd.group.view",
      run: () => closeLeaf(workspace.activeLeaf),
    },
    {
      id: "view.backlinks",
      label: "notes.cmd.backlinks",
      group: "notes.cmd.group.view",
      run: () => showPanel("right", "backlinks"),
    },
    {
      id: "view.tags",
      label: "notes.cmd.tags",
      group: "notes.cmd.group.view",
      run: () => showPanel("left", "tags"),
    },
    {
      id: "view.bookmarks",
      label: "notes.cmd.bookmarks",
      group: "notes.cmd.group.view",
      run: () => showPanel("left", "bookmarks"),
    },
  ];
}

function dailyGroup(): NotesCommand[] {
  return [
    {
      id: "daily.today",
      label: "notes.cmd.daily.today",
      hint: "Ctrl+Alt+D",
      group: "notes.cmd.group.daily",
      run: () => void openDaily(0),
    },
    {
      id: "daily.prev",
      label: "notes.cmd.daily.prev",
      group: "notes.cmd.group.daily",
      run: () => void openDaily(-1),
    },
    {
      id: "daily.next",
      label: "notes.cmd.daily.next",
      group: "notes.cmd.group.daily",
      run: () => void openDaily(1),
    },
    {
      id: "template.insert",
      label: "notes.cmd.template.insert",
      group: "notes.cmd.group.daily",
      run: () => void insertTemplate(),
    },
    {
      id: "template.new",
      label: "notes.cmd.template.new",
      group: "notes.cmd.group.daily",
      run: () => openNewNote(),
    },
  ];
}

function graphCommands(): NotesCommand[] {
  return [
    {
      id: "view.graph",
      label: "notes.cmd.graph",
      group: "notes.cmd.group.view",
      run: () => openGraph(null),
    },
    {
      id: "view.graphLocal",
      label: "notes.cmd.graphLocal",
      group: "notes.cmd.group.view",
      run: () => {
        const tab = activeTab();
        const root = workspace.vault;
        if (!tab?.path || !root) return;
        openGraph(relativeOf(root, tab.path));
      },
    },
  ];
}

function navGroup(): NotesCommand[] {
  return [
    {
      id: "nav.back",
      label: "notes.cmd.back",
      hint: "Ctrl+Alt+←",
      group: "notes.cmd.group.nav",
      run: () => void navigate("back"),
    },
    {
      id: "nav.forward",
      label: "notes.cmd.forward",
      hint: "Ctrl+Alt+→",
      group: "notes.cmd.group.nav",
      run: () => void navigate("forward"),
    },
  ];
}

function fileGroup(): NotesCommand[] {
  return [
    {
      id: "tab.close",
      label: "notes.cmd.close",
      hint: "Ctrl+W",
      group: "notes.cmd.group.file",
      run: () => closeActiveTab(),
    },
    {
      id: "file.snapshots",
      label: "notes.cmd.snapshots",
      group: "notes.cmd.group.file",
      run: () => {
        const path = activeTab()?.path;
        if (path) openSnapshots(path);
      },
    },
    {
      id: "file.vault",
      label: "notes.cmd.vault",
      group: "notes.cmd.group.file",
      run: () => void pickVault(),
    },
    {
      id: "file.reindex",
      label: "notes.cmd.reindex",
      group: "notes.cmd.group.file",
      run: () => void rebuildIndex(),
    },
  ];
}

function helpGroup(): NotesCommand[] {
  return [
    {
      id: "help.settings",
      label: "notes.cmd.settings",
      hint: "Ctrl+,",
      group: "notes.cmd.group.help",
      run: () => setSettingsOpen(true),
    },
  ];
}

export function notesCommands(): NotesCommand[] {
  const caps = capabilities();
  const all = [
    ...noteGroup(),
    ...dailyGroup(),
    ...viewGroup(),
    ...graphCommands(),
    ...navGroup(),
    ...fileGroup(),
    ...helpGroup(),
  ];
  return all.filter((command) => {
    if (!caps.bookmarks && (command.id === "note.bookmark" || command.id === "view.bookmarks")) {
      return false;
    }
    if (!caps.daily && command.id.startsWith("daily.")) return false;
    if (!caps.templates && command.id.startsWith("template.")) return false;
    if (!caps.graph && command.id.startsWith("view.graph")) return false;
    return true;
  });
}
