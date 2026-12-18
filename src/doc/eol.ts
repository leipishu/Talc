/** 换行符：编辑器内部统一用 `\n`，写盘时还原成文件原来的写法。
 *
 *  不这么做会有两个后果：CRLF 文件一打开就"未保存"（编辑器把 `\r\n` 归一成
 *  `\n`，跟磁盘快照永远不相等），以及保存后整篇文件在 git 里显示成全量重写。 */

const EOLS = new Map<string, string>();

/** 记住这个文件原本用哪种换行，并返回归一后的文本。 */
export function normalizeEol(path: string, text: string): string {
  const crlf = text.includes("\r\n");
  EOLS.set(path, crlf ? "\r\n" : "\n");
  return crlf ? text.replace(/\r\n/g, "\n") : text;
}

/** Rust 在打开时已经算好了换行写法，直接记下，省掉主线程全量扫描。 */
export function rememberEol(path: string, eol: string): void {
  EOLS.set(path, eol === "\r\n" ? "\r\n" : "\n");
}

export function eolOf(path: string): string {
  return EOLS.get(path) ?? "\n";
}

/** 写盘前把 `\n` 换回文件原本的换行符。 */
export function restoreEol(path: string, text: string): string {
  return eolOf(path) === "\r\n" ? text.replace(/\n/g, "\r\n") : text;
}

export function forgetEol(path: string): void {
  EOLS.delete(path);
}
