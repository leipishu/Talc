import { nowStamp, setField } from "../doc/frontmatter";
import { t } from "../i18n";
import { openFile, openFolder, saveFile } from "./document";
import {
  enterRoute,
  replaceDoc,
  setMode,
  setTheme,
  setVimMode,
  showToast,
  text,
  theme,
  vimMode,
  type ViewMode,
} from "./store";

export interface Command {
  label: string;
  hint?: string;
  run: () => void;
}

function toMode(id: ViewMode): () => void {
  return () => setMode(id);
}

export function buildCommands(): Command[] {
  return [
    { label: "返回启动台", hint: "Ctrl Shift H", run: () => enterRoute("home") },
    { label: t("cmd.openFile"), hint: "Ctrl O", run: () => void openFile() },
    { label: t("cmd.openFolder"), run: () => void openFolder() },
    { label: t("cmd.save"), hint: "Ctrl S", run: () => void saveFile() },
    { label: t("cmd.modeSource"), hint: "Ctrl Shift 1", run: toMode("source") },
    { label: t("cmd.modeLive"), hint: "Ctrl Shift 2", run: toMode("live") },
    { label: t("cmd.modeSplit"), hint: "Ctrl Shift 3", run: toMode("split") },
    {
      label: t("cmd.theme"),
      hint: "Ctrl Shift L",
      run: () => setTheme(theme() === "dark" ? "light" : "dark"),
    },
    {
      label: t("cmd.vim"),
      run: () => {
        setVimMode(!vimMode());
        showToast(vimMode() ? "Vim 模式已开启" : "Vim 模式已关闭");
      },
    },
    {
      label: t("cmd.lastmod"),
      run: () => {
        replaceDoc(setField(text(), "lastmod", nowStamp()));
        showToast(t("toast.lastmod"));
      },
    },
    {
      label: t("cmd.draft"),
      run: () => {
        replaceDoc(setField(text(), "draft", "true"));
        showToast(t("toast.draft"));
      },
    },
  ];
}
