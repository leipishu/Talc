import { createMemo, createSignal } from "solid-js";
import { briefs } from "../index/state";
import { recent } from "../store/bookmarks";
import { commandItems, noteItems, type PaletteItem } from "./items";
import { closePalette, paletteMode } from "./store";

/** 面板的全部状态与键盘逻辑。组件只负责画出来。 */
export function usePalette() {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);

  const open = (): boolean => paletteMode() !== null;
  const commandMode = (): boolean =>
    paletteMode() === "commands" || query().trimStart().startsWith(">");
  const needle = (): string => {
    const text = query().trimStart();
    return text.startsWith(">") ? text.slice(1) : query();
  };

  const items = createMemo<PaletteItem[]>(() => {
    if (!open()) return [];
    const text = needle().trim();
    return commandMode() ? commandItems(text) : noteItems(briefs(), recent(), text);
  });

  const run = (index: number, split: boolean): void => {
    const item = items()[index];
    closePalette();
    if (item) item.run({ split });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const count = Math.max(1, items().length);
    if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((active() + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((active() - 1 + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(active(), event.shiftKey && (event.ctrlKey || event.metaKey));
    }
  };

  return { open, commandMode, query, setQuery, active, setActive, items, run, onKeyDown };
}
