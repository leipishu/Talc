import { t } from "../../i18n";
import { samePath } from "../../app/paths";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";
import { showToast } from "../../app/store";
import { viewOf } from "../editor/cache";
import { writeNote } from "../fs";
import { bumpIndex } from "../index/state";
import { loadInto } from "../io";
import { collectLeaves } from "../../layout/layoutTree";
import { bumpFs } from "../store/status";
import { workspace } from "../store/workspace";

/** 把某一版内容放回笔记。
 *
 *  有打开的标签就换掉缓冲区，由自动保存落盘；没有就当作一次普通保存写回去。
 *  两条路都会先留一份当前版本，所以"恢复"本身也能再恢复。
 *  标签里有未保存改动时拒绝——回滚不该顺手吞掉用户刚写的东西。 */

export type RestoreOutcome = "loaded" | "rolledBack" | "dirty" | "failed";

/** 找到某个标签所在的叶子，才能拿到挂在上面的编辑器视图。 */
function leafOfTab(tabId: string): string | null {
  for (const leaf of collectLeaves(workspace.layout)) {
    if (leaf.tabs.includes(tabId)) return leaf.id;
  }
  return null;
}

export async function restoreVersion(path: string, content: string): Promise<RestoreOutcome> {
  const root = workspace.vault;
  if (!root) return "failed";

  const tab = Object.values(workspace.tabs).find((item) => samePath(item.path, path));
  if (tab?.dirty) return "dirty";

  if (tab) {
    const leaf = leafOfTab(tab.id);
    const view = leaf ? viewOf(leaf) : null;
    if (view) {
      // 旧版本可能带着另一份 front-matter：程序化整篇替换，走保护的白名单
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: content },
        userEvent: FRONT_MATTER_WRITE,
      });
      return "loaded";
    }
  }

  try {
    await writeNote(root, path, content);
    bumpFs();
    bumpIndex();
    await loadInto(path);
    return "rolledBack";
  } catch {
    showToast(t("notes.snapshots.failed"));
    return "failed";
  }
}
