/** 输入法组合态判定。
 *
 *  拼音 / 日文等输入法在候选上屏期间，Enter / Esc / 方向键属于输入法本身
 *  （上屏、取消候选、翻页选词），自定义输入框与浮层必须先短路，否则会把
 *  半成品直接提交成业务动作。`keyCode === 229` 兜底部分 WebView / 旧输入法
 *  在 `isComposing` 尚未置位时只发 229 的情况。 */
export function isImeKey(event: Pick<KeyboardEvent, "isComposing" | "keyCode">): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** 是否为可提交的 Enter：组合态的回车属于输入法（候选上屏），不算提交。 */
export function isEnterCommit(
  event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode">,
): boolean {
  return event.key === "Enter" && !isImeKey(event);
}
