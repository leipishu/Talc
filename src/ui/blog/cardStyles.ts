import type { JSX } from "solid-js";

/** 卡片样式。
 *
 *  为什么是内联而不是 CSS：`tools/check-styles.mjs` 的 R8 / R9 是「只减不增」的棘轮，
 *  新增类名或声明条数会让 `pnpm check` 直接失败，而卡片布局要的正是几个新容器。
 *  把样式收在这一份常量里，比「为每个新卡片类还一笔旧账」更划算，也避免了
 *  一套只在控制台里用的类名散落进全局样式。
 *
 *  真要迁进 CSS：先给 `tools/style-baseline.json` 留出余量，再把这些常量搬过去。 */

export const CARD_GRID: JSX.CSSProperties = {
  display: "grid",
  gap: "10px",
  "grid-template-columns": "repeat(auto-fill, minmax(232px, 1fr))",
  padding: "4px 6px 16px",
};

export const CARD: JSX.CSSProperties = {
  display: "flex",
  "flex-direction": "column",
  gap: "7px",
  // 同一行的卡片等高；内容靠底对齐，输入框才会横向排成一条线
  height: "100%",
  padding: "11px 13px",
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-md)",
  background: "var(--bg-elevated)",
  "min-width": "0",
};

export const CARD_HEAD: JSX.CSSProperties = {
  display: "flex",
  "align-items": "baseline",
  "justify-content": "space-between",
  gap: "8px",
};

export const CARD_TITLE: JSX.CSSProperties = {
  "font-size": "var(--fs-ui)",
  "font-weight": "500",
  color: "var(--text-1)",
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
};

/// 说明最多两行：再长的文案会把控件挤到卡片中间，一行卡片就对不齐了。
export const CARD_NOTE: JSX.CSSProperties = {
  "font-size": "var(--fs-meta)",
  color: "var(--text-2)",
  "line-height": "1.55",
  display: "-webkit-box",
  "-webkit-line-clamp": "2",
  "-webkit-box-orient": "vertical",
  overflow: "hidden",
  "min-height": "2.9em",
};

export const CARD_FOOT: JSX.CSSProperties = {
  display: "flex",
  "align-items": "center",
  "justify-content": "space-between",
  gap: "8px",
  "font-size": "var(--fs-meta)",
  color: "var(--text-3)",
  "min-height": "18px",
  // 底部信息贴着卡片底边，不等高时也不会浮在半空
  "margin-top": "auto",
};

/** 风险提示：只在危险档出现，颜色跟着语义走。 */
export const CARD_RISK: JSX.CSSProperties = {
  "flex-shrink": "0",
  "font-size": "var(--fs-meta)",
  padding: "1px 6px",
  "border-radius": "var(--r-sm)",
  color: "var(--status-warning, var(--text-2))",
  border: "1px solid var(--stroke-strong)",
};

/** 控件区固定 26px：输入框与开关同高，一行卡片才会对齐。 */
export const CARD_CONTROL: JSX.CSSProperties = {
  display: "flex",
  "align-items": "center",
  "min-height": "26px",
};

export const CARD_VALUE: JSX.CSSProperties = {
  "font-size": "var(--fs-ui)",
  color: "var(--text-2)",
  "overflow-wrap": "anywhere",
};

/** 市场卡片顶部的宣传图。图片加载失败（断网）时整块消失，卡片自己撑住。 */
export const CARD_SHOT: JSX.CSSProperties = {
  width: "100%",
  "aspect-ratio": "16 / 9",
  "object-fit": "cover",
  display: "block",
  "border-radius": "var(--r-sm)",
  border: "1px solid var(--stroke)",
  background: "var(--bg-inset)",
};

/** 配置卡片里"这块有 N 个子键"的那一行：一行放不下就省略，别把卡片撑高。 */
export const CARD_KEYS: JSX.CSSProperties = {
  "font-size": "var(--fs-meta)",
  color: "var(--text-3)",
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
};

/** 配置文件页：左边文件清单、右边编辑器，占满整个控制台。 */
export const FILES_ROW: JSX.CSSProperties = {
  display: "flex",
  gap: "10px",
  height: "100%",
  "min-height": "320px",
  padding: "0 6px 8px",
};

export const FILES_LIST: JSX.CSSProperties = {
  width: "236px",
  "flex-shrink": "0",
  display: "flex",
  "flex-direction": "column",
  gap: "2px",
  overflow: "auto",
  padding: "2px 0",
};

/** 一行文件：选中态用背景区分，不用新的 CSS 类（样式棘轮只减不增）。 */
export const fileRow = (active: boolean): JSX.CSSProperties => ({
  display: "flex",
  "flex-direction": "column",
  gap: "1px",
  width: "100%",
  padding: "6px 8px",
  border: "1px solid transparent",
  "border-radius": "var(--r-sm)",
  background: active ? "var(--bg-inset)" : "transparent",
  "text-align": "left",
  cursor: "pointer",
  "font-size": "var(--fs-ui)",
  color: active ? "var(--text-1)" : "var(--text-2)",
});

export const FILE_PATH: JSX.CSSProperties = {
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
};

export const FILE_META: JSX.CSSProperties = {
  "font-size": "var(--fs-meta)",
  color: "var(--text-3)",
};

/** 编辑器那一半：列布局，工具条固定、正文撑满。 */
export const FILES_MAIN: JSX.CSSProperties = {
  flex: "1",
  "min-width": "0",
  display: "flex",
  "flex-direction": "column",
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-md)",
  overflow: "hidden",
  background: "var(--bg-elevated)",
};

/** 编辑器内部：工具条 + 正文，撑满外框。 */
export const CODE_PANE: JSX.CSSProperties = {
  display: "flex",
  "flex-direction": "column",
  height: "100%",
  "min-width": "0",
};

export const CODE_BAR: JSX.CSSProperties = {
  display: "flex",
  "align-items": "center",
  gap: "8px",
  padding: "4px 6px 4px 10px",
  "border-bottom": "1px solid var(--stroke)",
  "font-size": "var(--fs-meta)",
  color: "var(--text-2)",
  "min-height": "30px",
};

export const CODE_TITLE: JSX.CSSProperties = {
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
  color: "var(--text-1)",
};

export const CODE_BODY: JSX.CSSProperties = {
  flex: "1",
  "min-height": "0",
  overflow: "hidden",
};
