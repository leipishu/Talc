import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { openExternal } from "../ipc";
import { githubLinkAt } from "./mentions";

/** 点击坐标必须落在 GH 语法的字符矩形里。
 *  行尾空白处 posAtCoords 会返回 `to`，只比区间会把"点后面空白"也当成链接。 */
function clickedInside(
  view: EditorView,
  event: MouseEvent,
  found: { from: number; to: number },
): boolean {
  const start = view.coordsAtPos(found.from, 1);
  const end = view.coordsAtPos(found.to, -1);
  if (!start || !end) return false;
  const left = Math.min(start.left, end.left);
  const right = Math.max(start.right, end.right);
  const top = Math.min(start.top, end.top);
  const bottom = Math.max(start.bottom, end.bottom);
  return (
    event.clientX >= left - 1 &&
    event.clientX <= right + 1 &&
    event.clientY >= top - 1 &&
    event.clientY <= bottom + 1
  );
}

/** GitHub 浮层按需加载：命中判断与 Ctrl/Cmd+跳转留在首屏，真正的输入框
 *  只在左键点语法时下载，避免把整套表单代码塞进笔记模式静态依赖闭包。
 *
 *  `allowEdit` 跟普通链接的触发口径一致：直观模式左键弹浮窗，混合模式
 *  左键仍是把光标放进源码里编辑；两种模式的 Ctrl/Cmd+左键都直接跳转。 */
export function githubEditor(allowEdit: boolean): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const target = event.target;
      if (!(target instanceof HTMLElement) || !view.dom.contains(target)) return false;
      if (target.closest("a")) return false;

      const coords = view.posAtCoords({ x: event.clientX, y: event.clientY });
      const pos = coords ?? view.posAtDOM(target);
      const found = githubLinkAt(view, pos);
      const onWidget = Boolean(target.closest("[data-gh-href]"));
      if (!found || (!onWidget && !clickedInside(view, event, found))) return false;

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        void openExternal(found.href).catch(() => undefined);
        return true;
      }
      if (!allowEdit) return false;

      const rect = target.getBoundingClientRect();
      event.preventDefault();
      void import("./githubEdit").then(({ openGithubEditor }) => {
        openGithubEditor(view, found, { left: rect.left, bottom: rect.bottom });
      });
      return true;
    },
  });
}
