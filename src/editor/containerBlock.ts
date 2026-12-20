import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import {
  CONTAINER_COLOR,
  containerHeaderStyle,
  containerLineStyle,
  isContainerKind,
  scanContainers,
  type ContainerKind,
} from "../doc/containers";
import { containerLabels } from "../i18n/callouts";

/** VitePress / VuePress 容器标题：圆角框顶部 + 标题，块级不可编辑。 */
export class ContainerHeaderWidget extends WidgetType {
  constructor(
    private readonly kind: string,
    private readonly title: string | null,
    private readonly solo: boolean,
  ) {
    super();
  }

  get editable(): boolean {
    return false;
  }

  override toDOM(): HTMLElement {
    const kind: ContainerKind = isContainerKind(this.kind) ? this.kind : "info";
    const head = document.createElement("div");
    head.className = `cm-container cm-callout--${CONTAINER_COLOR[kind]} cm-callout-label is-container-head`;
    head.style.cssText = containerHeaderStyle(kind, this.solo);
    const label = document.createElement("span");
    label.textContent = this.title ?? containerLabels()[kind];
    head.append(label);
    return head;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override eq(other: ContainerHeaderWidget): boolean {
    return other.kind === this.kind && other.title === this.title && other.solo === this.solo;
  }
}

/** 收起 `:::` 结束行：高度为 0，不占位。 */
class ContainerCloseWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = "is-container-close";
    el.style.display = "none";
    return el;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override eq(): boolean {
    return true;
  }
}

const CLOSE = Decoration.replace({
  block: true,
  widget: new ContainerCloseWidget(),
  atomic: true,
});

const CONTAINER_LINES = new Map<string, Decoration>();

function containerLine(kind: ContainerKind, last: boolean): Decoration {
  const key = `${kind}\u0000${last ? "1" : "0"}`;
  let deco = CONTAINER_LINES.get(key);
  if (!deco) {
    const edge = last ? " is-container-last" : "";
    deco = Decoration.line({
      class: `cm-container cm-callout--${CONTAINER_COLOR[kind]}${edge}`,
      attributes: { style: containerLineStyle(kind, last) },
    });
    CONTAINER_LINES.set(key, deco);
  }
  return deco;
}

/** 把 `:::` 容器块收进块级装饰：起始行换标题块，结束行收起，正文逐行套圆角框。 */
export function containerDecorations(state: EditorState, out: Range<Decoration>[]): void {
  for (const block of scanContainers(state)) {
    const open = state.doc.line(block.openLine);
    const close = state.doc.line(block.closeLine);
    const solo = block.openLine + 1 === block.closeLine;
    out.push(
      Decoration.replace({
        block: true,
        widget: new ContainerHeaderWidget(block.kind, block.title, solo),
        atomic: true,
      }).range(open.from, open.to),
    );
    out.push(CLOSE.range(close.from, close.to));
    for (let number = block.openLine + 1; number < block.closeLine; number++) {
      const line = state.doc.line(number);
      out.push(containerLine(block.kind, number === block.closeLine - 1).range(line.from));
    }
  }
}
