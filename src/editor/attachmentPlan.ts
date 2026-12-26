/** 贴图上传的纯计算：占位 token、定位区间与回退判定（不依赖 DOM，便于单测）。 */

const TOKEN_PREFIX = "\u2063talc-upload-";
const TOKEN_SUFFIX = "\u2063";

/** 生成不可见占位 token（U+2063 包裹随机串）：插入文档占位、完成后原位替换。 */
export function makeUploadToken(seed?: string): string {
  const random = seed ?? `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  return `${TOKEN_PREFIX}${random}${TOKEN_SUFFIX}`;
}

/** 在文档文本里定位占位 token 的区间；已被用户删掉或已替换时返回 null。 */
export function findTokenRange(doc: string, token: string): { from: number; to: number } | null {
  const at = doc.indexOf(token);
  return at < 0 ? null : { from: at, to: at + token.length };
}

/** 仅当直通命令不存在（旧壳）或运行时拒绝原始字节载荷时才回退 base64；
 *  业务错误（带 code 的 AppError，如权限不足/磁盘满）直接上抛，避免重复写盘。 */
export function shouldFallbackToBase64(error: unknown): boolean {
  if (typeof error === "string") return /not found|unknown command/i.test(error);
  if (error instanceof TypeError) return true;
  return false;
}
