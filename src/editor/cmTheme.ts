import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { popupTheme } from "./cmPopupTheme";

/** 三种模式共用的外壳：宽度、内边距、选中色。 */
const shell = {
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--text-1)",
  },
  // 横向内边距放在滚动层上：CodeMirror 画选区时按 .cm-content 的
  // 边框盒算坐标，内边距留在 content 上会让整段选区向左多涂一条空白。
  ".cm-scroller": {
    overflow: "auto",
    // 顶部留白可被祖先覆盖：顶部停靠悬浮工具栏时调大，避免第一行被浮窗盖住。
    padding: "var(--editor-top-pad, 18px) 28px 8vh",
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
  // 选区交给浏览器画（见 Editor.tsx 里不用 drawSelection 的原因）
  "::selection": {
    backgroundColor: "var(--selection-focused) !important",
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  // 查找替换面板：顶部停靠。以前没有面板，整块隐藏；现在只给搜索面板让位。
  ".cm-panels": {
    backgroundColor: "var(--bg-elevated)",
    color: "var(--text-1)",
    borderColor: "var(--stroke)",
  },
  ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--stroke)" },
  ".cm-panel.cm-search": {
    position: "relative",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "6px 8px",
    padding: "8px 34px 8px 12px",
    fontFamily: "var(--font-ui)",
    fontSize: "var(--fs-meta)",
    lineHeight: "1.5",
    backgroundColor: "var(--bg-elevated)",
  },
  // 换行符把替换输入框挤到第二行
  ".cm-panel.cm-search br": { flexBasis: "100%", height: "0" },
  ".cm-panel.cm-search input.cm-textfield": {
    flex: "1 1 150px",
    minWidth: "120px",
    height: "26px",
    padding: "0 8px",
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-sm)",
    backgroundColor: "var(--bg-canvas)",
    color: "var(--text-1)",
    font: "inherit",
  },
  ".cm-panel.cm-search input.cm-textfield:focus-visible": {
    borderColor: "var(--accent)",
  },
  ".cm-panel.cm-search .cm-button": {
    height: "26px",
    padding: "0 10px",
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-sm)",
    backgroundImage: "none",
    backgroundColor: "var(--bg-hover)",
    color: "var(--text-1)",
    font: "inherit",
    cursor: "pointer",
  },
  ".cm-panel.cm-search .cm-button:hover": { backgroundColor: "var(--bg-active)" },
  ".cm-panel.cm-search label": {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    color: "var(--text-2)",
    whiteSpace: "nowrap",
  },
  ".cm-panel.cm-search [name=close]": {
    position: "absolute",
    top: "8px",
    right: "10px",
    width: "22px",
    height: "22px",
    padding: "0",
    border: "none",
    borderRadius: "var(--r-sm)",
    backgroundColor: "transparent",
    color: "var(--text-2)",
    fontSize: "var(--fs-ui)",
    lineHeight: "1",
    cursor: "pointer",
  },
  ".cm-panel.cm-search [name=close]:hover": {
    backgroundColor: "var(--bg-hover)",
    color: "var(--text-1)",
  },
  ".cm-searchMatch": {
    backgroundColor: "var(--selection)",
    borderRadius: "var(--r-sm)",
  },
  ".cm-searchMatch-selected": {
    backgroundColor: "var(--selection-focused)",
  },
  // 双类名提高优先级：压过 CodeMirror 基础主题 `&light .cm-tooltip` 的默认白底/灰边
  ".cm-tooltip.cm-tooltip": {
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    color: "var(--text-1)",
    boxShadow: "var(--shadow-1)",
  },
  ...popupTheme,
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

/** 行号槽宽度的 CSS 变量：值是「本会话见过的最宽行号的位数」。
 *  由 `kit/modes.ts` 的 `stableNumberWidth` 往上写，这里只负责读。 */
export const NUMBER_WIDTH_VAR = "--talc-num-ch";

