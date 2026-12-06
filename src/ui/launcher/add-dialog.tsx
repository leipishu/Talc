import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import type { LauncherActions } from "./actions";
import { contentFor } from "./card";
import type { WidgetDef } from "./layout";
import type { LauncherState } from "./state";

/** 添加组件：每个组件先给一张真实预览，再决定加不加。 */
export function AddWidgets(props: {
  open: boolean;
  state: LauncherState;
  actions: LauncherActions;
  available: WidgetDef[];
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Show when={props.open}>
      <div class="addw">
        <div class="addw__scrim" onClick={props.onClose} />
        <div class="addw__box" role="dialog" aria-modal="true">
          <header class="addw__head">
            <h2>{t("launcher.addWidget")}</h2>
            <button class="addw__close" onClick={props.onClose}>
              <IconX size={14} />
            </button>
          </header>
          <Show
            when={props.available.length > 0}
            fallback={<p class="addw__empty">{t("launcher.noWidgets")}</p>}
          >
            <div class="addw__grid">
              <For each={props.available}>
                {(widget) => (
                  <div class="addw__item">
                    <div class="addw__preview">
                      <div class="wcard__body">
                        {contentFor(
                          { id: widget.id, w: 2, h: 1, x: 0, y: 0 },
                          props.state,
                          props.actions,
                        )}
                      </div>
                    </div>
                    <div class="addw__foot">
                      <span>{widget.title()}</span>
                      <button class="addw__add" onClick={() => props.onAdd(widget.id)}>
                        <IconPlus size={12} />
                        {t("launcher.add")}
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </Show>
  );
}
