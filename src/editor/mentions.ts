import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  EditorView,
  WidgetType,
  closeHoverTooltip,
  hoverTooltip,
} from "@codemirror/view";
import type { EditorState, Extension } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { scanGithubLinks } from "../ext/github";
import { cardFor } from "./githubCard";
import { openGithubEditorAt } from "./githubOpenEdit";
import { frontMatterRange } from "./frontMatterField";
import type { Sink } from "./marks";

type GithubSpan = ReturnType<typeof scanGithubLinks>[number];

/** GitHub 语法：直观模式把标记换成 `@xxx` / `#123` 的可点链接，
 *  混合与源码模式保留原文并高亮——三种模式共用同一份扫描。 */

const CODE_NODES = new Set(["FencedCode", "CodeBlock", "InlineCode"]);

/** 代码块 / 行内代码里写的是示例，不是可点的 GitHub 语法。 */
function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (CODE_NODES.has(node.name)) return true;
    node = node.parent;
  }
  return false;
}

/** 扫出一段文档区间里所有的 GitHub 语法，供装饰层与源码高亮共用。 */
export function scanGithubIn(state: EditorState, clip: { from: number; to: number }): GithubSpan[] {
  const last = Math.min(clip.to, state.doc.length);
  const firstLine = state.doc.lineAt(Math.max(0, Math.min(clip.from, last))).number;
  const lastLine = state.doc.lineAt(last).number;
  const front = frontMatterRange(state);
  const found: GithubSpan[] = [];

  for (let number = firstLine; number <= lastLine; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("[")) continue;
    for (const link of scanGithubLinks(line.text, line.from)) {
      if (front && link.from >= front.from && link.to <= front.to) continue;
      if (inCode(state, link.from)) continue;
      found.push(link);
    }
  }
  return found;
}

/** 带 `data-gh-href` 的标记：点击与悬停都靠它定位，和普通链接的 DOM 命中口径一致。 */
export function githubMark(link: { href: string }, cls: string): Decoration {
  return Decoration.mark({
    class: cls,
    attributes: { "data-gh-href": link.href },
  });
}

export function pushGithubLinks(sink: Sink, hideMarks: boolean): { from: number; to: number }[] {
  const { state, out, clip } = sink;
  const found = scanGithubIn(state, clip);
  for (const link of found) {
    if (hideMarks) {
      out.push(
        Decoration.replace({ widget: new GithubWidget(link), atomic: true }).range(
          link.from,
          link.to,
        ),
      );
    } else {
      out.push(githubMark(link, "cm-inline-code").range(link.from, link.to));
    }
  }
  return found.map(({ from, to }) => ({ from, to }));
}

/** 直观模式把整段标记换成可点的 `@xxx` / `#123`。
 *  整段是原子的：光标不会落在被隐藏的标记中间。 */
class GithubWidget extends WidgetType {
  constructor(private readonly link: GithubSpan) {
    super();
  }

  override eq(other: GithubWidget): boolean {
    return other.link.href === this.link.href && other.link.label === this.link.label;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-link";
    span.dataset.ghHref = this.link.href;
    span.textContent = this.link.label;
    return span;
  }

  /** 左键要弹编辑浮层、Ctrl+左键要跳外链，事件必须交给视图层。
   *  atomic 已经挡住了光标落进标记内部，不需要再吞掉鼠标事件。 */
  override ignoreEvent(): boolean {
    return false;
  }
}

/** 命中的字符区间按 `side` 换算：`side` 是鼠标在 `pos` 的哪一侧，
 *  行尾空白处 `pos` 会落在链接末尾，不能把它算成链接本身。 */
export function githubLinkAt(view: EditorView, pos: number, side: -1 | 1 = 1): GithubSpan | null {
  const state = view.state;
  const char = side < 0 ? pos - 1 : pos;
  if (char < 0 || char > state.doc.length) return null;
  const line = state.doc.lineAt(Math.min(char, state.doc.length));
  if (!line.text.includes("[")) return null;
  return (
    scanGithubLinks(line.text, line.from).find((item) => char >= item.from && char < item.to) ??
    null
  );
}

/** 与 hoverTooltip 相同的命中口径：按坐标求位置与 side，再判断鼠标所在字符
 *  是否落在 GitHub 语法里。点击用它兜底，保证"能触发悬停的区域就能点击"。 */
export function githubLinkAtPoint(view: EditorView, x: number, y: number): GithubSpan | null {
  const pos = view.posAtCoords({ x, y });
  if (pos === null) return null;
  const coords = view.coordsAtPos(pos);
  if (!coords || y < coords.top || y > coords.bottom) return null;
  const side: -1 | 1 = x < coords.left ? -1 : 1;
  return githubLinkAt(view, pos, side);
}

/** 悬停名片：三种语法共用，离线时只显示名字与链接，不报错。 */
const GH_HOVER = hoverTooltip(
  (view, pos, side) => {
    const found = githubLinkAt(view, pos, side);
    if (!found) return null;
    return {
      pos: found.from,
      end: found.to,
      above: false,
      create: () => ({
        dom: cardFor(found, {
          onEdit: () => {
            closeGithubHover(view);
            openGithubEditorAt(view, found);
          },
        }),
      }),
    };
  },
  { hoverTime: 260 },
);

/** 关闭 GitHub 悬停卡：只关自己这一份，不误伤图片 / 脚注的悬停。 */
export function closeGithubHover(view: EditorView): void {
  const active = view.state.field(GH_HOVER.active, false);
  if (active && active.length > 0) view.dispatch({ effects: closeHoverTooltip(GH_HOVER) });
}

const HOVER_EXT: Extension = [
  GH_HOVER,
  EditorView.domEventHandlers({
    mousemove(event, view) {
      const active = view.state.field(GH_HOVER.active, false);
      if (!active || active.length === 0) return false;
      const target = event.target as HTMLElement | null;
      // 指针还在 GitHub 语法字符上，或者已经移进卡片内部：保持展开
      if (target?.closest?.("[data-gh-href]") || target?.closest?.(".cm-tooltip")) return false;
      closeGithubHover(view);
      return false;
    },
  }),
];

export function githubHover(): Extension {
  return HOVER_EXT;
}
