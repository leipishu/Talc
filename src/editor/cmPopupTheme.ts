/** 编辑器内弹层样式（自动补全等）：与命令面板 `.npalette` 保持同一套视觉语言。
 *  单独成模块，避免 cmTheme 超出 300 行预算。 */
export const popupTheme = {
  // 自动补全浮层（斜杠命令 / 双链补全）：与命令面板 .npalette 同一套视觉语言
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete": {
    overflow: "hidden",
    padding: "4px",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    border: "1px solid var(--stroke)",
    boxShadow: "var(--shadow-2)",
  },
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete > ul": {
    maxHeight: "min(300px, 45vh)",
    minWidth: "200px",
    fontFamily: "var(--font-ui)",
    fontSize: "var(--fs-ui)",
    color: "var(--text-2)",
    backgroundColor: "transparent",
  },
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    display: "flex",
    alignItems: "baseline",
    gap: "10px",
    padding: "6px 10px",
    borderRadius: "var(--r-sm)",
    lineHeight: "1.4",
    color: "var(--text-2)",
    fontSize: "var(--fs-ui)",
  },
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent-soft)",
    color: "var(--text-1)",
  },
  ".cm-tooltip-autocomplete .cm-completionLabel": {
    flex: "0 1 auto",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  ".cm-tooltip-autocomplete .cm-completionMatchedText": {
    textDecoration: "none",
    color: "var(--accent)",
    fontWeight: "600",
  },
  ".cm-tooltip-autocomplete .cm-completionDetail": {
    flex: "1 1 auto",
    minWidth: "0",
    marginLeft: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontStyle: "normal",
    fontSize: "var(--fs-meta)",
    color: "var(--text-3)",
  },
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail": {
    color: "var(--text-2)",
  },
  ".cm-tooltip.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionMatchedText":
    {
      color: "var(--text-1)",
    },
  ".cm-tooltip-autocomplete .cm-completionListIncompleteTop:before, .cm-tooltip-autocomplete .cm-completionListIncompleteBottom:after":
    {
      color: "var(--text-3)",
      opacity: "1",
      fontSize: "var(--fs-meta)",
    },
};
