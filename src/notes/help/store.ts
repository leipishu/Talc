import { createSignal } from "solid-js";

export const [helpOpen, setHelpOpen] = createSignal(false);

export function openHelp(): void {
  setHelpOpen(true);
}

export function closeHelp(): void {
  setHelpOpen(false);
}