export const sourceTheme = EditorView.theme({
  ...shell,
  ...gutters,
  // 源码模式单独左对齐：正文不再按 --measure 居中，从行号右侧直接开始
  ".cm-scroller": {
    ...shell[".cm-scroller"],
    padding: "8px 0 8vh",
    fontFamily: "var(--font-source)",
    fontSize: "var(--fs-source)",
    lineHeight: "var(--lh-source)",
  },
  ".cm-content": {
    ...shell[".cm-content"],
    maxWidth: "none",
    margin: "0",
    padding: "0 16px 0 8px",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    ...gutters[".cm-lineNumbers .cm-gutterElement"],
    padding: "0 10px 0 12px",
    // 宽度钉在「本会话最宽的行号」上：不钉住的话，99→100 行号多一位，
    // 整块正文连同行号会横跳 9px（删掉一行正好跨过 100 时最容易撞见）。
    // 22px 是上面那行的左右内边距之和，改内边距要一起改。
    minWidth: `calc(var(${NUMBER_WIDTH_VAR}, 3) * 1ch + 22px)`,
  },
  // 行内代码整段底色；围栏块由 sourceTokens 按行刷，两者不叠在 token 上
  ".cm-src-inline-code": {
    color: "var(--accent)",
    backgroundColor: "var(--accent-soft)",
    borderRadius: "3px",
  },
  // 源码模式的 GitHub 语法：语法树高亮会继续给内部的 Link / URL 节点上色
  // （蓝 + 下划线），把内层颜色压回继承，才会显示装饰层分段后的实际配色。
  ".cm-content [data-gh-href] *": {
    color: "inherit",
    background: "transparent",
    textDecoration: "none",
  },
  ".cm-tok-task": { color: "var(--md-list)", fontWeight: "600" },
  ".cm-src-table-head": { fontWeight: "600" },
  // front-matter：先把 markdown 语法树误判出来的标题 / 粗体 / 链接压回去，
  // 再给分隔线与键名上色。两个类的那几条特异性高于 `*`，不会被一起压掉。
  ".cm-src-frontmatter": { color: "var(--text-1)" },
  ".cm-src-frontmatter *": {
    color: "var(--text-1) !important",
    background: "transparent !important",
    fontWeight: "400 !important",
    fontStyle: "normal !important",
    textDecoration: "none !important",
  },
  ".cm-src-frontmatter .cm-fm-key": {
    color: "var(--accent) !important",
    fontWeight: "600 !important",
  },
  ".cm-src-frontmatter .cm-fm-rule": { color: "var(--text-3) !important" },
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

/** 源码模式的高亮：markdown 结构给足颜色，代码块仍用代码色。 */
export const sourceHighlight = syntaxHighlighting(
  HighlightStyle.define([
    // markdown 结构：标题、粗体、强调、删除线、行内代码、链接都单独给色。
    // 只加粗不加色时，正文一密就看不出层级。
    { tag: t.heading1, color: "var(--md-hash)", fontWeight: "700" },
    { tag: t.heading2, color: "var(--md-hash)", fontWeight: "700" },
    { tag: t.heading3, color: "var(--md-hash)", fontWeight: "650" },
    { tag: [t.heading4, t.heading5, t.heading6], color: "var(--md-hash)", fontWeight: "600" },
    { tag: t.strong, color: "var(--md-em)", fontWeight: "700" },
    { tag: t.emphasis, color: "var(--md-em)", fontStyle: "italic" },
    { tag: t.strikethrough, color: "var(--md-em)", textDecoration: "line-through" },
    { tag: t.monospace, fontFamily: "var(--font-mono)", color: "var(--md-code)" },
    {
      tag: t.link,
      color: "var(--md-link)",
      textDecoration: "underline",
      textDecorationColor: "color-mix(in srgb, var(--md-link) 45%, transparent)",
      textUnderlineOffset: "2px",
    },
    {
      tag: t.url,
      color: "var(--md-url)",
      textDecoration: "underline",
      textDecorationColor: "color-mix(in srgb, var(--md-url) 45%, transparent)",
      textUnderlineOffset: "2px",
    },
    { tag: [t.processingInstruction, t.contentSeparator], color: "var(--text-3)" },
    { tag: t.quote, color: "var(--md-quote)", fontStyle: "italic" },
    { tag: t.character, color: "var(--md-escape)" },
    // 列表正文不再压暗：条目是一段正常内容，灰一档只会让人以为它不可编辑。
    // 标记（圆点 / 编号）的颜色由 `.cm-list-mark` / `.cm-bullet` 单独给。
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

/** 直观 / 混合模式的高亮：保持这轮改动前的样子。
 *
 *  这两个模式是排版视图，标题靠字号与间距表达；给它们加色只会和正文抢注意力。
 *  源码模式用上面的 `sourceHighlight`，两套样式互不影响。 */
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
    // 裸 URL 默认淡色；自动链接在装饰层把 --talc-url 改写成强调色
    { tag: t.url, color: "var(--talc-url)" },
    { tag: [t.processingInstruction, t.contentSeparator], color: "var(--text-3)" },
    // 引用正文跟预览保持一致用正体：斜体只留给真正的强调语法，
    // 否则 GitHub 提示块整段都会歪，和源码模式的预览对不上。
    { tag: t.quote, color: "var(--text-2)" },
    // 列表正文不再压暗：条目是一段正常内容，灰一档只会让人以为它不可编辑。
    // 标记（圆点 / 编号）的颜色由 `.cm-list-mark` / `.cm-bullet` 单独给。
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
