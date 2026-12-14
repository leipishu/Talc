import type { EditorState } from "@codemirror/state";
import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import { HIDE, lineOf, markOf } from "./deco";
import type { Clip, Sink } from "./marks";

/** 脚注：`[^1]` 是引用，`[^1]: 正文` 是定义。
 *
 *  lezer 的 markdown 解析器（1.8）没有脚注扩展，`[^1]` 会被读成"方括号链接 +
 *  上标"：两个脚注之间整段文字都落在同一个 Link 里，直观模式下连方括号一起被
 *  收起，正文看起来像被吞了。所以这里按原文扫描，并且让语法树跳过这段。 */

export interface FootnoteRef {
  from: number;
  to: number;
  label: string;
}

export interface FootnoteDef {
  from: number;
  to: number;
  label: string;
}

export interface Footnotes {
  refs: FootnoteRef[];
  defs: FootnoteDef[];
}

const REF = /\[\^([^\]\s]+)\]/g;
const DEF = /^\s{0,3}\[\^([^\]\s]+)\]:(.*)$/;

/** 只扫视口内的行。脚注很少，扫整篇也不贵，但没有必要。 */
export function scanFootnotes(state: EditorState, clip: Clip): Footnotes {
  const refs: FootnoteRef[] = [];
  const defs: FootnoteDef[] = [];
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    const def = DEF.exec(line.text);
    if (def) {
      const start = line.from + line.text.indexOf("[^");
      // 连同后面的冒号一起收：`[^1]:` 是标记，不是正文
      const colon = line.text.indexOf("]:", start - line.from);
      defs.push({ from: start, to: line.from + colon + 2, label: def[1] });
      continue;
    }
    REF.lastIndex = 0;
    let match = REF.exec(line.text);
    while (match) {
      const from = line.from + match.index;
      refs.push({ from, to: from + match[0].length, label: match[1] });
      match = REF.exec(line.text);
    }
  }
  return { refs, defs };
}

/** 这一段文字是不是脚注引用（语法树里的 Link 起点）。
 *  `[^1]` 会被读成 Link，交给脚注装饰处理后必须跳过整棵子树。 */
export function isFootnoteRef(state: EditorState, from: number): boolean {
  return state.doc.sliceString(from, Math.min(from + 2, state.doc.length)) === "[^";
}

class FootnoteWidget extends WidgetType {
  constructor(private readonly label: string) {
    super();
  }

  override eq(other: FootnoteWidget): boolean {
    return other.label === this.label;
  }

  /** 点一下跳到定义：脚注是"引用 ↔ 定义"的两头结构，
   *  只显示编号不能跳的话，长文里等于没有这个功能。 */
  override toDOM(view: EditorView): HTMLElement {
    const sup = document.createElement("sup");
    sup.className = "cm-fn";
    sup.textContent = this.label;
    sup.title = `脚注 ${this.label}`;
    sup.addEventListener("mousedown", (event) => event.preventDefault());
    sup.addEventListener("click", (event) => {
      event.preventDefault();
      const target = definitionOf(view.state, this.label);
      if (target !== null) view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
    });
    return sup;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** 找到 `[^label]:` 那一行的起点。 */
function definitionOf(state: EditorState, label: string): number | null {
  const needle = `[^${label}]:`;
  const at = state.doc.toString().indexOf(needle);
  return at < 0 ? null : at + needle.length;
}

/** 把脚注引用与定义挂上装饰。直观模式把 `[^1]` 换成上标数字，
 *  定义行只把 `[^1]:` 收起来、正文照常显示——和 Obsidian 的阅读视图一致。 */
export function pushFootnotes(sink: Sink, hideMarks: boolean, found: Footnotes): void {
  for (const ref of found.refs) {
    if (sink.out.some((range) => range.from === ref.from)) continue;
    sink.out.push(
      hideMarks
        ? Decoration.replace({ widget: new FootnoteWidget(ref.label) }).range(ref.from, ref.to)
        : markOf("cm-mark-dim").range(ref.from, ref.to),
    );
  }

  for (const def of found.defs) {
    const line = sink.state.doc.lineAt(def.from);
    if (line.from >= sink.clip.from && line.from <= sink.clip.to) {
      sink.out.push(lineOf("cm-fn-def").range(line.from));
    }
    if (!hideMarks) continue;
    sink.out.push(HIDE.range(def.from, def.to));
    const rest = sink.state.doc.sliceString(def.to, line.to).trim();
    if (rest) {
      const at = line.from + line.text.indexOf(rest);
      sink.out.push(markOf("cm-mark-dim").range(at, at + rest.length));
    }
  }
}
