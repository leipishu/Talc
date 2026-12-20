import { WidgetType } from "@codemirror/view";
import { calloutIconHtml, isCalloutKind } from "../doc/callouts";
import { calloutLabels } from "../i18n/callouts";

/** GitHub 提示块的标题行：图标 + 标题，作为块级 widget 插在提示块最前面。
 *
 *  不用行内替换装饰：行内 widget 会和首行正文挤在同一行，而且文字仍在可编辑流里。
 *  块级 widget 独立成块、不可编辑（CodeMirror 会给它加 contenteditable=false），
 *  CSS 再关掉选中与指针事件，标题就不可能被选中或改动。 */
export class CalloutHeaderWidget extends WidgetType {
  constructor(private readonly kind: string) {
    super();
  }

  get editable(): boolean {
    return false;
  }

  override toDOM(): HTMLElement {
    const kind = isCalloutKind(this.kind) ? this.kind : "note";
    const head = document.createElement("div");
    head.className = `cm-callout cm-callout--${kind} cm-callout-label is-callout-head`;
    head.innerHTML = calloutIconHtml(kind);
    const label = document.createElement("span");
    label.textContent = calloutLabels()[kind];
    head.append(label);
    return head;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override eq(other: CalloutHeaderWidget): boolean {
    return other.kind === this.kind;
  }
}
