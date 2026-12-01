import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

/** 三种模式共用的外壳：宽度、内边距、选中色。 */
const shell = {
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--text-1)",
  },
  // 横向内边距必须放在滚动层上：CodeMirror 画选区时按 .cm-content 的
  // 边框盒算坐标，内边距留在 content 上会让整段选区向左多涂一条空白。
  ".cm-scroller": {
    overflow: "auto",
    padding: "18px 28px 8vh",
  },
  ".cm-content": {
    maxWidth: "var(--measure)",
    margin: "0 auto",
    width: "100%",
    padding: "0",
    caretColor: "var(--accent)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftWidth: "2px",
    borderLeftColor: "var(--accent)",
  },
  ".cm-selectionBackground": {
    backgroundColor: "var(--selection) !important",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--selection-focused) !important",
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  ".cm-panels": { display: "none" },
  ".cm-tooltip": {
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    boxShadow: "var(--shadow-1)",
  },
};

const gutters = {
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--text-3)",
    border: "none",
    userSelect: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 10px 0 16px",
    minWidth: "38px",
    textAlign: "right",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--text-2)",
  },
};

export const sourceTheme = EditorView.theme({
  ...shell,
  ...gutters,
  ".cm-scroller": {
    ...shell[".cm-scroller"],
    fontFamily: "var(--font-source)",
    fontSize: "var(--fs-source)",
    lineHeight: "var(--lh-source)",
  },
});

export const liveTheme = EditorView.theme({
  ...shell,
  ".cm-scroller": {
    ...shell[".cm-scroller"],
    fontFamily: "var(--font-ui)",
    fontSize: "var(--fs-body)",
    lineHeight: "1.78",
  },
  ".cm-gutters": { display: "none" },
});

export const markdownHighlight = syntaxHighlighting(
  HighlightStyle.define([
    // markdown 结构
    { tag: t.heading1, color: "var(--text-1)", fontWeight: "700" },
    { tag: t.heading2, color: "var(--text-1)", fontWeight: "700" },
    { tag: t.heading3, color: "var(--text-1)", fontWeight: "650" },
    { tag: [t.heading4, t.heading5, t.heading6], color: "var(--text-2)", fontWeight: "600" },
    { tag: t.strong, fontWeight: "700", color: "var(--text-1)" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through", color: "var(--text-3)" },
    { tag: t.monospace, fontFamily: "var(--font-mono)", color: "var(--code-string)" },
    { tag: t.link, color: "var(--accent)" },
    { tag: t.url, color: "var(--text-3)" },
    { tag: [t.processingInstruction, t.contentSeparator], color: "var(--text-3)" },
    { tag: t.quote, color: "var(--text-2)", fontStyle: "italic" },
    { tag: t.list, color: "var(--text-2)" },
    { tag: t.meta, color: "var(--text-3)" },
    { tag: t.escape, color: "var(--text-3)" },

    // 围栏代码块里的语言高亮
    {
      tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword],
      color: "var(--code-keyword)",
    },
    { tag: [t.string, t.special(t.string), t.regexp], color: "var(--code-string)" },
    { tag: [t.number, t.bool, t.null, t.atom], color: "var(--code-number)" },
    {
      tag: [t.comment, t.lineComment, t.blockComment],
      color: "var(--code-comment)",
      fontStyle: "italic",
    },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--code-fn)" },
    { tag: [t.typeName, t.className, t.namespace], color: "var(--code-type)" },
    { tag: [t.propertyName, t.attributeName], color: "var(--code-attr)" },
    { tag: [t.tagName, t.angleBracket], color: "var(--code-keyword)" },
    { tag: [t.operator, t.punctuation, t.separator], color: "var(--text-2)" },
  ]),
);
