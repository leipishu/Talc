/** 列表拖动期间的文档装饰：原文收起来，落点开一个带层级提示的洞。 */

import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import type { DecorationSet } from "@codemirror/view";
import { StateEffect, StateField } from "@codemirror/state";

/** 落点的"洞"：高度与被拎起来的那一块相同，其它条目因此真的让位。
 *  左缩进与提示标签标出落下去之后的层级。 */
class GapWidget extends WidgetType {
  constructor(
    private readonly height: number,
    private readonly indentPx: number,
    private readonly hint: string,
  ) {
    super();
  }

  override eq(other: GapWidget): boolean {
    return (
      other.height === this.height && other.indentPx === this.indentPx && other.hint === this.hint
    );
  }

  override get estimatedHeight(): number {
    return this.height;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = "cm-list-gap";
    el.style.height = `${this.height}px`;
    el.style.marginLeft = `${this.indentPx}px`;
    el.dataset.hint = this.hint;
    return el;
  }
}

/** 被拎起来的那一段原文：从排版流里收掉（高度归零），位置让给落点的洞。 */
class BlankWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  override get estimatedHeight(): number {
    return 0;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    return document.createElement("div");
  }
}

export interface Preview {
  from: number;
  to: number;
  gap: number;
  height: number;
  indentPx: number;
  hint: string;
}

export const PREVIEW = StateEffect.define<Preview | null>();

function previewSet(preview: Preview | null): DecorationSet {
  if (!preview) return Decoration.none;
  return Decoration.set(
    [
      Decoration.replace({ block: true, widget: new BlankWidget() }).range(
        preview.from,
        preview.to,
      ),
      Decoration.widget({
        block: true,
        widget: new GapWidget(preview.height, preview.indentPx, preview.hint),
        side: -1,
      }).range(preview.gap),
    ],
    true,
  );
}

/** 预览只改装饰、不改文档：撤销栈里仍然只有松手时那一步。 */
export const previewField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    for (const effect of tr.effects) {
      if (effect.is(PREVIEW)) return previewSet(effect.value);
    }
    return tr.docChanged ? set.map(tr.changes) : set;
  },
  provide: (field) => EditorView.decorations.from(field),
});
