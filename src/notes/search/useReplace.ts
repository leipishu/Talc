import { createSignal } from "solid-js";
import type { Accessor } from "solid-js";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import type { SearchResult } from "../../ipc/notes";
import { errorText } from "../errors";
import * as api from "../index/api";
import { bumpIndex } from "../index/state";
import { dirtyPaths, refreshTabs } from "../index/sync";
import { workspace } from "../store/workspace";

/** 替换：预览数字来自当前搜索结果，执行后刷新打开的标签并重建索引视图。 */
export function useReplace(
  debounced: Accessor<string>,
  result: Accessor<SearchResult>,
  refresh: () => Promise<void>,
) {
  const [replacing, setReplacing] = createSignal(false);
  const [replacement, setReplacement] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const apply = async (): Promise<void> => {
    const root = workspace.vault;
    if (!root || !debounced().trim() || busy()) return;
    setBusy(true);
    try {
      const report = await api.replace(root, debounced(), replacement(), dirtyPaths());
      showToast(t("notes.search.replaced", { count: report.count, files: report.files.length }));
      if (report.skipped.length > 0) {
        showToast(t("notes.search.skipped", { count: report.skipped.length }));
      }
      await refreshTabs(report.files);
      bumpIndex();
      await refresh();
    } catch (error) {
      showToast(t("notes.search.replaceFailed", { reason: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  return {
    replacing,
    setReplacing,
    replacement,
    setReplacement,
    busy,
    apply,
    total: () => result().total,
  };
}
