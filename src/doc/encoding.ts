/** 文档编码记忆：编辑器内部统一按 UTF-8 字符串处理，写盘时按文件原本的编码还原。
 *  与 eol.ts 同构，按绝对路径记录；打开、补读、外部重载时更新，改名时迁移。 */

export const DEFAULT_ENCODING = "utf-8";

const ENCODINGS = new Map<string, string>();

export function rememberEncoding(path: string, encoding: string): void {
  ENCODINGS.set(path, encoding || DEFAULT_ENCODING);
}

export function encodingOf(path: string): string {
  return ENCODINGS.get(path) ?? DEFAULT_ENCODING;
}

export function forgetEncoding(path: string): void {
  ENCODINGS.delete(path);
}
