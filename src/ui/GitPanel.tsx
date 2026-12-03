import { For, Show, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { BlameTab } from "./git/BlameTab";
import { BranchTab } from "./git/BranchTab";
import { ChangesTab } from "./git/ChangesTab";
import { DiffSheet } from "./git/DiffView";
import { HistoryTab } from "./git/HistoryTab";
import { useGit, type Tab } from "./git/useGit";
import { IconBranch, IconGit, IconRefresh } from "./icons";

const TABS: { id: Tab; label: () => string }[] = [
  { id: "changes", label: () => t("git.tabChanges") },
  { id: "history", label: () => t("git.tabHistory") },
  { id: "branches", label: () => t("git.tabBranches") },
  { id: "blame", label: () => t("git.blame") },
];

function Head(props: { git: ReturnType<typeof useGit> }) {
  const status = () => props.git.status();

  return (
    <div class="git-head">
      <IconGit size={13} />
      <span class="git-branch" title={status()?.upstream || status()?.branch}>
        {status()?.branch ?? "—"}
      </span>
      <span class="git-ahead">
        <Show when={(status()?.ahead ?? 0) > 0}>↑{status()?.ahead}</Show>
        <Show when={(status()?.behind ?? 0) > 0}> ↓{status()?.behind}</Show>
        <Show when={status()?.merging}>
          <span class="git-merging" title={t("git.merging")}>
            <IconBranch size={11} />
          </span>
        </Show>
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
    if (next === "blame" && git.blame() === null) git.loadBlame();
  };

  const conflicts = () => git.conflicted().length;

  return (
    <Show when={ctx.session.root} fallback={<p class="bl-empty">打开博客仓库后才能查看变更。</p>}>
      <div class="git">
        <div class="git-tabs">
          <For each={TABS}>
            {(item) => (
              <button classList={{ "is-on": tab() === item.id }} onClick={() => pick(item.id)}>
                {item.label()}
                <Show when={item.id === "changes" && conflicts() > 0}>
                  <span class="git-tabs__badge">{conflicts()}</span>
                </Show>
              </button>
            )}
          </For>
        </div>

        <Show when={tab() !== "blame"}>
          <Head git={git} />
        </Show>

        <div class="git__pane">
          <Show when={tab() === "changes"}>
            <ChangesTab git={git} />
          </Show>
          <Show when={tab() === "history"}>
            <HistoryTab git={git} />
          </Show>
          <Show when={tab() === "branches"}>
            <BranchTab git={git} />
          </Show>
          <Show when={tab() === "blame"}>
            <BlameTab git={git} />
          </Show>
        </div>
      </div>

      <Show when={git.sheet()}>
        {(state) => (
          <DiffSheet
            state={state()}
            onClose={git.closeSheet}
            onFile={git.openCommitFile}
            onBack={git.backToCommit}
          />
        )}
      </Show>
    </Show>
  );
}
