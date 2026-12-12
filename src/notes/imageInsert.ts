import { showToast } from "../app/store";
import { noteMarkdown } from "../editor/imageMarkdown";
import { t } from "../i18n";
import { viewOf } from "./editor/cache";
import { relativeOf } from "./fs";
import { activeLeaf } from "./store/tabs";
import { workspace } from "./store/workspace";

/** 把一条嵌入插到"当前位置"——焦点窗格里那一篇的光标处。
 *
 *  图片与笔记用的是同一个语法（`![[路径]]`），认法按扩展名分开：图片变成本体，
 *  `.md` 变成读进来的正文。没有可写的正文时提示一句：图片标签本身没有光标，
 *  别的窗格可能是空的。 */
function embedAtCursor(path: string, missing: string): void {
  const root = workspace.vault;
  const leaf = activeLeaf();
  const tab = leaf?.active ? workspace.tabs[leaf.active] : null;
  const view = leaf ? viewOf(leaf.id) : null;

  if (!root || !tab || tab.kind === "image" || !view) {
    showToast(missing);
    return;
  }

  view.dispatch(view.state.replaceSelection(noteMarkdown(relativeOf(root, path))));
  view.focus();
}

export function insertImageAtCursor(path: string): void {
  embedAtCursor(path, t("notes.tree.insertImageNoDoc"));
}

/** 从文件树插一篇笔记的嵌入：写法与图片一致，只是目标是 `.md`。
 *  与 Obsidian 一样省掉扩展名——`![[项目/设计]]` 比带 `.md` 更像一条链接。 */
export function insertNoteEmbedAtCursor(path: string): void {
  const root = workspace.vault;
  const rel = root ? relativeOf(root, path).replace(/\.(?:md|markdown|mdx)$/i, "") : path;
  embedAtCursor(rel, t("notes.tree.insertEmbedNoDoc"));
}
