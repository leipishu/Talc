import type { EditorView } from "@codemirror/view";
import type { GithubLink } from "../ext/github";

export interface GithubAnchor {
  left: number;
  bottom: number;
}

type GithubHit = GithubLink & { from: number; to: number };

/** 编辑浮层按需下载：只在用户从悬停卡 / 右键菜单 / 弹窗点「编辑」时才加载表单代码。 */
export function openGithubEditorAt(view: EditorView, found: GithubHit, anchor: GithubAnchor): void {
  void import("./githubEdit").then(({ openGithubEditor }) => {
    openGithubEditor(view, found, anchor);
  });
}
