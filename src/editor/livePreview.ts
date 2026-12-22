import { syntaxTree } from "@codemirror/language";
import { frontMatterField, frontMatterRange } from "./frontMatterField";
import { frontMatterGuard } from "./frontMatterGuard";
import { lineOf, markOf } from "./deco";
import { TaskWidget } from "./taskWidget";
import { scanEmbeds } from "./embedScan";
import type { EmbedRef } from "./embedRef";
import { ImageWidget } from "./embed";
import { NoteEmbedWidget } from "./noteEmbed";
import { notePathReader } from "./notePath";
import { embedRevealField, isRevealed } from "./embedReveal";
import { handleInline, INLINE, isWikiMark } from "./inline";
import { isFootnoteRef, pushFootnotes, scanFootnotes } from "./footnotes";
import { pushInlineMath, scanInlineMath } from "./mathInline";
import { pushComments, pushHtml } from "./htmlInline";
import { htmlRevealField } from "./htmlReveal";
import { footnoteHover } from "./footnoteEdit";
import { pushShortcodes } from "./emojiMarks";
import { pushGithubLinks } from "./mentions";
import { featureOn } from "../ext/features";
import { silentJump } from "./silent";
import type { FeatureMode } from "../app/features";
import { extBlockClick } from "./extClick";
import { linkEditor } from "./linkEdit";
import { listDrag } from "./listDrag";
import { semanticEditing } from "./semantic";
import { blockField, handleBlock, pushTableLines } from "./blocks";
import { inside, openLineField, type Clip, type PreviewLevel, type Sink } from "./marks";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { EditorState, Extension, Range } from "@codemirror/state";

/** 任务列表：`[ ]` 换成一个能点的方框，整行按完成态压暗。
 *  方框自己就是条目符号，前面那个圆点要一起收掉。
 *  混合模式下标记照旧显示，只加行样式。 */
function pushTask(sink: Sink, hideMarks: boolean, from: number, to: number): void {
  const done = sink.state.sliceDoc(from, to).toLowerCase().includes("x");
  const line = sink.state.doc.lineAt(from);
  if (inside(line.from, sink.clip)) {
    sink.out.push(lineOf(done ? "cm-task-line is-done" : "cm-task-line").range(line.from));
  }
  if (!hideMarks || !inside(from, sink.clip) || !inside(to, sink.clip)) return;
  sink.out.push(Decoration.replace({ widget: new TaskWidget(done, from, to) }).range(from, to));
}

/** 嵌入引用整段换成本体。先于语法树处理：换掉之后，
 *  里面的 `![`、`](`、URL 这些标记就都不该再单独上装饰了。
 *  混合模式也走这条路：那两档都是"看得见排版"的视图，嵌入没有理由还留着源码。
 *
 *  图片与笔记在这里分岔：图片去 `ImageWidget`，笔记去 `NoteEmbedWidget`。
 *  笔记嵌入只在笔记模式里渲染——博客与简单模式没有库和索引，保持纯文本
 *  （以前它会被当成图片，于是博客里出现一张指向 `.md` 的破图）。
 *
 *  返回真正画出来的区间：只有这些区间里的语法节点需要跳过。 */
function pushEmbeds(sink: Sink, refs: EmbedRef[], mode: FeatureMode): Clip[] {
  const drawn: Clip[] = [];
  const path = sink.state.facet(notePathReader);

  for (const ref of refs) {
    if (!inside(ref.from, sink.clip)) continue;

    if (ref.kind === "image") {
      sink.out.push(
        Decoration.replace({ widget: new ImageWidget(ref), atomic: true }).range(ref.from, ref.to),
      );
      drawn.push({ from: ref.from, to: ref.to });
      continue;
    }

    if (mode !== "notes") continue;
    // 右键「编辑嵌入」把这一段露成源码时不再替换
    if (isRevealed(sink.state, ref.from, ref.to)) continue;
    sink.out.push(
      Decoration.replace({
        widget: new NoteEmbedWidget(ref, path()),
        atomic: true,
      }).range(ref.from, ref.to),
    );
    drawn.push({ from: ref.from, to: ref.to });
  }
  return drawn;
}

/** 行内节点：任务方框、列表行、强调 / 链接的类名、标记的收起。
 *  返回 true 表示这个节点已经处理完，调用方不必再看。 */
