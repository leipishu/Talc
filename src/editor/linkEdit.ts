import { EditorView } from "@codemirror/view";
import type { EditorState, Extension } from "@codemirror/state";
import { linkSpan } from "./kit/linkSpan";
import { openExternal } from "../ipc";

/** 直观模式不显示 `[]()`，所以地址不能靠改源码来改。
 *
 *  点链接文字弹一个输入框，改的是语法树里那段 URL（或 `[[双链]]` 里的目标），
 *  链接文字本身一个字都不动。这是"永不露出标记"的必要配套：
 *  藏了标记就得给一个不用看标记也能改指向的入口。 */

export interface LinkTarget {
  kind: "md" | "wiki";
  /** 要改写的区间：md 是 URL 那段，wiki 是 `[[` 与 `|`/`]]` 之间的目标 */
  from: number;
  to: number;
  /** 当前指向 */
  target: string;
}

export function linkAt(state: EditorState, pos: number): LinkTarget | null {
  const span = linkSpan(state, pos, pos);
  if (!span || span.targetFrom < 0) return null;
  return {
    kind: span.kind,
    from: span.targetFrom,
    to: span.targetTo,
    target: state.sliceDoc(span.targetFrom, span.targetTo),
  };
}

/** 输入框：fixed 定位的浮层，回车保存、Esc 取消、点到别处取消。 */
class Popover {
  private readonly box: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private closed = false;

  constructor(
    private readonly view: EditorView,
    private readonly link: LinkTarget,
    anchor: { left: number; bottom: number },
  ) {
    this.box = document.createElement("div");
    this.box.className = "linkpop";
    // 贴着链接的左下角弹出；右边放不下就往回缩，不越过窗口
    const left = Math.min(anchor.left, window.innerWidth - 280);
    this.box.style.left = `${Math.round(Math.max(8, left))}px`;
    this.box.style.top = `${Math.round(anchor.bottom + 6)}px`;

    const label = document.createElement("span");
    label.className = "linkpop__label";
    label.textContent = link.kind === "wiki" ? "双链指向" : "链接地址";

    this.input = document.createElement("input");
    this.input.className = "linkpop__input";
    this.input.value = link.target;
    this.input.spellcheck = false;
    this.input.placeholder = link.kind === "wiki" ? "笔记名" : "https://";

    this.box.append(label, this.input);
    document.body.append(this.box);
    this.input.focus();
    this.input.select();

    this.input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        event.preventDefault();
        this.commit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.close(true);
      }
    });
    // 浮层外的按下就取消；输入框自己的事件不算
    window.addEventListener("mousedown", this.outside, true);
    this.view.scrollDOM.addEventListener("scroll", this.cancel, { passive: true });
  }

  private outside = (event: MouseEvent): void => {
    if (!this.box.contains(event.target as Node)) this.close(true);
  };

  private cancel = (): void => this.close(true);

  private commit(): void {
    const next = this.input.value.trim();
    if (next !== this.link.target) {
      this.view.dispatch({ changes: { from: this.link.from, to: this.link.to, insert: next } });
    }
    this.close(false);
  }

  close(refocus: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("mousedown", this.outside, true);
    this.view.scrollDOM.removeEventListener("scroll", this.cancel);
    this.box.remove();
    if (refocus) this.view.focus();
  }
}

/** 点链接文字打开输入框。Ctrl/Cmd+点击留给"打开"：笔记的双链跳转就在那一层。
 *
 *  用 click 而不是 mousedown：从链接里起手拖选文字也要能选中，
 *  按下就弹浮层会把拖选打断。 */
const EXTERNAL = /^(https?:|mailto:)/i;

export function linkEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0) return false;
      const element = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        ".cm-link, .cm-wikilink",
      );
      if (!element) return false;

      // Ctrl / Cmd + 点击：外链交给系统浏览器。双链不在这里处理——
      // 它要跳到另一篇笔记，属于笔记模块的跳转。
      if (event.ctrlKey || event.metaKey) {
        const href = hrefAt(view, element);
        if (!href || !EXTERNAL.test(href)) return false;
        event.preventDefault();
        void openExternal(href).catch(() => undefined);
        return true;
      }

      const link = linkAt(view.state, view.posAtDOM(element));
      if (!link) return false;
      // 锚点用链接元素自己的矩形：URL 那段在直观模式下是隐藏的，
      // 对它取 coordsAtPos 拿不到可信坐标。
      const rect = element.getBoundingClientRect();
      event.preventDefault();
      new Popover(view, link, { left: rect.left, bottom: rect.bottom });
      return true;
    },
  });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 链接元素指向的地址。语法树里的链接目标优先；自动链接没有"目标"这一层，
 *  直接取元素上的文字——邮箱要补 `mailto:`，否则系统浏览器不认。 */
function hrefAt(view: EditorView, element: HTMLElement): string | null {
  const pos = view.posAtDOM(element);
  const link = linkAt(view.state, pos);
  if (link && link.target) {
    return EXTERNAL.test(link.target) ? link.target : `mailto:${link.target}`;
  }
  const text = element.textContent?.trim() ?? "";
  if (EXTERNAL.test(text)) return text;
  return EMAIL.test(text) ? `mailto:${text}` : null;
}
