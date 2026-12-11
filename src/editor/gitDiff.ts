import { EditorView, GutterMarker, ViewPlugin, gutter } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { gitMarksField } from "./gitDiffState";
import { closeGitPeek, toggleGitPeek } from "./gitPeek";

/** 源码模式的 git diff 行标：只在行号左侧画一条小色条，不涂行背景。
 *
 *  状态（基线 + 折好的标记）在 `gitDiffState.ts`，取基线在 `gitBaseline.ts`；
 *  这里只管画，以及点删除点时弹出的浮层。 */

type Kind = "add" | "mod" | "del" | "moddel";

class Mark extends GutterMarker {
  constructor(
    private readonly kind: Kind,
    /** 删除点自己带行号：点击时按它取原文，不靠像素反推是哪一行。 */
    private readonly line = 0,
  ) {
    super();
  }

  /** 同一个点上重画时复用 DOM：行号与类型都没变就算同一个标记。 */
  override eq(other: GutterMarker): boolean {
    return other instanceof Mark && other.kind === this.kind && other.line === this.line;
  }

  override toDOM(): HTMLElement {
    const el = document.createElement("span");
    el.className = `cm-git-mark cm-git-mark-${this.kind}`;
    if (this.line > 0) el.dataset.line = String(this.line);
    if (this.kind === "del") {
      el.append(dot());
    } else if (this.kind === "moddel") {
      // 删得比插得多：蓝条照常，删除点落在同一行的顶端
      el.append(bar("mod"), dot());
    } else {
      el.append(bar(this.kind));
    }
    return el;
  }
}

function bar(kind: "add" | "mod"): HTMLElement {
  const el = document.createElement("span");
  el.className = `cm-git-bar cm-git-bar-${kind}`;
  return el;
}

function dot(): HTMLElement {
  const el = document.createElement("span");
  el.className = "cm-git-dot";
  return el;
}

const ADD = new Mark("add");
const MOD = new Mark("mod");

/** 行号左侧的 6px 槽：新增绿条、修改蓝条、删除红点。点红点摊开被删掉的原文。 */
export const gitDiffGutter = gutter({
  class: "cm-git-gutter",
  lineMarker(view, line) {
    const marks = view.state.field(gitMarksField);
    const number = view.state.doc.lineAt(line.from).number;
    const deleted = marks.deleted.has(number);
    const modified = marks.modified.has(number);
    if (deleted && modified) return new Mark("moddel", number);
    if (deleted) return new Mark("del", number);
    if (modified) return MOD;
    if (marks.added.has(number)) return ADD;
    return null;
  },
  initialSpacer: () => ADD,
  // 行标变化不伴随文档变化时（比如刚取到基线），明确告诉 gutter 需要重画，
  // 避免等到下次滚动才出现
  lineMarkerChange: (update: ViewUpdate) =>
    update.startState.field(gitMarksField) !== update.state.field(gitMarksField),
  domEventHandlers: {
    mousedown(view, line, event) {
      // 行号优先取标记自己带的：gutter 的几何定位受内边距、折行、sticky 影响，
      // 用它反推会点到隔壁行。点在色条外面（仍是这一格）时再往下找一次。
      const target = event.target as HTMLElement | null;
      const marked =
        target?.closest<HTMLElement>("[data-line]") ??
        target?.closest(".cm-gutterElement")?.querySelector<HTMLElement>("[data-line]");
      const number = marked?.dataset.line
        ? Number(marked.dataset.line)
        : view.state.doc.lineAt(line.from).number;
      const removed = view.state.field(gitMarksField).removed.get(number);
      if (removed === undefined) return false;
      event.preventDefault();
      toggleGitPeek(view, number, removed);
      return true;
    },
  },
});

/** 正文一变，浮层里的「原文」就不再对应任何位置：直接收起。
 *  视口变化（滚动）也一并处理，浮层是绝对定位，不跟着正文走。 */
export const gitPeekGuard = ViewPlugin.define(() => ({
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) closeGitPeek();
  },
}));

export const gitDiffTheme = EditorView.theme({
  ".cm-git-gutter": { width: "6px", padding: "0" },
  ".cm-git-gutter .cm-gutterElement": { padding: "0", width: "6px" },
  ".cm-git-mark": {
    display: "block",
    position: "relative",
    width: "6px",
    height: "100%",
  },
  ".cm-git-bar": {
    position: "absolute",
    left: "0",
    top: "0",
    bottom: "0",
    width: "3px",
    borderRadius: "1px",
  },
  ".cm-git-bar-add": { background: "var(--diff-add)" },
  ".cm-git-bar-mod": { background: "var(--accent)" },
  ".cm-git-dot": {
    position: "absolute",
    left: "0",
    top: "2px",
    width: "5px",
    height: "5px",
    borderRadius: "50%",
    background: "var(--diff-del)",
  },
  // 删除点的浮层：贴在行号槽右侧、对齐到被点的那一行（定位在 gitPeek.ts）。
  // 样式跟着主题走而不进 panels.css——它只存在于源码模式的编辑器里。
  ".git-peek": {
    position: "absolute",
    zIndex: "var(--z-pop)",
    display: "flex",
    flexDirection: "column",
    minWidth: "200px",
    maxWidth: "min(560px, 70%)",
    maxHeight: "45%",
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    boxShadow: "var(--shadow-1)",
    overflow: "hidden",
  },
  ".git-peek-head": {
    padding: "5px 10px",
    borderBottom: "1px solid var(--stroke)",
    color: "var(--text-2)",
    fontFamily: "var(--font-ui)",
    fontSize: "var(--fs-meta)",
  },
  ".git-peek-body": { padding: "4px 0", overflow: "auto" },
  ".git-peek-line": {
    display: "flex",
    gap: "8px",
    padding: "0 10px",
    minHeight: "1.55em",
    fontFamily: "var(--font-mono)",
    fontSize: "var(--fs-meta)",
    lineHeight: "1.55",
  },
  ".git-peek-sign": { flex: "none", color: "var(--diff-del)", userSelect: "none" },
  ".git-peek-code": {
    minWidth: "0",
    color: "var(--text-1)",
    whiteSpace: "pre",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
});
