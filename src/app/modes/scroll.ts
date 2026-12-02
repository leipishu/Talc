import { EditorView } from "@codemirror/view";
import { silentJump } from "../../editor/silent";
import { activeView } from "./view";

/** 把光标移到第 line 行并滚到视野中间。搜索结果点击后用它。
 *  带上 silentJump：跳过去只看位置，不把这一行的 markdown 标记翻出来。
 *
 *  单独成文件是为了让 @codemirror/view 离开启动路径：
 *  这段代码只在「点搜索结果」时才需要，不该跟着会话存储一起被加载。 */
export function revealLine(line: number): void {
  const target = activeView();
  if (!target) return;
  const number = Math.min(Math.max(1, Math.round(line)), target.state.doc.lines);
  const pos = target.state.doc.line(number).from;
  target.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: "center" }),
    annotations: silentJump.of(true),
  });
  target.focus();
}
