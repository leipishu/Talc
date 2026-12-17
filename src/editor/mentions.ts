import { Decoration, EditorView, WidgetType, hoverTooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { scanGithubLinks } from "../ext/github";
import { cardFor } from "./githubCard";
import { markOf } from "./deco";
import type { Sink } from "./marks";
type GithubLink = ReturnType<typeof scanGithubLinks>[number];

/** GitHub 语法：直观模式把标记换成 `@xxx` / `#123` 的可点链接，
 *  混合模式只给标记上色——原文还得看得见。预览与编辑器共用同一份扫描。 */

export function pushGithubLinks(sink: Sink, hideMarks: boolean): { from: number; to: number }[] {
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;
  const found: { from: number; to: number }[] = [];

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("[")) continue;
    for (const link of scanGithubLinks(line.text, line.from)) {
      if (hideMarks) {
        out.push(
          Decoration.replace({ widget: new GithubWidget(link), atomic: true }).range(
            link.from,
            link.to,
          ),
        );
      } else {
        out.push(markOf("cm-inline-code").range(link.from, link.to));
      }
      found.push({ from: link.from, to: link.to });
    }
  }
  return found;
}

/** 直观模式把整段标记换成可点的 `@xxx` / `#123`。
 *  整段是原子的：光标不会落在被隐藏的标记中间。 */
class GithubWidget extends WidgetType {
  constructor(private readonly link: GithubLink) {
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

export function githubLinkAt(view: EditorView, pos: number): GithubLink | null {
  if (pos < 0 || pos > view.state.doc.length) return null;
  const line = view.state.doc.lineAt(pos);
  if (!line.text.includes("[")) return null;
  return (
    scanGithubLinks(line.text, line.from).find((item) => pos >= item.from && pos <= item.to) ?? null
  );
}

/** 悬停名片：三种语法共用，离线时只显示名字与链接，不报错。 */
export function githubHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      const found = githubLinkAt(view, pos);
      if (!found) return null;
      return {
        pos: found.from,
        end: found.to,
        above: false,
        create: () => ({ dom: cardFor(found) }),
      };
    },
    { hoverTime: 260 },
  );
}