function enterInline(
  node: { name: string; from: number; to: number; parent: string | undefined },
  sink: Sink,
  hideMarks: boolean,
  hidden: Set<number>,
): void {
  const { name, from, to, parent } = node;
  const { state, out, clip } = sink;
  if (name === "TaskMarker") {
    pushTask(sink, hideMarks, from, to);
    return;
  }

  // 列表条目挂个行类：条目之间的间距与"抓取区"都靠它，装饰本身不改内容
  if (name === "ListItem") {
    const line = state.doc.lineAt(from);
    if (inside(line.from, clip)) out.push(lineOf("cm-list-line").range(line.from));
  }

  const inline = INLINE[name];
  if (inline) {
    // 双链不是 markdown 链接：整段交给笔记自己的装饰，别套 cm-link
    if (name === "Link" && isWikiMark(state, from, from + 1)) return;
    out.push(markOf(inline).range(from, to));
    return;
  }
  handleInline(name, from, to, { state, out, hideMarks, hidden }, parent);
}

/** 在 [from, to] 里收集装饰。整篇重算与增量重算共用这一段。 */
function collect(
  state: EditorState,
  level: PreviewLevel,
  mode: FeatureMode,
  clip: Clip,
  out: Range<Decoration>[],
): void {
  const sink: Sink = { state, out, clip };
  const hideMarks = level === "wysiwyg";
  const callout = featureOn(mode, "callout");
  const front = frontMatterRange(state);

  // 混合与直观两档都把嵌入整段换成本体；源码模式保留语法，
  // 图片靠悬停预览看效果（见 `imageHover`）。
  const drawn = pushEmbeds(sink, scanEmbeds(state, clip), mode);
  const inEmbed = (from: number, to: number) =>
    drawn.some((span) => from >= span.from && to <= span.to);

  // 脚注 / 行内公式 / 原始 HTML / shortcode 都不在 lezer 的语法树里（或只有
  // 一个"标签"节点），按原文扫一遍再挂装饰。必须排在语法树之前：
  // 它们换掉/收起的区间，树里的节点不能再盖一层。
  // 脚注与行内公式在混合模式也按渲染结果画：它们是"语义单元"，
  // 留着 `[^1]` / `$x$` 源码既不能读也不能点，和直观模式割裂。
  // （collect 只在直观 / 混合两档跑，源码模式走另一条高亮路径。）
  const footnotes = scanFootnotes(state, clip);
  pushFootnotes(sink, true, footnotes);
  const math = featureOn(mode, "math") ? scanInlineMath(state, clip) : [];
  pushInlineMath(sink, true, math);
  pushHtml(sink, hideMarks);
  pushComments(sink);
  const shortcodes = pushShortcodes(sink, hideMarks);

  const claimed = (from: number, to: number) =>
    footnotes.refs.some((span) => from >= span.from && to <= span.to) ||
    math.some((span) => from >= span.from && to <= span.to) ||
    shortcodes.some((span) => from >= span.from && to <= span.to) ||
    github.some((span) => from >= span.from && to <= span.to);

  // GitHub 三种语法：与预览同一套判定，直观模式换成可见链接 + 悬停名片
  const github = featureOn(mode, "github") ? pushGithubLinks(sink, hideMarks) : [];

  // 块级逻辑整段收起的标记（围栏）登记在这里，行内那套跳过它们
  const hidden = new Set<number>();
  const quoted = new Set<number>();

  // 这一段已经被别的机制接管：front-matter、嵌入、脚注、行内公式、shortcode
  const skip = (from: number, to: number, name: string): boolean =>
    (front !== null && from >= front.from && to <= front.to) ||
    (drawn.length > 0 && inEmbed(from, to)) ||
    claimed(from, to) ||
    // `[^1]` 被解析器读成 Link（还带着后面的正文），整棵子树跳过
    (name === "Link" && isFootnoteRef(state, from)) ||
    // `[^1]: 正文` 会被解析成 LinkReference，正文那段还被当成 URL：
    // 脚注定义整行交给 pushFootnotes 统一处理，别让语法树再叠一层样式
    (name === "LinkReference" && isFootnoteRef(state, from));

  syntaxTree(state).iterate({
    from: clip.from,
    to: clip.to,
    enter: (node) => {
      const name = node.name;
      // 返回 false 才是"整棵子树跳过"；返回 undefined 只是不处理这一个节点，
      // 子节点照样会进来——脚注的 `[^1]` 于是被当成链接再收一遍，两层替换
      // 叠在同一个区间上，脚注编号就渲染不出来。
      if (skip(node.from, node.to, name)) return false;
      if (handleBlock(name, node.from, node.to, { ...sink, hideMarks, callout, hidden, quoted })) {
        return;
      }

      enterInline(
        { name, from: node.from, to: node.to, parent: node.node.parent?.name },
        sink,
        hideMarks,
        hidden,
      );
    },
  });
}

