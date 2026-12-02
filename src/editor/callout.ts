import { WidgetType } from "@codemirror/view";
import { t, type MessageKey } from "../i18n";

const LABELS: Record<string, MessageKey> = {
  note: "callout.note",
  tip: "callout.tip",
  important: "callout.important",
  warning: "callout.warning",
  caution: "callout.caution",
};

/** 直观模式把 `[!NOTE]` 换成一个标签。
 *  用 widget 而不是 CSS `::before`：首行同时挂着引用块的竖线伪元素，
 *  两个 `::before` 抢同一个节点，标签会被竖线的绝对定位压成一条竖排文字。 */
export class CalloutWidget extends WidgetType {
  constructor(private readonly kind: string) {
    super();
  }

  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = `cm-callout-label cm-callout-label--${this.kind}`;
    span.textContent = t(LABELS[this.kind] ?? "callout.note");
    return span;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override eq(other: CalloutWidget): boolean {
    return other.kind === this.kind;
  }
}
