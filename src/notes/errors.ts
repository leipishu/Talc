import { t, type MessageKey } from "../i18n";
import zhCN from "../i18n/zh-CN.json";
import { asErrorCode } from "../ipc/codes";

/** 把 IPC 抛出来的错误码变成一句能看的文案用的。 */
export function codeOf(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  return typeof code === "string" ? code : "unknown";
}

/** 错误 → 用户可读的一句话。
 *
 *  码表在 Rust 的 `talc-core/src/codes.rs`，文案在 `errors.<code>`；这里只做
 *  查表与兜底。`detail` 是给开发者的，永远不进界面——所以不读它。 */
export function errorText(error: unknown): string {
  const key = `errors.${asErrorCode(codeOf(error))}`;
  return key in zhCN ? t(key as MessageKey) : t("errors.unknown");
}
