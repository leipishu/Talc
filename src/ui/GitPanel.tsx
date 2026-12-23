import { For, Show, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { BranchTab } from "./git/BranchTab";
import { ChangesTab } from "./git/ChangesTab";
import { DiffSheet } from "./git/DiffView";
import { HistoryTab } from "./git/HistoryTab";
import { IdentityDialog } from "./git/IdentityDialog";
import { OutputDialog } from "./git/OutputDialog";
import { useGit, type Tab } from "./git/useGit";
import { IconBranch, IconGit, IconList, IconRefresh } from "./icons";

const TABS: { id: Tab; label: () => string }[] = [
  { id: "changes", label: () => t("git.tabChanges") },
  { id: "history", label: () => t("git.tabHistory") },
  { id: "branches", label: () => t("git.tabBranches") },
];

function Head(props: { git: ReturnType<typeof useGit> }) {
  const status = () => props.git.status();

  return (
    <div class="git-head">
      <IconGit size={13} />
      <span
        class="git-branch"
        title={status()?.upstream || status()?.branch}
        classList={{ "is-detached": status()?.detached === true }}
      >
        {status()?.branch ?? "—"}
      </span>
      <span class="git-ahead">
        <Show when={(status()?.ahead ?? 0) > 0}>↑{status()?.ahead}</Show>
        <Show when={(status()?.behind ?? 0) > 0}> ↓{status()?.behind}</Show>
        <Show when={props.git.repoOperation()}>
          <span class="git-merging" title={t("git.merging")}>
            <IconBranch size={11} />
          </span>
        </Show>
      </span>
      <button
        class="git-mini"
        title={t("git.output")}
        onClick={() => props.git.setOutputOpen(true)}
      >
        <IconList size={12} />
      </button>
      <button class="git-mini" title={t("git.refresh")} onClick={() => props.git.refresh()}>
        <IconRefresh size={12} />
      </button>
    </div>
  );
}

export function GitPanel() {
  const ctx = useMode();
  const [tab, setTab] = createSignal<Tab>("changes");
  const git = useGit();

  const conflicts = () => git.conflicted().length;

  return (
    <Show
      when={ctx.session.root}
      fallback={<p class="empty-state">打开博客仓库后才能查看变更。</p>}
    >
      <div class="git">
        <div class="git-tabs">
          <For each={TABS}>
            {(item) => (
              <button classList={{ "is-on": tab() === item.id }} onClick={() => setTab(item.id)}>
                {item.label()}
                <Show when={item.id === "changes" && conflicts() > 0}>
                  <span class="git-tabs__badge">{conflicts()}</span>
                </Show>
              </button>
            )}
          </For>
        </div>

        <Head git={git} />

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

      <OutputDialog open={git.outputOpen()} onClose={() => git.setOutputOpen(false)} />
      <IdentityDialog
        open={git.identityOpen()}
        root={git.root()}
        info={git.info()}
        onClose={() => git.setIdentityOpen(false)}
      />
    </Show>
  );
}
