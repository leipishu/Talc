import { For, Show } from "solid-js";
import { t, type MessageKey } from "../../i18n";
import { IconX } from "../../ui/icons";
import { closeHelp, helpOpen } from "./store";
import { IconButton } from "../../ui/kit/core/IconButton";

const WORKFLOWS: { title: MessageKey; steps: MessageKey[] }[] = [
  {
    title: "notes.help.write",
    steps: ["notes.help.write1", "notes.help.write2", "notes.help.write3"],
  },
  {
    title: "notes.help.link",
    steps: ["notes.help.link1", "notes.help.link2", "notes.help.link3"],
  },
  {
    title: "notes.help.search",
    steps: ["notes.help.search1", "notes.help.search2", "notes.help.search3"],
  },
  {
    title: "notes.help.daily",
    steps: ["notes.help.daily1", "notes.help.daily2", "notes.help.daily3"],
  },
  {
    title: "notes.help.organize",
    steps: ["notes.help.organize1", "notes.help.organize2", "notes.help.organize3"],
  },
];

export function HelpPanel() {
  return (
    <Show when={helpOpen()}>
      <div class="sheet" onClick={closeHelp}>
        <div class="sheet__panel" onClick={(event) => event.stopPropagation()}>
          <header class="sheet__head">
            <h2>{t("notes.help.title")}</h2>
            <IconButton label={t("notes.help.close")} onClick={closeHelp}>
              <IconX size={12} />
            </IconButton>
          </header>
          <div class="sheet__body">
            <For each={WORKFLOWS}>
              {(workflow) => (
                <section class="sheet__section">
                  <h3>{t(workflow.title)}</h3>
                  <ol class="nhelp__steps">
                    <For each={workflow.steps}>{(step) => <li>{t(step)}</li>}</For>
                  </ol>
                </section>
              )}
            </For>
          </div>
        </div>
      </div>
    </Show>
  );
}
