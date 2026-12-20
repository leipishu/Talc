import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { EditorState, Extension, Range } from "@codemirror/state";
import { lineOf, markOf } from "./deco";
import { frontMatterRange } from "./frontMatterField";
import { isFootnoteRef, scanFootnotes } from "./footnotes";
import type { FootnoteDef, FootnoteRef, Footnotes } from "./footnotes";
import { scanGithubIn } from "./mentions";
import { pushCalloutHighlight, type SourceCalloutFlags } from "./sourceCallouts";

/** 源码模式下按语法节点上色。
 *
 *  lezer-markdown 把所有包裹符号（`#`、`>`、`-`、`**`、`` ` ``、`[]()`）
 *  都映射到同一个 tag `processingInstruction`，HighlightStyle 只能给它们
 *  同一种颜色。要做到"不同符号不同色"，只能按节点名逐个加 class。
 *
 *  代价是源码模式多一次视口扫描；只扫视口，不扫全文。 */
const TOKEN: Record<string, string> = {
  HeaderMark: "cm-tok-hash",
  QuoteMark: "cm-tok-quote",
  ListMark: "cm-tok-list",
  TaskMarker: "cm-tok-task",
  EmphasisMark: "cm-tok-em",
  StrikethroughMark: "cm-tok-strike",
  CodeMark: "cm-tok-code",
  InlineCode: "cm-src-inline-code",
  LinkMark: "cm-tok-link",
  URL: "cm-tok-url",
  LinkTitle: "cm-tok-title",
  CodeInfo: "cm-tok-info",
  Escape: "cm-tok-escape",
  TableDelimiter: "cm-tok-table",
  TableHeader: "cm-src-table-head",
  HTMLTag: "cm-tok-html",
  HTMLBlock: "cm-tok-html",
  Comment: "cm-tok-html",
  CommentBlock: "cm-tok-html",
  Entity: "cm-tok-escape",
  HorizontalRule: "cm-src-rule",
};

type GithubSpan = ReturnType<typeof scanGithubIn>[number];
type StyleKey = "punct" | "keyword" | "muted" | "attr" | "string" | "value" | "link";

/** 源码模式里的 GitHub 语法按词法分段上色：标记符号、关键字、属性名、字符串、值各一色。
 *  全部用内联样式，不新增 CSS 类；`data-gh-href` 仍留在每一段上，悬停与点击才能命中。 */
const GH_STYLE: Record<StyleKey, string> = {
  punct: "color:var(--md-hash)",
  keyword: "color:var(--code-keyword);font-weight:600",
  muted: "color:var(--text-3)",
  attr: "color:var(--code-attr)",
  string: "color:var(--md-code)",
  value: "color:var(--code-number);font-weight:600",
  link: "color:var(--md-link);font-weight:600",
};

const GH_USER = /^(@)(\[gh-user\])$/;
const GH_THREAD = /^(#\[)(gh-(?:issue|pr))(\s*;\s*)(proj)(=)("[^"]*")(\])$/;
const GH_THREAD_KEYS: StyleKey[] = [
  "punct",
  "keyword",
  "muted",
  "attr",
  "muted",
  "string",
  "punct",
];

interface GhSegment {
  from: number;
  to: number;
  style: StyleKey;
}

function segments(match: RegExpExecArray, keys: StyleKey[]): GhSegment[] {
  const out: GhSegment[] = [];
  let offset = 0;
  for (let i = 1; i < match.length; i++) {
    const part = match[i] ?? "";
    const key = keys[i - 1];
    if (part && key) out.push({ from: offset, to: offset + part.length, style: key });
    offset += part.length;
  }
  return out;
}

function githubSegments(marker: string): GhSegment[] {
  const user = GH_USER.exec(marker);
  if (user) return segments(user, ["punct", "keyword"]);
  const thread = GH_THREAD.exec(marker);
  if (thread) return segments(thread, GH_THREAD_KEYS);
  return [{ from: 0, to: marker.length, style: "muted" }];
}

function githubMark(link: GithubSpan, from: number, to: number, style: string): Range<Decoration> {
  return Decoration.mark({
    attributes: { "data-gh-href": link.href, style },
  }).range(from, to);
}

function pushGithubTokens(state: EditorState, link: GithubSpan, out: Range<Decoration>[]): void {
  const marker = state.sliceDoc(link.markFrom, link.markTo);
  for (const seg of githubSegments(marker)) {
    out.push(
      githubMark(link, link.markFrom + seg.from, link.markFrom + seg.to, GH_STYLE[seg.style]),
    );
  }
  const style = link.kind === "user" ? GH_STYLE.link : GH_STYLE.value;
  out.push(githubMark(link, link.markTo, link.to, style));
}

/** front-matter 的键名：`title:`、`tags:` 这类顶格的 `名字 + 冒号`。 */
const FRONT_KEY = /^([A-Za-z0-9_][\w.-]*)(\s*:)/;

/** 源码模式的脚注标记：`[^1]` / `[^1]:` 用语法色，但不再套链接下划线。
 *  inclusive 让这层装饰包在语法高亮的内层 span 外面，后代选择器才压得住。 */
const FN_TOK = Decoration.mark({ class: "cm-fn-tok", inclusive: true });
/** 假链接覆盖到的普通正文（两个脚注之间、被误判成 URL 的定义正文）压回正文色。 */
const FN_GAP = Decoration.mark({ class: "cm-fn-gap", inclusive: true });

/** 给脚注引用与定义标记上色，并把同一行里被解析器连成整段 Link 的区间登记出来。 */
function pushFootnoteMarks(state: EditorState, found: Footnotes, out: Range<Decoration>[]): void {
  const byLine = new Map<number, FootnoteRef[]>();
  for (const ref of found.refs) {
    const line = state.doc.lineAt(ref.from).number;
    const list = byLine.get(line) ?? [];
    list.push(ref);
    byLine.set(line, list);
  }
  for (const list of byLine.values()) {
    list.sort((a, b) => a.from - b.from);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) continue;
    if (list.length > 1) out.push(FN_GAP.range(first.from, last.to));
    for (const ref of list) out.push(FN_TOK.range(ref.from, ref.to));
  }
  for (const def of found.defs) out.push(FN_TOK.range(def.from, def.to));
}

