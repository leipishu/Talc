import type { EditorState } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { t } from "../i18n";
import { markOf } from "./deco";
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

/** 同一个编辑器视图里，每条脚注最近一次被点击的引用位置。
 *  定义行的编号点回去时优先回到这一处，而不是永远回到全文第一个引用。 */
const lastReferences = new WeakMap<EditorView, Map<string, number>>();

function rememberReference(view: EditorView, label: string, from: number): void {
  let map = lastReferences.get(view);
  if (!map) {
    map = new Map();
    lastReferences.set(view, map);
  }
  map.set(label, from);
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const CONTINUATION = /^\s{2,}\S/;

function referenceOnLine(line: { from: number; text: string }, label: string): number | null {
  REF.lastIndex = 0;
  let match = REF.exec(line.text);
  while (match) {
    if (match[1] === label) return line.from + match.index + match[0].length;
    match = REF.exec(line.text);
  }
  return null;
}

/** 全文按行查找某条脚注的定义与第一个引用。
 *  跳过围栏代码块与定义续行：代码块里写 `[^1]: ...` 只是示例，不能把跳转带偏。 */
function findFootnote(
  state: EditorState,
  label: string,
): { ref: number | null; def: number | null } {
  let ref: number | null = null;
  let def: number | null = null;
  let fence: string | null = null;
  let continuation = false;

  for (let number = 1; number <= state.doc.lines; number++) {
    const line = state.doc.line(number);
    const marker = FENCE.exec(line.text)?.[1];
    if (marker) {
      if (fence === null) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continuation = false;
      continue;
    }
    if (fence !== null) continue;
    if (continuation) {
      if (CONTINUATION.test(line.text)) continue;
      continuation = false;
    }
    const defMatch = DEF.exec(line.text);
    if (defMatch) {
      continuation = true;
      if (def === null && defMatch[1] === label) {
        const start = line.from + line.text.indexOf("[^");
        const colon = line.text.indexOf("]:", start - line.from);
        def = line.from + colon + 2;
      }
      continue;
    }
    if (ref === null) ref = referenceOnLine(line, label);
  }
  return { ref, def };
}

/** 在全文脚注里按标签找定义。 */
function locateDefinition(state: EditorState, label: string): number | null {
  return findFootnote(state, label).def;
}

/** 和源码模式预览同一套跳转口径：只把目标滚到视口中间，不改选区。
 *  来回点击时每次都按当前点击的引用重新定位，不会受上一次选区位置影响。 */
function jumpTo(view: EditorView, target: number): void {
  view.dispatch({ effects: EditorView.scrollIntoView(target, { y: "center" }) });
}

/** 找要回去的引用：优先回到上次点击的那一处，失效了再退回全文第一个引用。 */
function locateReference(view: EditorView, label: string): number | null {
  const needle = `[^${label}]`;
  const remembered = lastReferences.get(view)?.get(label);
  if (
    remembered !== undefined &&
    view.state.doc.sliceString(remembered, remembered + needle.length) === needle
  ) {
    return remembered + needle.length;
  }
  return findFootnote(view.state, label).ref;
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
    // `cm-sup` 提供字号与上标位移，`cm-fn` 只负责脚注自己的配色与内边距
    sup.className = "cm-fn cm-sup";
    sup.textContent = this.label;
    sup.title = `脚注 ${this.label}`;
    sup.addEventListener("mousedown", (event) => event.preventDefault());
    sup.addEventListener("click", (event) => {
      // 拖着选文字松手时也会派发 click：这时不能跳走，否则选到一半整页就跑了
      const picked = window.getSelection();
      if (picked && !picked.isCollapsed) return;
      event.preventDefault();
      rememberReference(view, this.label, view.posAtDOM(sup));
      const target = locateDefinition(view.state, this.label);
      if (target !== null) jumpTo(view, target);
    });
    return sup;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** 定义行开头的编号：点击跳回正文里第一个引用。
 *  只让编号可点，后面的正文保持普通文本，不再整行悬停 / 点击跳转。 */
class FootnoteDefWidget extends WidgetType {
  constructor(private readonly label: string) {
    super();
  }

  override eq(other: FootnoteDefWidget): boolean {
    return other.label === this.label;
  }

  override toDOM(view: EditorView): HTMLElement {
    const sup = document.createElement("sup");
    sup.className = "cm-fn cm-sup";
    sup.textContent = this.label;
    sup.title = t("editor.footnote.back");
    sup.addEventListener("mousedown", (event) => event.preventDefault());
    sup.addEventListener("click", (event) => {
      const picked = window.getSelection();
      if (picked && !picked.isCollapsed) return;
      event.preventDefault();
      const target = locateReference(view, this.label);
      if (target !== null) jumpTo(view, target);
    });
    return sup;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** 同一行里连着两个脚注时，`[^1]，还有第二个[^2]` 会被 Superscript 扩展
 *  解析成一个横跨整段的 Link，中间那句普通文字也跟着套上链接色。
 *  两个引用之间的区间单独压回正文颜色，把这段"假链接"抵消掉。 */
function pushGaps(sink: Sink, refs: FootnoteRef[]): void {
  const byLine = new Map<number, FootnoteRef[]>();
  for (const ref of refs) {
    const line = sink.state.doc.lineAt(ref.from).number;
    const list = byLine.get(line) ?? [];
    list.push(ref);
    byLine.set(line, list);
  }
  for (const list of byLine.values()) {
    list.sort((a, b) => a.from - b.from);
    for (let index = 1; index < list.length; index += 1) {
      const prev = list[index - 1];
      const next = list[index];
      if (!prev || !next || next.from <= prev.to) continue;
      sink.out.push(markOf("cm-fn-gap").range(prev.to, next.from));
    }
  }
}

/** 把脚注引用与定义挂上装饰。直观模式把 `[^1]` 换成上标数字，
 *  定义行只把 `[^1]:` 收起来、正文照常显示——和 Obsidian 的阅读视图一致。 */
export function pushFootnotes(sink: Sink, hideMarks: boolean, found: Footnotes): void {
  pushGaps(sink, found.refs);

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
    if (!hideMarks) continue;
    sink.out.push(
      Decoration.replace({ widget: new FootnoteDefWidget(def.label) }).range(def.from, def.to),
    );
    const rest = sink.state.doc.sliceString(def.to, line.to).trim();
    if (rest) {
      const at = line.from + line.text.indexOf(rest);
      sink.out.push(markOf("cm-mark-dim").range(at, at + rest.length));
    }
  }
}
