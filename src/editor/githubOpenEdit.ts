import type { EditorView } from "@codemirror/view";
import type { GithubLink } from "../ext/github";

type GithubHit = GithubLink & { from: number; to: number };

/** 编辑浮层按需下载：只在用户从悬停卡 / 右键菜单 / 弹窗点「编辑」时才加载表单代码。
 *  浮层位置由 `openGithubEditor` 按链接在编辑器里的实际坐标计算。 */
export function openGithubEditorAt(view: EditorView, found: GithubHit): void {
  void import("./githubEdit").then(({ openGithubEditor }) => {
    openGithubEditor(view, found);
  });
}