function buildDecorations(view: EditorView, level: PreviewLevel, mode: FeatureMode): DecorationSet {
  const { state } = view;
  const clip = { from: view.viewport.from, to: view.viewport.to };
  const out: Range<Decoration>[] = [];
  collect(state, level, mode, clip, out);
  pushTableLines({ state, out, clip }, level === "wysiwyg");
  return Decoration.set(out, true);
}

/** 这个窗口里有没有已存在的装饰。`between` 是二分查找，比整表重建便宜得多。 */
function intersects(set: DecorationSet, range: Clip): boolean {
  let hit = false;
  set.between(range.from, range.to, () => {
    hit = true;
  });
  return hit;
}

/** 只重算这几行，其余沿用上一版（已随改动映射过位置）。 */
function rebuild(
  state: EditorState,
  level: PreviewLevel,
  mode: FeatureMode,
  previous: DecorationSet,
  lines: number[],
): DecorationSet {
  const ranges: Clip[] = [];
  // 光标没动时上一次与这一次是同一行，不去重会把这一行的装饰加两遍
  for (const number of new Set(lines)) {
    if (number < 1 || number > state.doc.lines) continue;
    const line = state.doc.line(number);
    ranges.push({ from: line.from, to: line.to });
  }
  if (ranges.length === 0) return previous;

  const out: Range<Decoration>[] = [];
  for (const range of ranges) collect(state, level, mode, range, out);
  if (level !== "wysiwyg") {
    for (const range of ranges) pushTableLines({ state, out, clip: range }, false);
  }

  // 这几行本来就没有装饰，新算出来也是空的：集合完全没变，连重建都省了。
  // 纯正文输入（段落里没有标记）走的就是这条路，RangeSet 保持原引用，
  // CodeMirror 那边也就不会重画任何一行。
  if (out.length === 0 && !ranges.some((range) => intersects(previous, range))) {
    return previous;
  }

  return previous.update({
    filter: (from, to) => !ranges.some((range) => to >= range.from && from <= range.to),
    add: out,
    sort: true,
  });
}

/** 这些字符能改变块级结构（围栏、标题、引用、列表、表格、分割线）。
 *  改动里出现任何一个就整段重算；纯正文输入只重算动到的那几行。 */
