import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import { widgetDef, type CardLayout, type WidgetDef } from "./layout";

function ViewSwitch(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
}) {
  return (
    <div class="island__views">
      <button classList={{ "is-on": props.view === "cards" }} onClick={() => props.onView("cards")}>
        {t("launcher.cards")}
      </button>
      <button
        classList={{ "is-on": props.view === "minimal" }}
        onClick={() => props.onView("minimal")}
      >
        {t("launcher.minimal")}
      </button>
    </div>
  );
}

function ManagedList(props: {
  items: CardLayout[];
  onResize: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <For each={props.items}>
      {(item) => (
        <div class="island__item">
          <button class="island__row" onClick={() => props.onResize(item.id)}>
            {widgetDef(item.id)?.title() ?? item.id}
            <span class="island__size">
              {item.w}×{item.h}
            </span>
          </button>
          <button
            class="island__x"
            title={t("launcher.removeCard")}
            onClick={() => props.onRemove(item.id)}
          >
            <IconX size={12} />
          </button>
        </div>
      )}
    </For>
  );
}

/** 右下角浮岛：只放「添加」与「恢复默认」，不抢卡片的注意力。 */
export function Island(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
  available: WidgetDef[];
  managed: CardLayout[];
  onAdd: (id: string) => void;
  onResize: (id: string) => void;
  onRemove: (id: string) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="island">
      <Show when={open()}>
        <div class="island__scrim" onClick={() => setOpen(!open())} />
        <div class="island__panel">
          <ViewSwitch view={props.view} onView={props.onView} />
          <Show when={props.view === "cards" && props.available.length > 0}>
            <For each={props.available}>
              {(widget) => (
                <button
                  class="island__row"
                  onClick={() => {
                    props.onAdd(widget.id);
                    setOpen(false);
                  }}
                >
                  {widget.title()}
                  <IconPlus size={12} />
                </button>
              )}
            </For>
          </Show>
          <Show when={props.available.length > 0 && props.managed.length > 0}>
            <div class="island__rule" />
          </Show>
          <ManagedList items={props.managed} onResize={props.onResize} onRemove={props.onRemove} />
          <button class="island__reset" onClick={props.onReset}>
            {t("launcher.resetLayout")}
          </button>
        </div>
      </Show>
      <button
        class="island__btn"
        title={t("launcher.addCard")}
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <IconPlus size={16} />
      </button>
    </div>
  );
}
