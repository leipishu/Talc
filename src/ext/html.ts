/** 扩展块把内容放进 HTML 属性里，再在浏览器端取出来渲染。
 *  转义只管这五个字符：属性用双引号包住，`&` 必须最先换。 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
