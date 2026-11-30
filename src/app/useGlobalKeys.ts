import { onCleanup, onMount } from "solid-js";
import { openFile, saveFile } from "./document";
import { enterRoute, setMode, setPaletteOpen, setTheme, theme, type ViewMode } from "./store";

const MODE_KEYS: Record<string, ViewMode> = { "1": "source", "2": "live", "3": "split" };

function handleFileKeys(event: KeyboardEvent, key: string): boolean {
  if (event.shiftKey) return false;
  if (key === "s") {
    event.preventDefault();
    void saveFile();
    return true;
  }
  if (key === "o") {
    event.preventDefault();
    void openFile();
    return true;
  }
  return false;
}

function handle(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;

  const key = event.key.toLowerCase();
  if (handleFileKeys(event, key)) return;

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
  if (event.shiftKey && key === "h") {
    event.preventDefault();
    enterRoute("home");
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
