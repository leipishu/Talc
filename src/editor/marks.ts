import { Facet, StateField, type EditorState, type Range } from "@codemirror/state";
import { type Decoration } from "@codemirror/view";
import { lineOf } from "./deco";
import { silentJump } from "./silent";

/** 两种"实时预览"：hybrid 保留标记只改样式，wysiwyg 把标记藏起来。 */
export type PreviewLevel = "hybrid" | "wysiwyg";

/** 当前编辑器状态处在哪一档预览。源码模式不挂实时预览扩展，读出来是 null；
 *  复制逻辑据此决定是否应用"直观模式复制格式"设置。 */
export const previewLevelFacet = Facet.define<PreviewLevel | null, PreviewLevel | null>({
  combine: (values) => values[0] ?? null,
});

/** 提示块扩展在当前模式是否开启：右键菜单据此决定要不要给"修改类型"。 */
export const calloutEnabledFacet = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? false,
});

/** VitePress 容器扩展在当前模式是否开启。 */
export const containerEnabledFacet = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? false,
});

/** 用户正在敲、还没按回车的那一行。`---` 与 ``` 在这一行上先保持源码形态，
 *  回车或把光标移走之后才算"落定"，这时才变成分割线 / 代码块。
 *
 *  这是**唯一**还会露出源码的地方，而且只限块级触发符：不露出就没法输入。
 *  行内标记（`**`、`[]()`、`#`）一律不露——见 `typingTest` 的注释。 */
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

function diffLineClass(text: string): string | null {
  const line = text.trimStart();
  if (line.startsWith("+++") || line.startsWith("---")) return null;
  if (line.startsWith("+") || line.startsWith("!")) return "hljs-addition";
  if (line.startsWith("-")) return "hljs-deletion";
  return null;
}

/** diff / patch 围栏逐行套红绿，和预览、导出保持同一套 class。 */
export function pushDiffLines(sink: Sink, first: number, last: number, lang: string): void {
  if (lang !== "diff" && lang !== "patch") return;
  const { state, out, clip } = sink;
  for (let number = first + 1; number < last; number++) {
    const line = state.doc.line(number);
    if (line.from < clip.from || line.from > clip.to) continue;
    const cls = diffLineClass(line.text);
    if (cls) out.push(lineOf(cls).range(line.from));
  }
}

/** 行内标记在直观模式下**永不露出**，无论光标停在哪。
 *
 *  以前光标贴着标记就把它原样显示（"正在输入"），结果是：点一下加粗文字的
 *  开头或结尾，`**` 就冒出来；点进链接，`[]()` 也冒出来。用户要的是
 *  "看不到 markdown"，那就一条路走到黑——半露半藏比全露更让人迷惑。
 *
 *  代价是标记不能直接手改，所以补了两条替代路径：
 *  1. 标记没写完时它还不是语法树里的 EmphasisMark（`**bo` 只是普通文本），
 *     照样看得见，打完收尾的 `**` 才一次性收起来；
 *  2. 链接的地址改成点击链接弹输入框来改（见 `linkEdit.ts`），不靠源码。
 *
 *  因此这里不再有 `typingTest` / `pendingTest`：装饰层不需要问"光标在不在标记里"。
 */
