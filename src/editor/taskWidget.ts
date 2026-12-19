import { WidgetType } from "@codemirror/view";

/** 任务列表的方框。点击切换由列表拖动插件统一接管：
 *  按下先进入"可能是拖动"，没移动就松手才算勾选，避免抓框时误勾。 */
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

  override toDOM(): HTMLElement {
    const box = document.createElement("span");
    box.className = this.done ? "cm-task is-done" : "cm-task";
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-checked", String(this.done));
    return box;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}
