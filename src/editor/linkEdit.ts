import { EditorView } from "@codemirror/view";
import { Facet } from "@codemirror/state";
import type { EditorState, Extension } from "@codemirror/state";
import { linkSpan } from "./kit/linkSpan";
import { openExternal } from "../ipc";
import { isImeKey } from "../app/ime";
import { t } from "../i18n";

/** 双链的行为由笔记侧提供，编辑器核心只认接口：表格单元格里也要能染出
 *  已解析 / 未解析两种颜色，Ctrl+点击也要和正文双链一样跳转。 */
export interface WikiLinkHooks {
  resolved: (target: string, from: string) => boolean;
  open: (target: string) => void;
}

export const wikiLinkHooks = Facet.define<WikiLinkHooks, WikiLinkHooks | null>({
  combine: (values) => values[0] ?? null,
});

/** 直观模式不显示 `[]()`，所以地址不能靠改源码来改。
 *
 *  点链接文字弹一个输入框，改的是语法树里那段 URL（或 `[[双链]]` 里的目标），
 *  链接文字本身一个字都不动。这是"永不露出标记"的必要配套：
 *  藏了标记就得给一个不用看标记也能改指向的入口。
 *
 *  表格单元格里的链接复用同一个浮层（见 `table/input.ts`），所以浮层本身
 *  不依赖 CodeMirror 视图，提交与失焦交回调用方处理。 */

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

export interface LinkPopoverOptions {
  target: string;
  anchor: { left: number; bottom: number };
  label?: string;
  placeholder?: string;
  /** 回车或失焦提交；值没有变化时不调用 */
  onCommit: (next: string) => void;
  /** 取消（Esc / 点别处 / 滚动）：refocus 为 true 表示该把焦点还回去 */
  onClose?: (refocus: boolean) => void;
  /** 跟着这个滚动容器滚动时收起浮层；表格里传编辑器滚动层 */
  scrollTarget?: HTMLElement | null;
}

/** 输入框：fixed 定位的浮层，回车保存、Esc 取消、点到别处取消。 */
class Popover {
  private readonly box: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private closed = false;

  constructor(private readonly options: LinkPopoverOptions) {
    this.box = document.createElement("div");
    this.box.className = "linkpop";
    // 贴着链接的左下角弹出；右边放不下就往回缩，不越过窗口
    const left = Math.min(options.anchor.left, window.innerWidth - 280);
    this.box.style.left = `${Math.round(Math.max(8, left))}px`;
    this.box.style.top = `${Math.round(options.anchor.bottom + 6)}px`;

    const label = document.createElement("span");
    label.className = "linkpop__label";
    label.textContent = options.label ?? t("editor.link.address");

    this.input = document.createElement("input");
    this.input.className = "linkpop__input";
    this.input.value = options.target;
    this.input.spellcheck = false;
    this.input.placeholder = options.placeholder ?? "https://";

    this.box.append(label, this.input);
    document.body.append(this.box);
    this.input.focus();
    this.input.select();

    this.input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (isImeKey(event)) return;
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
    options.scrollTarget?.addEventListener("scroll", this.cancel, { passive: true });
  }

  private outside = (event: MouseEvent): void => {
    if (!this.box.contains(event.target as Node)) this.close(true);
  };

  private cancel = (): void => this.close(true);

  private commit(): void {
    const next = this.input.value.trim();
    if (next !== this.options.target) this.options.onCommit(next);
    this.close(false);
  }

  close(refocus: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("mousedown", this.outside, true);
    this.options.scrollTarget?.removeEventListener("scroll", this.cancel);
    this.box.remove();
    this.options.onClose?.(refocus);
  }
}

export function openLinkPopover(options: LinkPopoverOptions): void {
  new Popover(options);
}

const EXTERNAL = /^(https?:|mailto:)/i;

/** Ctrl/Cmd+左键打开外链：三种视图模式、三种工作模式共用。
 *
 *  和编辑浮层拆成两个扩展：源码/混合模式看得见标记、没有编辑浮层，
 *  但浏览器打开这条规则在所有模式里都得一致。 */
export function externalLinkEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || (!event.ctrlKey && !event.metaKey)) return false;
      const element = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        ".cm-link, .cm-wikilink, a[href]",
      );
      if (!element) return false;
      const href = hrefAt(view, element);
      if (!href || !EXTERNAL.test(href)) return false;
      event.preventDefault();
      void openExternal(href).catch(() => undefined);
      return true;
    },
  });
}

/** 左键点链接文字打开输入框。Ctrl/Cmd+左键让给 `externalLinkEditor()`。
 *
 *  用 click 而不是 mousedown：从链接里起手拖选文字也要能选中，
 *  按下就弹浮层会把拖选打断。 */
export function linkEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey) return false;
      const element = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        ".cm-link, .cm-wikilink",
      );
      if (!element) return false;

      const link = linkAt(view.state, view.posAtDOM(element));
      if (!link) return false;
      // 锚点用链接元素自己的矩形：URL 那段在直观模式下是隐藏的，
      // 对它取 coordsAtPos 拿不到可信坐标。
      const rect = element.getBoundingClientRect();
      event.preventDefault();
      openLinkPopover({
        target: link.target,
        anchor: { left: rect.left, bottom: rect.bottom },
        label: link.kind === "wiki" ? t("editor.link.wikiTarget") : t("editor.link.address"),
        placeholder: link.kind === "wiki" ? t("editor.link.noteName") : "https://",
        onCommit: (next) => {
          if (next !== link.target) {
            view.dispatch({ changes: { from: link.from, to: link.to, insert: next } });
          }
        },
        onClose: (refocus) => {
          if (refocus) view.focus();
        },
        scrollTarget: view.scrollDOM,
      });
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
