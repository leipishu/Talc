import { nowStamp, setField } from "../doc/frontmatter";
import { t } from "../i18n";
import { openFile, openFolder, saveFile } from "./document";
import {
  closeActiveTab,
  currentMode,
  cycleTab,
  enterRoute,
  focusPane,
  openSplit,
  paneText,
  patch,
  replaceDocIn,
  sessions,
  type ModeId,
} from "./modes";
import { setSettingsOpen, toggleImmersive } from "./settings";
import { cycleTheme, setPropsOpen, setSplitPropsOpen, showToast } from "./store";

export interface Command {
  label: string;
  hint?: string;
  run: () => void;
}

function openTool(id: ModeId, tool: string): void {
  patch(id, { tool, panelOpen: true });
}

function toggleSidebar(id: ModeId): void {
  patch(id, { panelOpen: !sessions[id].panelOpen });
}

function setView(id: ModeId, view: "source" | "hybrid" | "wysiwyg"): void {
  patch(id, { view });
}

function articleCommands(id: ModeId): Command[] {
  return [
    { label: t("cmd.newArticle"), run: () => openTool(id, "articles") },
    { label: t("cmd.changes"), run: () => openTool(id, "changes") },
    { label: t("cmd.preflight"), run: () => openTool(id, "preflight") },
    {
      label: t("cmd.lastmod"),
      run: () => {
        const pane = focusPane(id);
        replaceDocIn(pane, setField(paneText(id, pane), "lastmod", nowStamp()));
        showToast(t("toast.lastmod"));
      },
    },
    {
      label: t("cmd.draft"),
      run: () => {
        const pane = focusPane(id);
        replaceDocIn(pane, setField(paneText(id, pane), "draft", "true"));
        showToast(t("toast.draft"));
      },
    },
  ];
}

function noteCommands(id: ModeId): Command[] {
  return [
    { label: t("cmd.today"), run: () => openTool(id, "daily") },
    { label: t("cmd.links"), run: () => patch(id, { aside: "links", asideOpen: true }) },
    { label: t("cmd.outline"), run: () => patch(id, { aside: "outline", asideOpen: true }) },
    { label: t("cmd.props"), run: () => patch(id, { aside: "props", asideOpen: true }) },
  ];
}

/** 命令面板也按模式过滤：简单模式里不会出现"提交并推送"。 */
export function buildCommands(id: ModeId | null): Command[] {
  const shared: Command[] = [
    { label: t("cmd.save"), hint: "Ctrl S", run: () => void saveFile() },
    {
      label: t("cmd.closeTab"),
      hint: "Ctrl W",
      run: () => {
        if (closeActiveTab() === "dirty") showToast(t("tab.closeDirty"));
      },
    },
    { label: t("cmd.nextTab"), hint: "Ctrl Tab", run: () => cycleTab(1) },
    { label: t("cmd.openFile"), hint: "Ctrl O", run: () => void openFile() },
    { label: t("cmd.openFolder"), hint: "Ctrl Shift O", run: () => void openFolder() },
    { label: t("cmd.theme"), hint: "Ctrl Shift L", run: cycleTheme },
    { label: t("cmd.immersive"), hint: "Ctrl Shift F", run: toggleImmersive },
    { label: t("cmd.settings"), hint: "Ctrl ,", run: () => setSettingsOpen(true) },
    { label: t("cmd.home"), hint: "Ctrl Shift H", run: () => enterRoute("home") },
  ];

  if (!id) return shared;

  const perMode: Record<ModeId, Command[]> = {
    blog: articleCommands(id),
    notes: noteCommands(id),
    simple: [],
  };

  return [
    ...perMode[id],
    {
      label: t("cmd.sidebar"),
      hint: "Ctrl B",
      run: () => toggleSidebar(id),
    },
    {
      label: t("cmd.splitRight"),
      run: () => {
        if (!openSplit(id, "right")) showToast(t("split.needTwo"));
      },
    },
    {
      label: t("cmd.splitDown"),
      run: () => {
        if (!openSplit(id, "bottom")) showToast(t("split.needTwo"));
      },
    },
    {
      label: t("cmd.docProps"),
      run: () => {
        const id = currentMode();
        if (id && focusPane(id) === "split") setSplitPropsOpen(true);
        else setPropsOpen(true);
      },
    },
    { label: t("cmd.modeWysiwyg"), run: () => setView(id, "wysiwyg") },
    { label: t("cmd.modeHybrid"), run: () => setView(id, "hybrid") },
    { label: t("cmd.modeSource"), run: () => setView(id, "source") },
    ...shared,
  ];
}
