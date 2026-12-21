import { createMemo, createSignal } from "solid-js";
import { t } from "../../../i18n";
import type { CoverIndex } from "../../../ipc";
import { assignMany } from "./coverActions";
import { filterAssignable } from "./coverRules";

export { togglePath, toggleVisible } from "./coverRules";

/** 「分配给文章」弹层的状态与纯函数：勾选切换、全选、筛选与批量写入。 */

interface AssignProps {
  root: string;
  index: CoverIndex;
  value: string;
  label: string;
  onClose: () => void;
  onDone: () => void;
}

/** 分配弹层的状态与动作：筛选、勾选、批量写入与失败回显。 */
export function useAssignDialog(props: AssignProps) {
  const [query, setQuery] = createSignal("");
  const [onlyNone, setOnlyNone] = createSignal(true);
  const [selected, setSelected] = createSignal<Set<string>>(new Set());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [failed, setFailed] = createSignal<{ article: string; reason: string }[]>([]);
  const visible = createMemo(() => filterAssignable(props.index.articles, query(), onlyNone()));

  const apply = () => {
    setBusy(true);
    setError("");
    setFailed([]);
    void assignMany(props.root, props.index, [...selected()], props.value)
      .then((outcome) => {
        setFailed(outcome.failed);
        if (outcome.failed.length === 0) {
          props.onDone();
          return;
        }
        setError(t("covers.assignFailed", { count: outcome.failed.length }));
        if (outcome.applied.length > 0) setSelected(new Set<string>());
      })
      .catch(() => setError(t("covers.writeFailed")))
      .finally(() => setBusy(false));
  };

  return {
    query,
    setQuery,
    onlyNone,
    setOnlyNone,
    selected,
    setSelected,
    busy,
    error,
    failed,
    visible,
    apply,
  };
}
