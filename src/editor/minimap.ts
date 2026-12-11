import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { showMinimap } from "@replit/codemirror-minimap";

/** VS Code 式右侧缩略图。
 *
 *  社区包负责画缩略文本、选区与滚动跟随；这里补三件它没做的事：
 *  - 点击/拖动跳转（按纵向比例映射到 scrollTop）；
 *  - 滚轮直接滚正文；
 *  - 去掉它给 `.cm-editor` 加的纵向滚动，避免出现第二条滚动条。 */

function jumpTo(event: PointerEvent, view: EditorView): void {
  const host = event.currentTarget as HTMLElement;
  const rect = host.getBoundingClientRect();
  if (rect.height <= 0) return;
  const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  const { scrollHeight, clientHeight } = view.scrollDOM;
  view.scrollDOM.scrollTop = ratio * scrollHeight - clientHeight / 2;
}

function handlers() {
  let dragging = false;
  return {
    pointerdown(event: PointerEvent, view: EditorView) {
      if (event.button !== 0) return;
      event.preventDefault();
      dragging = true;
      try {
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      } catch {
        // 指针已经抬起：不需要捕获
      }
      jumpTo(event, view);
    },
    pointermove(event: PointerEvent, view: EditorView) {
      if (!dragging) return;
      event.preventDefault();
      jumpTo(event, view);
    },
    pointerup(event: PointerEvent) {
      dragging = false;
      try {
        (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
      } catch {
        // 捕获早就丢了
      }
    },
    pointercancel() {
      dragging = false;
    },
    wheel(event: WheelEvent, view: EditorView) {
      event.preventDefault();
      // deltaMode 1 是「行」，换算成大致像素
      view.scrollDOM.scrollTop += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    },
  };
}

const theme = EditorView.theme({
  "&": { overflow: "hidden" },
  ".cm-minimap-gutter": {
    backgroundColor: "transparent",
    borderLeft: "1px solid var(--stroke)",
  },
  ".cm-minimap-inner": { backgroundColor: "transparent" },
});

export function minimap(): Extension {
  return [
    showMinimap.compute(["doc"], () => ({
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-minimap-host";
        return { dom };
      },
      displayText: "characters",
      showOverlay: "always",
      eventHandlers: handlers(),
    })),
    theme,
  ];
}