const STRUCTURAL = /[\n\r`~*#<>\-_|=[\]()\\]/;

function structural(update: ViewUpdate): boolean {
  let hit = false;
  update.changes.iterChanges((from, to, _fromNew, _toNew, inserted) => {
    if (hit) return;
    if (STRUCTURAL.test(inserted.toString())) hit = true;
    else if (STRUCTURAL.test(update.startState.sliceDoc(from, to))) hit = true;
  });
  return hit;
}

function lineOfPos(state: EditorState, pos: number): number {
  return state.doc.lineAt(Math.max(0, Math.min(pos, state.doc.length))).number;
}

/** 改动了哪几行：起点行到终点行，再加上光标与旧光标所在的行。 */
function touchedLines(update: ViewUpdate, previousHead: number): number[] {
  const lines = new Set<number>();
  update.changes.iterChangedRanges((fromA, toA) => {
    const first = lineOfPos(update.startState, fromA);
    const last = lineOfPos(update.startState, toA);
    for (let number = first; number <= last; number++) lines.add(number);
  });
  lines.add(lineOfPos(update.state, update.state.selection.main.head));
  lines.add(lineOfPos(update.startState, previousHead));
  return [...lines];
}

function pluginFor(level: PreviewLevel, mode: FeatureMode) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      head: number;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, level, mode);
        this.head = view.state.selection.main.head;
      }

      update(update: ViewUpdate): void {
        // 程序化跳转即使没移动光标也要重算：它把"抑制露出"打开了。
        const jumped = update.transactions.some((tr) => tr.annotation(silentJump) !== undefined);
        // 后台解析推进也算：大文件首帧只解析了一部分，行内装饰要跟着补上
        const grew = syntaxTree(update.state) !== syntaxTree(update.startState);
        // 嵌入的"就地改源码"变了：光标可能一点没动（右键菜单直接露出），
        // 只看 docChanged / selectionSet 会漏掉这一下
        const revealed =
          update.startState.field(embedRevealField, false) !==
          update.state.field(embedRevealField, false);
        const htmlRevealed =
          update.startState.field(htmlRevealField, false) !==
          update.state.field(htmlRevealField, false);
        if (jumped || update.viewportChanged || grew || revealed || htmlRevealed) {
          this.decorations = buildDecorations(update.view, level, mode);
          this.head = update.state.selection.main.head;
          return;
        }

        const previousHead = this.head;
        this.head = update.state.selection.main.head;

        if (update.docChanged) {
          // 结构字符 → 整段重算；纯正文 → 只重算改动行与光标行
          if (structural(update)) {
            this.decorations = buildDecorations(update.view, level, mode);
            return;
          }
          this.decorations = rebuild(
            update.state,
            level,
            mode,
            this.decorations.map(update.changes),
            touchedLines(update, previousHead),
          );
          return;
        }

        if (!update.selectionSet) return;
        // 光标移动只影响"标记要不要露出来"，而这件事只和所在行有关
        this.decorations = rebuild(update.state, level, mode, this.decorations, [
          lineOfPos(update.startState, previousHead),
          lineOfPos(update.state, update.state.selection.main.head),
        ]);
      }
    },
    { decorations: (value) => value.decorations },
  );
}

/** 只把"整块换掉的 widget"当作原子区间（表格、分割线、图片）。
 *  以前把整个装饰集传进去，行内的 `**`、`[链接](url)` 也成了原子区间：
 *  点在加粗文字中间，光标会直接跳到这段的末尾——落点和鼠标对不上就是这么来的。 */
const ATOMIC_MEMO = new WeakMap<DecorationSet, WeakMap<DecorationSet, DecorationSet>>();

function atomicOf(blockSet: DecorationSet, markSet: DecorationSet): DecorationSet {
  const cached = ATOMIC_MEMO.get(blockSet)?.get(markSet);
  if (cached) return cached;

  const ranges: Range<Decoration>[] = [];
  for (const set of [blockSet, markSet]) {
    set.between(0, 1e9, (from, to, value) => {
      if (value.spec.atomic) ranges.push(value.range(from, to));
    });
  }
  const atomic = Decoration.set(ranges, true);

  const byMarks = ATOMIC_MEMO.get(blockSet) ?? new WeakMap<DecorationSet, DecorationSet>();
  byMarks.set(markSet, atomic);
  ATOMIC_MEMO.set(blockSet, byMarks);
  return atomic;
}

export function livePreview(level: PreviewLevel, mode: FeatureMode): Extension {
  const plugin = pluginFor(level, mode);
  const blocks = blockField(level, mode);
  return [
    frontMatterField,
    // front-matter 折起来之后主编辑区碰不到它：改动落进去直接丢弃、光标夹回正文
    frontMatterGuard(),
    openLineField,
    htmlRevealField,
    // 嵌入的"就地改源码"状态：只有这一段露着源码，其余照常渲染
    embedRevealField,
    blocks,
    plugin,
    semanticEditing(level),
    extBlockClick,
    // 拖拽排序只在"看得见排版"的两档里给：源码模式是纯文本编辑，行号与语法色才是主角
    listDrag,
    // 标记全藏起来之后，链接地址只能点开输入框改；混合模式看得见源码，不需要
    level === "wysiwyg" ? [linkEditor()] : [],
    // 悬停编号看正文：两档都要有，混合模式一样需要
    footnoteHover(),
    EditorView.atomicRanges.of((view) =>
      atomicOf(
        view.state.field(blocks, false) ?? Decoration.none,
        view.plugin(plugin)?.decorations ?? Decoration.none,
      ),
    ),
  ];
}
