import { syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import type { EditorState, Extension } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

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

const WIKI = /\[\[([^\]\n]+)\]\]/g;

/** `[[目标#小节|别名]]` 里真正要改的是 `目标#小节` 这一段。 */
function wikiAt(state: EditorState, pos: number): LinkTarget | null {
  const line = state.doc.lineAt(pos);
  WIKI.lastIndex = 0;
  for (;;) {
    const match = WIKI.exec(line.text);
    if (!match) return null;
    const start = line.from + match.index;
    const end = start + match[0].length;
    if (pos < start || pos > end) continue;
    const inner = match[1];
    const bar = inner.indexOf("|");
    const target = bar < 0 ? inner : inner.slice(0, bar);
    const from = start + 2;
    return { kind: "wiki", from, to: from + target.length, target };
  }
}

/** markdown 链接：向上找到 `Link` 节点，再取它里面的 `URL`。 */
function markdownAt(state: EditorState, pos: number): LinkTarget | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node && node.name !== "Link") node = node.parent;
  const url = node?.getChild("URL");
  if (!url) return null;
  return { kind: "md", from: url.from, to: url.to, target: state.sliceDoc(url.from, url.to) };
}

export function linkAt(state: EditorState, pos: number): LinkTarget | null {
  return wikiAt(state, pos) ?? markdownAt(state, pos);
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
export function linkEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey) return false;
      const element = (event.target as HTMLElement | null)?.closest(".cm-link, .cm-wikilink");
      if (!element) return false;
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
