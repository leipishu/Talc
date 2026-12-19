import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
import { Dialog } from "../kit/overlay/Dialog";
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
      <Dialog label={t("launcher.addWidget")} class="addw__box" onClose={props.onClose}>
        <header class="addw__head">
          <h2>{t("launcher.addWidget")}</h2>
          <IconButton label={t("launcher.close")} class="addw__close" onClick={props.onClose}>
            <IconX size={14} />
          </IconButton>
        </header>
        <Show
          when={props.available.length > 0}
          fallback={<p class="addw__empty">{t("launcher.noWidgets")}</p>}
        >
          <div class="addw__grid m-stagger">
            <For each={props.available}>
              {(widget) => (
                <div class="addw__item">
                  <div class="addw__preview">
                    <div class="wtb-mod wtb-mod--preview">
                      <div class="wtb-mod__body">
                        {contentFor(
                          { id: widget.id, w: 2, h: 1, x: 0, y: 0 },
                          props.state,
                          props.actions,
                        )}
                      </div>
                    </div>
                  </div>
                  <div class="addw__foot">
                    <span>{widget.title()}</span>
                    <Button
                      size="sm"
                      class="addw__add"
                      icon={<IconPlus size={12} />}
                      onClick={() => props.onAdd(widget.id)}
                    >
                      {t("launcher.add")}
                    </Button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Dialog>
    </Show>
  );
}
