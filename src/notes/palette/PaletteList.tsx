import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { PaletteItem } from "./items";

/** 候选项列表：分组标题只在"换组"时出现一次。 */
export function PaletteList(props: {
  items: PaletteItem[];
  active: number;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
}) {
  return (
    <ul class="npalette__list">
      <For each={props.items}>
        {(item, index) => (
          <>
            <Show when={item.group && item.group !== props.items[index() - 1]?.group}>
              <li class="npalette__group">{item.group}</li>
            </Show>
            <li
              class="npalette__item"
              classList={{ "is-on": index() === props.active }}
              onMouseEnter={() => props.onHover(index())}
              onClick={() => props.onPick(index())}
            >
              <span class="npalette__label">{item.label}</span>
              <Show when={item.detail}>
                <span class="npalette__detail">{item.detail}</span>
              </Show>
            </li>
          </>
        )}
      </For>

      <Show when={props.items.length === 0}>
        <li class="npalette__empty">{t("notes.palette.empty")}</li>
      </Show>
    </ul>
  );
}