/** `[^1]: 正文` 被解析成 LinkReference 时，整段正文会落进一个 URL 节点；
 *  把正文区间标成普通文本，去掉链接色与下划线。带行内格式的定义不会被解析成
 *  LinkReference，走的是普通 Paragraph 分支，行内代码 / 强调仍照常高亮。 */
function pushDefBody(
  state: EditorState,
  from: number,
  defs: FootnoteDef[],
  out: Range<Decoration>[],
): void {
  const def = defs.find((item) => item.from === from);
  if (!def) return;
  const line = state.doc.lineAt(def.from);
  if (line.to > def.to) out.push(FN_GAP.range(def.to, line.to));
}

function build(view: EditorView, githubOn: boolean, callouts: SourceCalloutFlags): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const front = frontMatterRange(state);
  const footnotes = scanFootnotes(state, {
    from: view.viewport.from,
    to: view.viewport.to,
  });
  pushFootnoteMarks(state, footnotes, out);
  // GitHub 语法：按词法分段上色（见 pushGithubTokens），树里的 URL / 链接节点全部跳过，
  // 否则 `https://…` 会被拆成蓝色下划线、`[gh-user]` 被当成引用链接。
  const github = githubOn
    ? scanGithubIn(state, { from: view.viewport.from, to: view.viewport.to }).filter(
        (link) => !(front && link.from >= front.from && link.to <= front.to),
      )
    : [];

  // front-matter：整段压回正文样式（YAML 里的 `#`、`---` 会被 markdown 语法树
  // 当成标题与分隔线），再单独给分隔线和键名上色——元数据要一眼看出边界和字段，
  // 但不必整段刷底色
  if (front) {
    const first = state.doc.lineAt(front.from).number;
    const last = state.doc.lineAt(front.to).number;
    for (let number = first; number <= last; number++) {
      const line = state.doc.line(number);
      out.push(lineOf("cm-src-frontmatter").range(line.from));
      const trimmed = line.text.trim();
      if (trimmed === "---" || trimmed === "...") {
        out.push(markOf("cm-fm-rule").range(line.from, line.to));
        continue;
      }
      const key = FRONT_KEY.exec(line.text);
      if (key) out.push(markOf("cm-fm-key").range(line.from, line.from + key[1].length));
    }
  }

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      // 元数据块里的语法节点不上色，避免 YAML 被当成标题/分隔线
      if (front && node.from >= front.from && node.to <= front.to) return false;
      // GitHub 语法由 pushGithubTokens 分段上色，树里的 URL / 链接节点不再叠一层
      if (github.some((link) => node.from >= link.from && node.to <= link.to)) return false;
      // 脚注在 lezer 里被误解析成链接 / 引用式链接：整棵子树跳过，
      // 交给 pushFootnoteMarks 统一上色（与直观 / 混合模式的跳过口径一致）
      if (node.name === "Link" && isFootnoteRef(state, node.from)) return false;
      // `[!NOTE]` 也会被 lezer 当成快捷链接：跳过它，避免链接下划线压住提示块标记
      if (
        node.name === "Link" &&
        /^\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i.test(state.sliceDoc(node.from, node.to))
      ) {
        return false;
      }
      if (node.name === "LinkReference" && isFootnoteRef(state, node.from)) {
        pushDefBody(state, node.from, footnotes.defs, out);
        return false;
      }
      const cls = TOKEN[node.name];
      if (cls) out.push(markOf(cls).range(node.from, node.to));
    },
  });

  for (const link of github) pushGithubTokens(state, link, out);
  pushCalloutHighlight(state, { from: view.viewport.from, to: view.viewport.to }, out, callouts);
  return Decoration.set(out, true);
}

/** 源码模式的语法着色。只跟随文档与视口变化，不跟随光标。 */
export function sourceTokens(
  githubOn: boolean,
  callouts: SourceCalloutFlags = { callout: false, container: false },
): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = build(view, githubOn, callouts);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = build(update.view, githubOn, callouts);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}
