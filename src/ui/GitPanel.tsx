import { For, Show, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { BlameTab } from "./git/BlameTab";
import { ChangesTab } from "./git/ChangesTab";
import { HistoryTab } from "./git/HistoryTab";
import { DiffView } from "./git/DiffView";
import { useGit, type Tab } from "./git/useGit";
import { IconGit, IconRefresh } from "./icons";

const TABS: { id: Tab; label: () => string }[] = [
  { id: "changes", label: () => t("git.tabChanges") },
  { id: "history", label: () => t("git.tabHistory") },
  { id: "blame", label: () => t("git.blame") },
];

function Head(props: { git: ReturnType<typeof useGit> }) {
  const status = () => props.git.status();

  return (
    <div class="git-head">
      <IconGit size={13} />
      <span class="git-branch">{status()?.branch ?? "—"}</span>
      <span class="git-ahead">
        <Show when={(status()?.ahead ?? 0) > 0}>↑{status()?.ahead}</Show>
        <Show when={(status()?.behind ?? 0) > 0}> ↓{status()?.behind}</Show>
      </span>
      <button class="git-mini" title={t("git.refresh")} onClick={() => void props.git.refresh()}>
        <IconRefresh size={12} />
      </button>
    </div>
  );
}

export function GitPanel() {
  const ctx = useMode();
  const [tab, setTab] = createSignal<Tab>("changes");
  const git = useGit(tab);

  const pick = (next: Tab) => {
    setTab(next);
    git.closeDiff();
    if (next === "blame" && git.blame() === null) git.loadBlame();
  };

  return (
    <Show when={ctx.session.root} fallback={<p class="bl-empty">打开博客仓库后才能查看变更。</p>}>
      <div class="git">
        <div class="git-tabs">
          <For each={TABS}>
            {(item) => (
              <button classList={{ "is-on": tab() === item.id }} onClick={() => pick(item.id)}>
                {item.label()}
              </button>
            )}
          </For>
        </div>

        <Show when={git.diff()}>
          {(state) => <DiffView raw={state().raw} title={state().title} onBack={git.closeDiff} />}
        </Show>

        <Show when={!git.diff()}>
          <Show when={tab() !== "blame"}>
            <Head git={git} />
          </Show>
          <Show when={tab() === "changes"}>
            <ChangesTab git={git} />
          </Show>
          <Show when={tab() === "history"}>
            <HistoryTab git={git} />
          </Show>
          <Show when={tab() === "blame"}>
            <BlameTab git={git} />
          </Show>
        </Show>
      </div>
    </Show>
  );
}
