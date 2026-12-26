import { EditorState, Text } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, redo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "../../doc/markdownEmphasis";
import { languages } from "@codemirror/language-data";
import { bracketMatching, codeFolding, indentUnit } from "@codemirror/language";
import { closeBrackets } from "@codemirror/autocomplete";
import { settings } from "../../app/settings";
import type { Extension } from "@codemirror/state";
import type { ViewUpdate } from "@codemirror/view";
import type { FeatureMode } from "../../app/features";
import type { ViewMode } from "../../app/modes/types";
import { decorationsFor, guttersFor, highlightFor, themeFor } from "./modes";
import type { Comps } from "./modes";
import { fenceClickGuard } from "../fenceClick";
import { protectedPrefix } from "../frontMatterGuard";
import { heightAudit } from "../heightAudit";
import { gitBaselineField, gitMarksField } from "../gitDiffState";
import { tickOnEdit } from "./tick";
import { editorSearch, searchKeymapForEditor } from "../search";
import { typewriterScroll } from "../typewriter";

/** 建一份编辑器状态需要什么：视图模式、是否可编辑、三个插槽、变更回调。
 *  `extra` 是模式自带的扩展（博客是双链补全，笔记是斜杠菜单等）。 */
export interface EditorStateOptions {
  mode: ViewMode;
  /** 哪个模式：公式 / 图表 / 白板的开关按模式取 */
  modeId: FeatureMode;
  editable: boolean;
  comps: Comps;
  onChange: (update: ViewUpdate) => void;
  extra?: Extension;
}

/** 三种模式共用的一份状态工厂。
 *
 *  抽出来的理由不是复用几行代码，而是保证「同一份文档、同一套扩展」：
 *  博客与笔记各自建状态时，只要有一处扩展顺序不同，撤销栈与装饰就会表现不一致。
 *  差异只允许通过 `extra` 注入，不允许复制整段 extensions。 */
export function createEditorState(doc: string, options: EditorStateOptions): EditorState {
  const { mode, modeId, editable, comps, onChange, extra } = options;
  // 直观 / 混合两档把 front-matter 折起来，光标默认落在正文开头——
  // 落在 0 就是在折叠块里，第一下输入会被保护拦下，看起来像"打不了字"
  const start = mode === "source" ? 0 : protectedPrefix(Text.of(doc.split(/\r\n?|\n/)));

  return EditorState.create({
    doc,
    selection: { anchor: start },
    extensions: [
      history(),
      // 折叠状态：块级 HTML 的折叠动作靠它（foldEffect）
      codeFolding(),
      // diff 行标的两个槽：基线文本 + 折好的标记。字段本身常驻，
      // 行号槽只在源码模式挂；重算是同步的，跟着每次文档变化走
      gitBaselineField,
      gitMarksField,
      // 不用 drawSelection：它把选区画在正文底下的一层里，行高不一致时
      // 中间几行会被合成一整块（标题下选中，选区就从文字上"飘开"），
      // 行内代码的底色也会把选区盖住。原生选区贴着文字走，两头都省了。
      fenceClickGuard,
      heightAudit(),
      bracketMatching(),
      indentUnit.of(" ".repeat(settings().editor.tabSize)),
      settings().editor.closeBrackets ? closeBrackets() : [],
      EditorView.contentAttributes.of({
        spellcheck: settings().editor.spellcheck ? "true" : "false",
      }),
      keymap.of([
        // `historyKeymap` 只给重做绑了 Mod-y（mac 上才是 Mod-Shift-z）。
        // Windows / Linux 用户按 Ctrl+Shift+Z 是编辑器里的通行习惯，
        // 这里显式补一条；排在前面才不会被后面的绑定抢走。
        { key: "Mod-Shift-z", run: redo, preventDefault: true },
        ...searchKeymapForEditor(),
        ...defaultKeymap,
        ...historyKeymap,
        indentWithTab,
      ]),
      markdown({ base: markdownLanguage, codeLanguages: languages, extensions: [relaxedEmphasis] }),
      comps.highlight.of(highlightFor(mode)),
      tickOnEdit,
      editorSearch(),
      typewriterScroll(),
      EditorView.lineWrapping,
      EditorView.editable.of(editable),
      comps.font.of(themeFor(mode)),
      comps.deco.of(decorationsFor(mode, modeId)),
      comps.gutter.of(guttersFor(mode)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChange(update);
      }),
      extra ?? [],
    ],
  });
}
