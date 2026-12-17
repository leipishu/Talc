import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { openExternal } from "../ipc";
import { githubLinkAt } from "./mentions";

/** GitHub 浮层按需加载：命中判断与 Ctrl/Cmd+跳转留在首屏，真正的输入框
 *  只在左键点语法时下载，避免把整套表单代码塞进笔记模式静态依赖闭包。 */
export function githubEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const target = event.target;
      if (!(target instanceof HTMLElement) || !view.dom.contains(target)) return false;
      if (target.closest("a")) return false;

      const coords = view.posAtCoords({ x: event.clientX, y: event.clientY });
      const pos = coords ?? view.posAtDOM(target);
      const found = githubLinkAt(view, pos);
      if (!found) return false;

      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        void openExternal(found.href).catch(() => undefined);
        return true;
      }

      const rect = target.getBoundingClientRect();
      void import("./githubEdit").then(({ openGithubEditor }) => {
        openGithubEditor(view, found, { left: rect.left, bottom: rect.bottom });
      });
      return true;
    },
  });
}
