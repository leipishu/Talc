import { ViewPlugin } from "@codemirror/view";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

/** CM 的高度图是"每块 border-box 高度之和"。块级 widget 一旦用了纵向 margin，
 *  那截空白它看不见，高度图就比真实 DOM 矮；越靠后的行差得越多，鼠标点到的
 *  位置和光标落点也就越对不上。这个自检把差值当场打出来，并指名是哪个元素
 *  的 margin 造成的。生产构建里 `import.meta.env.DEV` 是常量 false，整段会被摇掉。 */
export function heightAudit(): Extension {
  if (!import.meta.env.DEV) return [];
  return ViewPlugin.define(() => ({
    update(update: ViewUpdate) {
      if (!update.docChanged && !update.viewportChanged) return;
      update.view.requestMeasure({ read: () => report(update.view) });
    },
  }));
}

function report(view: EditorView): void {
  const actual = Math.round(view.contentDOM.getBoundingClientRect().height);
  const mapped = Math.round(view.contentHeight);
  const drift = actual - mapped;
  if (Math.abs(drift) <= 1) return;

  const blame: string[] = [];
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>("*")) {
    const style = getComputedStyle(el);
    const top = parseFloat(style.marginTop) || 0;
    const bottom = parseFloat(style.marginBottom) || 0;
    if (top || bottom) blame.push(`${el.className || el.tagName} ${top}/${bottom}`);
  }
  console.warn(
    `[talc] 高度图比实际 DOM 矮 ${drift}px（实际 ${actual} / 高度图 ${mapped}）`,
    blame.length ? blame : "没有块级元素带纵向 margin，检查别的高度来源",
  );
}
