import { nowStamp, setField } from "../doc/frontmatter";
import { replaceDoc, setMode, setTheme, showToast, text, theme, type ViewMode } from "./store";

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
    { label: "切换到源码模式", hint: "Ctrl Shift 1", run: toMode("source") },
    { label: "切换到写作模式", hint: "Ctrl Shift 2", run: toMode("live") },
    { label: "切换到比对模式", hint: "Ctrl Shift 3", run: toMode("split") },
    {
      label: "切换深浅主题",
      hint: "Ctrl Shift L",
      run: () => setTheme(theme() === "dark" ? "light" : "dark"),
    },
    {
      label: "把最后更新时间设为现在",
      run: () => {
        replaceDoc(setField(text(), "lastmod", nowStamp()));
        showToast("已更新 lastmod");
      },
    },
    {
      label: "把文章标记为草稿",
      run: () => {
        replaceDoc(setField(text(), "draft", "true"));
        showToast("已标记为草稿");
      },
    },
  ];
}
