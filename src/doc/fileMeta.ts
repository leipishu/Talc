import { encodingOf, forgetEncoding, rememberEncoding } from "./encoding";
import { eolOf, forgetEol, rememberEol } from "./eol";

/** 记录打开/补读时识别出的换行与编码，写盘与改名迁移都读这两份记录。 */
export function rememberFileMeta(path: string, eol: string, encoding: string): void {
  rememberEol(path, eol);
  rememberEncoding(path, encoding);
}

/** 改名时把换行与编码记录从旧路径迁到新路径。
 *  漏迁会让下一次保存把 CRLF 写回 LF（整篇 git diff），或把 GBK/BOM 文件改写成无 BOM UTF-8。 */
export function migrateFileMeta(from: string, to: string): void {
  const eol = eolOf(from);
  const encoding = encodingOf(from);
  forgetEol(from);
  forgetEncoding(from);
  rememberEol(to, eol);
  rememberEncoding(to, encoding);
}
