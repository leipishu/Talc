import { For, Show } from "solid-js";
import { t, type MessageKey } from "../../i18n";
import { checklistState, dismissChecklist, type ChecklistId } from "./checklistStore";

const TASKS: { id: ChecklistId; label: MessageKey }[] = [
  { id: "note", label: "notes.checklist.note" },
  { id: "link", label: "notes.checklist.link" },
  { id: "daily", label: "notes.checklist.daily" },
  { id: "search", label: "notes.checklist.search" },
  { id: "graph", label: "notes.checklist.graph" },
];

export function Checklist() {
  const state = () => checklistState();
  const done = (id: ChecklistId) => state().done.includes(id);

  return (
    <Show when={!state().dismissed && state().done.length < TASKS.length}>
      <section class="ncheck">
        <header class="ncheck__head">
          <strong>{t("notes.checklist.title")}</strong>
          <span>
            {state().done.length}/{TASKS.length}
          </span>
          <button class="ncheck__x" title={t("notes.checklist.dismiss")} onClick={dismissChecklist}>
            ×
          </button>
        </header>
        <For each={TASKS}>
          {(task) => (
            <div class="ncheck__row" classList={{ "is-done": done(task.id) }}>
              <span class="ncheck__dot" />
              <span>{t(task.label)}</span>
            </div>
          )}
        </For>
      </section>
    </Show>
  );
}
