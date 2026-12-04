import { syntaxTree } from "@codemirror/language";
import { RangeSetBuilder } from "@codemirror/state";
import type { EditorState, Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { briefsRev, indexRev } from "../index/state";
import { resolveTarget } from "../index/lookup";
import { openWikiTarget } from "../links/open";

/** 正文里的 `[[双链]]`。
 *
 *  只做两件事：把解析得到/解析不到的链接染成两种颜色；Ctrl+点击跳转。
 *  不做成"整段替换成链接文字"——笔记里改链接名的频率不低，
 *  藏掉方括号会让"想改一个字"变成"先想办法把源码弄出来"。
 *
 *  纯点击只放光标：否则在正文里点一下就把人带到别的笔记去了。
 *
 *  围栏与行内代码里的 `[[...]]` 不染色也不可点：索引那边同样不认它们，
 *  两边不一致时正文里会出现一堆"红色的未解析链接"，其实根本不是链接。 */

const WIKI = /!?\[\[([^\]\n]+)\]\]/g;

function markClass(resolved: string | null): string {
  return resolved ? "cm-wikilink" : "cm-wikilink cm-wikilink--missing";
}

function targetOf(inner: string): string {
  return inner.split("|")[0].split("#")[0].trim();
}

/** 视口内的代码区间。交给语法树判断，比自己数围栏可靠。 */
function codeRanges(state: EditorState, from: number, to: number): [number, number][] {
  const out: [number, number][] = [];
  syntaxTree(state).iterate({
    from,
    to,
    enter: (node) => {
      if (node.name === "FencedCode" || node.name === "CodeBlock" || node.name === "InlineCode") {
        out.push([node.from, node.to]);
        return false;
      }
      return undefined;
    },
  });
  return out;
}

function inCode(ranges: [number, number][], start: number, end: number): boolean {
  return ranges.some(([from, to]) => start < to && end > from);
}

function build(view: EditorView, path: () => string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const current = path();

  for (const range of view.visibleRanges) {
    const skip = codeRanges(view.state, range.from, range.to);
    let cursor = range.from;
    while (cursor <= range.to) {
      const line = view.state.doc.lineAt(cursor);
      WIKI.lastIndex = 0;
      for (;;) {
        const match = WIKI.exec(line.text);
        if (!match) break;
        const start = line.from + match.index;
        const end = start + match[0].length;
        if (inCode(skip, start, end)) continue;
        const target = targetOf(match[1]);
        const resolved = target ? resolveTarget(current, target) : current || null;
        builder.add(start, end, Decoration.mark({ class: markClass(resolved) }));
      }
      cursor = line.to + 1;
    }
  }

  return builder.finish();
}

function wikiAt(view: EditorView, pos: number): string | null {
  const line = view.state.doc.lineAt(pos);
  const offset = pos - line.from;
  const skip = codeRanges(view.state, line.from, line.to);
  WIKI.lastIndex = 0;
  for (;;) {
    const match = WIKI.exec(line.text);
    if (!match) return null;
    const start = line.from + match.index;
    if (inCode(skip, start, start + match[0].length)) continue;
    if (offset >= match.index && offset <= match.index + match[0].length) {
      const target = targetOf(match[1]);
      return target || null;
    }
  }
}

function plugin(path: () => string): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      rev = indexRev();
      names = briefsRev();

      constructor(view: EditorView) {
        this.decorations = build(view, path);
      }

      update(update: ViewUpdate): void {
        // 索引或名字表变了（新建了被引用的笔记、改了别名、列表刚取回来）就重算颜色
        const bumped = this.rev !== indexRev() || this.names !== briefsRev();
        this.rev = indexRev();
        this.names = briefsRev();
        if (update.docChanged || update.viewportChanged || bumped) {
          this.decorations = build(update.view, path);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

function clicks(): Extension {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return false;
      const element = (event.target as HTMLElement | null)?.closest(".cm-wikilink");
      if (!element) return false;
      const target = wikiAt(view, view.posAtDOM(element));
      if (!target) return false;
      event.preventDefault();
      void openWikiTarget(target);
      return true;
    },
  });
}

/** `path` 是访问器：同一个叶子切换标签时插件不会重建，得每次读当前文件的路径。 */
export function wikiLinks(path: () => string): Extension[] {
  return [plugin(path), clicks()];
}
