import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

const shell = {
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--text-1)",
  },
  ".cm-scroller": {
    overflow: "auto",
    padding: "26px 0 40vh",
    justifyContent: "center",
  },
  ".cm-content": {
    maxWidth: "var(--measure)",
    margin: "0",
    width: "100%",
    padding: "0 32px",
    caretColor: "var(--accent)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftWidth: "2px",
    borderLeftColor: "var(--accent)",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--selection)",
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  ".cm-gutters": { display: "none" },
  ".cm-panels": { display: "none" },
  ".cm-tooltip": {
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    boxShadow: "var(--shadow-1)",
  },
};

export const sourceTheme = EditorView.theme({
  ...shell,
  ".cm-scroller": {
    ...shell[".cm-scroller"],
    fontFamily: "var(--font-mono)",
    fontSize: "var(--fs-code)",
    lineHeight: "1.72",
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
});

export const markdownHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.heading1, color: "var(--text-1)", fontWeight: "650" },
    { tag: t.heading2, color: "var(--text-1)", fontWeight: "650" },
    { tag: t.heading3, color: "var(--text-1)", fontWeight: "600" },
    { tag: [t.heading4, t.heading5, t.heading6], color: "var(--text-1)", fontWeight: "600" },
    { tag: [t.processingInstruction, t.contentSeparator], color: "var(--text-3)" },
    { tag: t.strong, fontWeight: "650" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through" },
    { tag: t.monospace, color: "var(--accent)" },
    { tag: t.link, color: "var(--accent)" },
    { tag: t.url, color: "var(--text-3)" },
    { tag: t.quote, color: "var(--text-2)" },
    { tag: t.list, color: "var(--text-2)" },
  ]),
);
