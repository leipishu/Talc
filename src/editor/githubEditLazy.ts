import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { openExternal } from "../ipc";
import { closeGithubHover, githubLinkAt } from "./mentions";

/** 命中判定只看事件目标是否落在带 `data-gh-href` 的标记上，和普通链接
 *  `closest(".cm-link")` 的口径一致：点行尾空白、行内其它文字都只是移动光标，
 *  不会误弹编辑浮层，也不会误触跳转。
 *
 *  GitHub 浮层按需加载：真正的输入框只在左键点语法时下载，避免把整套表单
 *  代码塞进笔记模式静态依赖闭包。
 *
 *  `allowEdit` 跟普通链接的触发口径一致：直观模式左键弹浮窗，混合 / 源码
 *  模式左键仍是把光标放进源码里编辑；三种模式的 Ctrl/Cmd+左键都直接跳转。 */
export function githubEditor(allowEdit: boolean): Extension {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return false;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".cm-tooltip")) return false;
      closeGithubHover(view);
      return false;
    },
    click(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const target = event.target;
      if (!(target instanceof HTMLElement) || !view.dom.contains(target)) return false;
      if (target.closest("a")) return false;

      const element = target.closest<HTMLElement>("[data-gh-href]");
      if (!element) return false;
      const found = githubLinkAt(view, view.posAtDOM(element));
      if (!found) return false;

      closeGithubHover(view);
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        void openExternal(found.href).catch(() => undefined);
        return true;
      }
      if (!allowEdit) return false;

      const rect = element.getBoundingClientRect();
      event.preventDefault();
      void import("./githubEdit").then(({ openGithubEditor }) => {
        openGithubEditor(view, found, { left: rect.left, bottom: rect.bottom });
      });
      return true;
    },
  });
}
