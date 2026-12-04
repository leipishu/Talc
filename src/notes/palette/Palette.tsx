import { Show, createEffect, on } from "solid-js";
import { t } from "../../i18n";
import { IconSearch } from "../../ui/icons";
import { PaletteList } from "./PaletteList";
import { closePalette, paletteMode } from "./store";
import { usePalette } from "./usePalette";

/** 快速切换（Ctrl+O）与命令面板（Ctrl+P）共用一层。
 *
 *  两件事的交互模型相同——输入、上下选、回车执行——分成两个弹层只会让人
 *  记错该按哪个键。输入 `>` 切到命令，无前缀时只搜笔记；与 Obsidian 一致。 */
export function Palette() {
  const palette = usePalette();
  let input: HTMLInputElement | undefined;

  createEffect(
    on(paletteMode, (mode) => {
      if (!mode) return;
      palette.setQuery(mode === "commands" ? ">" : "");
      palette.setActive(0);
      requestAnimationFrame(() => input?.focus());
    }),
  );

  return (
    <Show when={palette.open()}>
      <div
        class="npalette"
        onClick={(event) => event.target === event.currentTarget && closePalette()}
      >
        <div class="npalette__box" role="dialog" aria-label={t("notes.palette.title")}>
          <div class="npalette__input">
            <IconSearch size={14} />
            <input
              ref={(el) => {
                input = el;
              }}
              placeholder={
                palette.commandMode() ? t("notes.palette.command") : t("notes.palette.placeholder")
              }
              value={palette.query()}
              spellcheck={false}
              onInput={(event) => {
                palette.setQuery(event.currentTarget.value);
                palette.setActive(0);
              }}
              onKeyDown={(event) => palette.onKeyDown(event)}
            />
          </div>

          <PaletteList
            items={palette.items()}
            active={palette.active()}
            onHover={palette.setActive}
            onPick={(index) => palette.run(index, false)}
          />
        </div>
      </div>
    </Show>
  );
}
