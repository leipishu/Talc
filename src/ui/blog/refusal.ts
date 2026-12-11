import type { MessageKey } from "../../i18n";

/** 写回被拒时，说清楚是哪一种：只读、找不到、还是分组。
 *
 *  表单（行级补丁）与代码编辑器（整份写入）共用这一套原因码，
 *  两条路径的失败提示才不会一处说"只读"、一处说"改不了"。 */
export function refusalText(reason: string | null): MessageKey {
  if (reason === "nested") return "site.patchNested";
  if (reason === "not_found") return "site.patchMissing";
  if (reason === "invalid_json") return "site.patchInvalidJson";
  if (reason === "read_only") return "site.patchReadOnly";
  if (reason === "unknown_file") return "site.patchUnknown";
  return "site.patchRefused";
}
