import { createMemo, createSignal } from "solid-js";
import { briefs } from "../index/state";
import { recent } from "../store/bookmarks";
import { commandItems, noteItems, type PaletteItem } from "./items";
import { paletteKey } from "./keys";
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
    const decision = paletteKey(event);
    if (!decision.action) return;
    event.preventDefault();
    const count = Math.max(1, items().length);
    if (decision.action === "escape") {
      closePalette();
    } else if (decision.action === "down") {
      setActive((active() + 1) % count);
    } else if (decision.action === "up") {
      setActive((active() - 1 + count) % count);
    } else {
      run(active(), decision.split === true);
    }
  };

  return { open, commandMode, query, setQuery, active, setActive, items, run, onKeyDown };
}
