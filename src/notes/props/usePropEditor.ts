import type { FieldValue } from "../../doc/frontmatter";
import { fieldsOf, removeField, setField, splitFrontMatter } from "../../doc/frontmatter";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";
import { viewOf } from "../editor/cache";
import { scheduleSave } from "../io";
import { activeTab, updateTabText } from "../store/tabs";
import { setWorkspace, workspace } from "../store/workspace";

/** 属性面板的写入逻辑：改属性 = 改正文。
 *
 *  有视图就 dispatch（撤销栈保留），没有就写回会话。每敲一个键都重写一遍
 *  正文会把光标和撤销栈搅乱，所以调用方只在失焦/回车时调 `edit`。 */

function ensureFront(text: string, key: string, value: string): string {
  if (splitFrontMatter(text).present) return text;
  return `---\n${key}: ${value}\n---\n\n${text}`;
}

export function usePropEditor() {
  const tab = () => activeTab();
  const text = () => tab()?.text ?? "";
  const fields = () => fieldsOf(text());

  const write = (next: string): void => {
    const current = tab();
    if (!current) return;
    const view = viewOf(workspace.activeLeaf);
    if (view) {
      // 属性面板写的就是 front-matter：走主编辑区保护的白名单
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
        userEvent: FRONT_MATTER_WRITE,
      });
      updateTabText(current.id, next);
    } else {
      setWorkspace("tabs", current.id, { text: next, dirty: next !== current.saved });
    }
    scheduleSave(current.id);
  };

  const edit = (name: string, raw: string, original: FieldValue): void => {
    const next: FieldValue = Array.isArray(original)
      ? raw
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : raw;
    write(setField(text(), name, next));
  };

  const add = (name: string, value: string): void => {
    const key = name.trim();
    if (!key) return;
    write(setField(ensureFront(text(), key, value.trim()), key, value.trim()));
  };

  const remove = (name: string): void => {
    write(removeField(text(), name));
  };

  return { tab, fields, edit, add, remove };
}
