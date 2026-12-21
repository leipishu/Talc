import { createEffect } from "solid-js";
import { t } from "../../../i18n";
import type { CoverIndex } from "../../../ipc";
import { Dialog } from "../../kit/overlay/Dialog";
import { AssignFooter, AssignList, AssignTop } from "./AssignParts";
import { togglePath, toggleVisible, useAssignDialog } from "./assignState";
import { loadCovers } from "./coverStore";
import { NO_PRESS } from "./noPress";

/** 把一张封面批量分配给文章：先选文章，再写入各自的封面字段，逐条带回结果。 */
export function AssignArticlesDialog(props: {
  root: string;
  index: CoverIndex;
  value: string;
  label: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const state = useAssignDialog(props);
  // 每次打开都强制重扫：应用打开后新建的文章不在缓存的索引里，不重扫这里就选不到
  createEffect(() => {
    void loadCovers(props.root, true);
  });

  return (
    <Dialog label={t("covers.assignTitle")} size="lg" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("covers.assignTitle")}</h2>
      </header>
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "12px",
          padding: "0 18px 14px",
          "min-height": "0",
        }}
      >
        <AssignTop
          label={props.label}
          query={state.query()}
          onQuery={state.setQuery}
          onlyNone={state.onlyNone()}
          onOnlyNone={state.setOnlyNone}
          onSelectAll={() =>
            state.setSelected(toggleVisible(state.selected(), state.visible(), props.index))
          }
        />
        <AssignList
          index={props.index}
          articles={state.visible()}
          selected={state.selected()}
          onToggle={(path) => state.setSelected(togglePath(state.selected(), path))}
        />
      </div>
      <AssignFooter
        count={state.selected().size}
        error={state.error()}
        failed={state.failed()}
        busy={state.busy()}
        onClose={props.onClose}
        onApply={state.apply}
      />
    </Dialog>
  );
}
