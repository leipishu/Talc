import { Show, createEffect, createSignal } from "solid-js";
import { t, type MessageKey } from "../../i18n";
import { graphOpen } from "../graph/store";
import { helpOpen } from "../help/store";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";
import { dismissHint, hintHidden, type HintId } from "./hints";
import { tourStep } from "./tourStore";

const COPY: Record<HintId, { title: MessageKey; body: MessageKey }> = {
  link: { title: "notes.hint.linkTitle", body: "notes.hint.linkBody" },
  backlinks: { title: "notes.hint.backlinksTitle", body: "notes.hint.backlinksBody" },
  graph: { title: "notes.hint.graphTitle", body: "notes.hint.graphBody" },
};

/** 首次触发某个概念时给一行解释；“不再提示”写进 localStorage。 */
export function ConceptHints() {
  const [active, setActive] = createSignal<HintId | null>(null);

  createEffect(() => {
    // 导览正在讲同一批概念，两张浮层叠在一起只会互相挡
    if (helpOpen() || tourStep() !== null) {
      setActive(null);
      return;
    }
    if (!hintHidden("link") && activeTab()?.text.includes("[[")) {
      setActive("link");
      return;
    }
    if (!hintHidden("backlinks") && workspace.right.open && workspace.right.view === "backlinks") {
      setActive("backlinks");
      return;
    }
    if (!hintHidden("graph") && graphOpen()) {
      setActive("graph");
      return;
    }
    setActive(null);
  });

  const copy = () => {
    const id = active();
    return id ? COPY[id] : null;
  };

  return (
    <Show when={copy()}>
      {(item) => (
        <aside class="nhint">
          <strong>{t(item().title)}</strong>
          <p>{t(item().body)}</p>
          <button
            class="nhint__x"
            onClick={() => {
              const id = active();
              if (id) dismissHint(id);
            }}
          >
            {t("notes.hint.dismiss")}
          </button>
        </aside>
      )}
    </Show>
  );
}
