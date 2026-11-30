import { onCleanup, onMount } from "solid-js";
import { setMode, setPaletteOpen, setTheme, theme, type ViewMode } from "./store";

const MODE_KEYS: Record<string, ViewMode> = { "1": "source", "2": "live", "3": "split" };

function handle(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;

  const key = event.key.toLowerCase();

  if (key === "k" && !event.shiftKey) {
    event.preventDefault();
    setPaletteOpen(true);
    return;
  }
  if (event.shiftKey && key === "p") {
    event.preventDefault();
    setPaletteOpen(true);
    return;
  }
  if (event.shiftKey && MODE_KEYS[event.key]) {
    event.preventDefault();
    setMode(MODE_KEYS[event.key]);
    return;
  }
  if (event.shiftKey && key === "l") {
    event.preventDefault();
    setTheme(theme() === "dark" ? "light" : "dark");
  }
}

export function useGlobalKeys(): void {
  onMount(() => {
    window.addEventListener("keydown", handle);
    onCleanup(() => window.removeEventListener("keydown", handle));
  });
}
