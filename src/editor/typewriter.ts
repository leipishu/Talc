import { ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { settings } from "../app/settings";

/** 当前行锚在视口高度的比例：略高于正中，给下方留出"接下来写什么"的空间。 */
export const TYPEWRITER_ANCHOR = 0.45;

/** 打字机模式：输入或移动光标时把当前行维持在视口约 45% 高度。
 *  每次触发都读设置，设置页开关立刻生效，不必重建编辑器状态。 */
export function typewriterScroll() {
  return ViewPlugin.fromClass(
    class {
      private frame = 0;

      update(update: ViewUpdate): void {
        if (!settings().editor.typewriter) return;
        if (!update.docChanged && !update.selectionSet) return;
        if (!update.view.hasFocus) return;
        if (this.frame) return;
        const view = update.view;
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          this.center(view);
        });
      }

      destroy(): void {
        if (this.frame) cancelAnimationFrame(this.frame);
      }

      private center(view: ViewUpdate["view"]): void {
        const head = view.state.selection.main.head;
        const block = view.lineBlockAt(head);
        const scroller = view.scrollDOM;
        const target = block.top + block.height / 2 - scroller.clientHeight * TYPEWRITER_ANCHOR;
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scroller.scrollTop = Math.min(max, Math.max(0, target));
      }
    },
  );
}
