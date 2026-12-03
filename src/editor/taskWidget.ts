import { EditorView, WidgetType } from "@codemirror/view";

/** 任务列表的方框。点一下就把 `[ ]` 和 `[x]` 对调——这是唯一一个
 *  藏起来之后仍然能直接操作的标记，否则勾选还得先把光标挪进去。 */
export class TaskWidget extends WidgetType {
  constructor(
    private readonly done: boolean,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }

  override eq(other: TaskWidget): boolean {
    return other.done === this.done && other.from === this.from && other.to === this.to;
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("span");
    box.className = this.done ? "cm-task is-done" : "cm-task";
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-checked", String(this.done));
    box.addEventListener("mousedown", (event) => {
      // 不要走默认的选区行为：按下就勾，光标位置不动
      event.preventDefault();
      view.dispatch({
        changes: { from: this.from, to: this.to, insert: this.done ? "[ ]" : "[x]" },
        userEvent: "input",
      });
    });
    return box;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}
