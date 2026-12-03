import { EditorView } from "@codemirror/view";

/** 收起来的围栏行（卡片的一条边）不接鼠标：那一行字号是 0，
 *  点上去光标会落进去却看不见，像是"点了没反应"或"落点跑到别处"。
 *  要改语言就点有语言的那一行标题，或者去源码模式。 */
const SHUT = ".cm-code-open.is-shut, .cm-code-close.is-shut";

export const fenceClickGuard = EditorView.domEventHandlers({
  mousedown(event, view) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest(SHUT)) return false;
    // 键盘导航仍然可以进去，只是鼠标别往这条边上放光标
    event.preventDefault();
    view.focus();
    return true;
  },
});
