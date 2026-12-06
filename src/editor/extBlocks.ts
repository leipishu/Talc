import { syntaxTree } from "@codemirror/language";
import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import type { FeatureMode } from "../app/features";
import { extKindOf, parseBlock, type ExtKind } from "../ext/blockSource";
import { anyFeature, featureOn } from "../ext/features";
import { fillExtElement } from "../ext/hydrate";
import { t } from "../i18n";
import { fenceClosed } from "./fence";

/** 整块换成渲染结果。点它进可视化编辑器，源码留在源码 / 混合视图里。 */
class ExtBlockWidget extends WidgetType {
  constructor(
    private readonly kind: ExtKind,
    private readonly code: string,
  ) {
    super();
  }

  override eq(other: ExtBlockWidget): boolean {
    return other.kind === this.kind && other.code === this.code;
  }

  override toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = `ext-block ext-block--${this.kind} ext-block--editor`;
    el.dataset.extBlock = this.kind;

    // 常驻入口：点正文进可视化，点「源码」直接落到源码模式
    const tools = document.createElement("div");
    tools.className = "ext-block__tools";
    tools.append(this.tool("visual", t("ext.block.visual")));
    if (this.kind !== "canvas") tools.append(this.tool("source", t("ext.block.source")));
    const body = document.createElement("div");
    body.className = "ext-block__body";
    fillExtElement(body, this.kind, this.code);

    el.append(tools, body);
    return el;
  }

  private tool(action: string, label: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ext-block__tool";
    button.dataset.extOpen = action;
    button.textContent = label;
    return button;
  }

  /** 让点击落到 widget 上，由 `extClick` 统一处理。 */
  override ignoreEvent(): boolean {
    return false;
  }
}

interface BlockRange {
  from: number;
  to: number;
  body: string;
}

function replace(block: BlockRange, kind: ExtKind): Range<Decoration> {
  return Decoration.replace({
    block: true,
    widget: new ExtBlockWidget(kind, block.body),
    atomic: true,
  }).range(block.from, block.to);
}

function cursorInside(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.head > from && range.head < to);
}

/** `$$ … $$` 块。Lezer 的 markdown 语法不认识它，只能按行扫；
 *  围栏里的同名行由调用方按区间排除。 */
function dollarBlocks(state: EditorState): BlockRange[] {
  const out: BlockRange[] = [];
  let number = 1;
  while (number <= state.doc.lines) {
    const line = state.doc.line(number);
    const single = /^\$\$(.+)\$\$\s*$/.exec(line.text);
    if (single) {
      out.push({ from: line.from, to: line.to, body: (single[1] ?? "").trim() });
      number++;
      continue;
    }
    if (line.text.trim() !== "$$") {
      number++;
      continue;
    }
    let close = 0;
    for (let next = number + 1; next <= state.doc.lines; next++) {
      if (state.doc.line(next).text.trim() === "$$") {
        close = next;
        break;
      }
    }
    if (!close) break;
    const last = state.doc.line(close);
    out.push({
      from: line.from,
      to: last.to,
      body: state.doc.sliceString(line.to, last.from).trim(),
    });
    number = close + 1;
  }
  return out;
}

function pushFences(state: EditorState, mode: FeatureMode, out: Range<Decoration>[]): BlockRange[] {
  const fences: BlockRange[] = [];
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== "FencedCode" && node.name !== "CodeBlock") return;
      const fence = { from: node.from, to: node.to, body: "" };
      fences.push(fence);
      const kind = extKindOf(state.doc.lineAt(node.from).text);
      if (!kind || !featureOn(mode, kind)) return;
      if (!fenceClosed(state, node.from, node.to)) return;
      if (cursorInside(state, node.from, node.to)) return;
      fence.body = parseBlock(kind, state.doc.sliceString(node.from, node.to));
      out.push(replace(fence, kind));
    },
  });
  return fences;
}

/** 把公式 / 图表 / 白板收进块级装饰。没闭合的围栏、光标所在的块都保持源码，
 *  否则用户刚敲下 ``` 就看不到自己在打什么。 */
export function pushExtBlocks(
  state: EditorState,
  mode: FeatureMode,
  out: Range<Decoration>[],
): void {
  if (!anyFeature(mode)) return;

  const fences = pushFences(state, mode, out);
  if (!featureOn(mode, "math")) return;

  for (const block of dollarBlocks(state)) {
    if (fences.some((fence) => block.from >= fence.from && block.to <= fence.to)) continue;
    if (cursorInside(state, block.from, block.to)) continue;
    out.push(replace(block, "math"));
  }
}

/** 点击块 widget：按语法树重新定位围栏，不用 widget 创建时的偏移——
 *  块前面的文字改过之后，那个偏移已经不准了。 */
export function fenceAt(view: EditorView, pos: number): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, 1);
  while (node && node.name !== "FencedCode" && node.name !== "CodeBlock") node = node.parent;
  return node;
}

/** `$$` 块不在语法树里，按行扫一遍找包含 pos 的那一段。 */
export function mathRangeAt(state: EditorState, pos: number): BlockRange | null {
  return dollarBlocks(state).find((block) => pos >= block.from && pos <= block.to) ?? null;
}
