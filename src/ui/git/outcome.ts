import { showToast } from "../../app/store";
import { hasMessage, t, type MessageKey } from "../../i18n";
import { errorText } from "../../notes/errors";
import type { GitOutcome } from "../../ipc";
import { logOutcome } from "./output";

/** 后端给的提示是文案键（`git.hint*`）；查不到就当作没有提示。 */
export function hintText(hint: string): string {
  if (!hint || !hasMessage(hint)) return "";
  return t(hint as MessageKey);
}

/** 失败 / 受阻 → 一句可行动的话：错误码文案 + 提示。 */
export function outcomeError(outcome: Pick<GitOutcome, "code" | "hint">): string {
  const base = errorText({ code: outcome.code });
  const hint = hintText(outcome.hint);
  return hint ? `${base}：${hint}` : base;
}

export function isBlocked(outcome: GitOutcome, code: string): boolean {
  return outcome.kind === "blocked" && outcome.code === code;
}

export interface ReportOptions {
  /** 成功时弹的提示；不传就不弹 */
  success?: string;
  /** 失败时也不弹提示（由调用方自己处理） */
  silent?: boolean;
  /** 是否记进「Git 输出」；默认成功不记、其余都记 */
  log?: boolean;
}

/** 统一收尾：记输出、弹提示，返回是否成功。 */
export function reportOutcome(
  label: string,
  outcome: GitOutcome,
  options: ReportOptions = {},
): boolean {
  const shouldLog = options.log ?? outcome.kind !== "done";
  if (shouldLog) logOutcome(label, outcome);
  if (outcome.kind === "done") {
    if (options.success) showToast(options.success);
    return true;
  }
  if (options.silent) return false;
  if (outcome.kind === "conflict") {
    showToast(t("git.conflictToast", { n: outcome.conflicts.length }));
  } else if (outcome.kind === "blocked") {
    showToast(outcomeError(outcome));
  } else {
    showToast(t("toast.gitFailed", { reason: outcomeError(outcome) }));
  }
  return false;
}
