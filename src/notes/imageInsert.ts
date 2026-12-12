import { showToast } from "../app/store";
import { noteMarkdown } from "../editor/imageMarkdown";
import { t } from "../i18n";
import { viewOf } from "./editor/cache";
import { relativeOf } from "./fs";
import { activeLeaf } from "./store/tabs";
import { workspace } from "./store/workspace";

/** 把这张图片插到"当前位置"——焦点窗格里那一篇的光标处。
 *
 *  写法和粘贴一致（双链嵌入），所以从文件树插进来的图和拖进来的图长得一样。
 *  没有可写的正文时提示一句：图片标签本身没有光标，别的窗格可能是空的。 */
export function insertImageAtCursor(path: string): void {
  const root = workspace.vault;
  const leaf = activeLeaf();
  const tab = leaf?.active ? workspace.tabs[leaf.active] : null;
  const view = leaf ? viewOf(leaf.id) : null;

  if (!root || !tab || tab.kind === "image" || !view) {
    showToast(t("notes.tree.insertImageNoDoc"));
    return;
  }

  view.dispatch(view.state.replaceSelection(noteMarkdown(relativeOf(root, path))));
  view.focus();
}
