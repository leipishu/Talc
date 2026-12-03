import { StateField, type EditorState, type Range } from "@codemirror/state";
import { type Decoration } from "@codemirror/view";
import { lineOf } from "./deco";
import { silentJump } from "./silent";

/** 两种"实时预览"：hybrid 保留标记只改样式，wysiwyg 把标记藏起来。 */
export type PreviewLevel = "hybrid" | "wysiwyg";

/** 程序化跳转之后进入"抑制显示"状态，直到用户真的开始输入或用鼠标点选。
 *  没有这一层，大纲跳到 `## 标题` 会立刻把 `##` 露出来。 */
export const revealField = StateField.define<boolean>({
  // 新文档从"完全隐藏"起步：打开文件不该先把 `#` 或 `**` 摆在眼前
  create: () => true,
  update(suppressed, tr) {
    if (tr.annotation(silentJump)) return true;
    if (tr.isUserEvent("input") || tr.isUserEvent("select") || tr.isUserEvent("delete")) {
      return false;
    }
    return suppressed;
  },
});

function marksVisible(state: EditorState): boolean {
  return state.field(revealField, false) !== true;
}

/** 用户正在敲、还没按回车的那一行。`---` 与 ``` 在这一行上先保持源码形态，
 *  回车或把光标移走之后才算"落定"，这时才变成分割线 / 代码块。 */
export const openLineField = StateField.define<number>({
  create: () => -1,
  update(value, tr) {
    if (tr.annotation(silentJump)) return -1;
    if (!tr.docChanged) return tr.selection ? -1 : value;

    let newline = false;
    tr.changes.iterChanges((_from, _to, _fromNew, _toNew, inserted) => {
      if (inserted.toString().includes("\n")) newline = true;
    });
    if (newline) return -1;
    if (tr.isUserEvent("input.type") || tr.isUserEvent("delete")) {
      return tr.state.doc.lineAt(tr.newSelection.main.head).number;
    }
    return -1;
  },
});

/** 这一行还没落定：光标正在这行上打字，`---` 与 ``` 就先保持源码形态。
 *  只看"正在输入"这一条——以前把"文档最后一行"也算进来，结果文末本来就有的
 *  `---` 永远变不成分割线。 */
export function openBlock(state: EditorState, pos: number): boolean {
  return state.field(openLineField, false) === state.doc.lineAt(pos).number;
}

/** 一次重算的边界：增量重算时只允许在这个窗口里落装饰。 */
export interface Clip {
  from: number;
  to: number;
}

/** 收集装饰时反复要用到的三样东西。 */
export interface Sink {
  state: EditorState;
  out: Range<Decoration>[];
  clip: Clip;
}

export function inside(pos: number, clip: Clip): boolean {
  return pos >= clip.from && pos <= clip.to;
}

/** 块尾落在文档末尾时，`to - 1` 会指到上一行的换行符上，末尾那个空行就被漏掉了
 *  （刚敲完 ``` 回车，光标那行没有代码块底色）。 */
export function lastPos(state: EditorState, to: number): number {
  return to >= state.doc.length ? to : to - 1;
}

/** 行装饰与标记装饰都按 class 缓存成常量（见 deco.ts）。
 *  以前每个节点每次重算都 new 一个 Decoration，一篇 3000 行的文章每敲一个字
 *  要分配几百个对象；缓存之后同一份装饰在 RangeSet 里是同一个引用，
 *  CodeMirror 比对新旧集合时也能直接短路。 */
export function pushLines(sink: Sink, first: number, last: number, cls: string): void {
  const { state, out, clip } = sink;
  for (let i = first; i <= last; i++) {
    const line = state.doc.line(i);
    if (line.from < clip.from || line.from > clip.to) continue;
    out.push(lineOf(cls).range(line.from));
  }
}

export function pushLineDecorations(sink: Sink, from: number, to: number, cls: string): void {
  const first = sink.state.doc.lineAt(from).number;
  const last = sink.state.doc.lineAt(lastPos(sink.state, to)).number;
  pushLines(sink, first, last, cls);
}

/** 只有空光标、且光标停在标记本身或紧贴标记末尾时才算"正在输入"。
 *  打完 `##` 光标停在标记末尾 → 露出；再敲一个空格光标就落到标记外面 → 收起并套用样式。
 *  ``` 这类块级标记同理：回车换行后光标离开，围栏才收起来。
 *  程序化跳转后一律不露出：用户还没动手，露出来只会打断阅读。 */
export function typingTest(state: EditorState): (from: number, to: number) => boolean {
  if (!marksVisible(state)) return () => false;
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos >= from && pos <= to;
}

/** 比 typingTest 更严：光标必须已经进到标记里面（打在第一个字符之后）。
 *  用来判断"样式要不要先等一等"——点在行首（还没开始打）不算。 */
export function pendingTest(state: EditorState): (from: number, to: number) => boolean {
  if (!marksVisible(state)) return () => false;
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos > from && pos <= to;
}
