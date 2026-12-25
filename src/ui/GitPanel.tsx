import { For, Show, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { openVirtual } from "../app/modes/tabs";
import { t } from "../i18n";
import { ChangesSection } from "./git/ChangesSection";
import { CommitBox } from "./git/CommitBox";
import { CompareView } from "./git/CompareView";
import { DiffSheet } from "./git/DiffView";
import { GraphWorkspace } from "./git/GraphWorkspace";
import { IdentityDialog } from "./git/IdentityDialog";
import { Menu, type MenuItem } from "./git/Menu";
import { OperationBanner } from "./git/OperationBanner";
import { OutputDialog } from "./git/OutputDialog";
import { RefTree } from "./git/RefTree";
import { Section } from "./git/Section";
import { StashSection } from "./git/StashSection";
import { SubmoduleSection } from "./git/SubmoduleSection";
import { useGit } from "./git/useGit";
import { IconBranch, IconGit, IconGraph, IconList, IconRefresh } from "./icons";

type Git = ReturnType<typeof useGit>;
type ScmTab = "changes" | "branches" | "graph";

const TABS: { id: ScmTab; label: () => string }[] = [
  { id: "changes", label: () => t("git.tabChanges") },
  { id: "branches", label: () => t("git.tabBranches") },
  { id: "graph", label: () => t("git.tabGraph") },
];

function headMenu(git: Git, openGraphTab: () => void): MenuItem[] {
  return [
    { id: "graph-tab", label: t("git.openGraphTab"), onSelect: openGraphTab },
    { id: "pull", label: t("git.pull"), onSelect: () => git.pull("merge") },
    { id: "pull-rebase", label: t("git.pullRebase"), onSelect: () => git.pull("rebase") },
    { id: "push", label: t("git.push"), onSelect: () => git.push() },
    { id: "fetch", label: t("git.fetch"), onSelect: () => git.fetch() },
    { id: "sync", label: t("git.sync"), onSelect: () => git.sync() },
    {
      id: "submodule-update",
      label: t("git.submoduleUpdateAll"),
      onSelect: () => git.submoduleUpdate(),
    },
    {
      id: "submodule-sync",
      label: t("git.submoduleSync"),
      onSelect: () => git.submoduleSync(),
    },
    { id: "identity", label: t("git.identity"), onSelect: () => git.setIdentityOpen(true) },
    { id: "output", label: t("git.output"), onSelect: () => git.setOutputOpen(true) },
  ];
}

function Head(props: { git: Git; onGraph: () => void; onOpenGraphTab: () => void }) {
  const status = () => props.git.status();
  const pending = () => (status()?.ahead ?? 0) + (status()?.behind ?? 0);
  return (
    <div class="git-head">
      <IconGit size={13} />
      <span
        class="git-branch"
        classList={{ "is-detached": status()?.detached === true }}
        title={status()?.upstream || status()?.branch}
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
        style={{
          width: "auto",
          padding: "0 6px",
          display: "inline-flex",
          "align-items": "center",
          gap: "4px",
          color: pending() > 0 ? "var(--accent)" : undefined,
        }}
        title={t("git.syncHint")}
        disabled={props.git.busy()}
        onClick={() => props.git.sync()}
      >
        <IconRefresh size={12} />
        {t("git.sync")}
      </button>
      <button class="git-mini" title={t("git.graph")} onClick={() => props.onGraph()}>
        <IconGraph size={13} />
      </button>
      <button
        class="git-mini"
        title={t("git.output")}
        onClick={() => props.git.setOutputOpen(true)}
      >
        <IconList size={12} />
      </button>
      <Menu
        class="git-mini"
        title={t("git.more")}
        align="right"
        items={headMenu(props.git, props.onOpenGraphTab)}
      />
    </div>
  );
}

/** 提交之后的下一步：有领先 / 落后提交时给出显眼的「同步更改」主按钮。
 *  VS Code 在提交后把推送入口提到提交区下方，这里用同一套层级，避免藏在头部小图标里。 */
function SyncBar(props: { git: Git }) {
  const status = () => props.git.status();
  const ahead = () => status()?.ahead ?? 0;
  const behind = () => status()?.behind ?? 0;

  return (
    <Show when={ahead() > 0 || behind() > 0}>
      <button
        type="button"
        class="ui-hit ui-btn is-solid is-accent is-sm"
        style={{ width: "100%", "justify-content": "space-between", margin: "0 0 8px" }}
        disabled={props.git.busy()}
        title={t("git.syncHint")}
        onClick={() => props.git.sync()}
      >
        <span style={{ display: "inline-flex", "align-items": "center", gap: "6px" }}>
          <IconRefresh size={13} />
          {t("git.syncChanges")}
        </span>
        <span style={{ "font-variant-numeric": "tabular-nums" }}>
          <Show when={ahead() > 0}>↑{ahead()} </Show>
          <Show when={behind() > 0}>↓{behind()}</Show>
        </span>
      </button>
    </Show>
  );
}

function PanelBody(props: { tab: ScmTab; git: Git; onOpenTab: () => void }) {
  const git = props.git;
  return (
    <div class="git__pane">
      <Show when={props.tab === "changes"}>
        <div class="git-scroll">
          <OperationBanner git={git} />
          <CommitBox git={git} />
          <SyncBar git={git} />
          <Section id="changes" title={t("git.sectionChanges")} count={git.changes().length}>
            <ChangesSection git={git} />
          </Section>
          <SubmoduleSection git={git} />
          <StashSection git={git} />
        </div>
      </Show>
      <Show when={props.tab === "branches"}>
        <div class="git-scroll">
          <RefTree git={git} />
        </div>
      </Show>
      <Show when={props.tab === "graph"}>
        <GraphWorkspace git={git} variant="panel" onOpenTab={props.onOpenTab} />
      </Show>
    </div>
  );
}

function Overlays(props: { git: Git }) {
  return (
    <>
      <Show when={props.git.sheet()}>
        {(state) => (
          <DiffSheet
            state={state()}
            onClose={props.git.closeSheet}
            onFile={props.git.openCommitFile}
            onBack={props.git.backToCommit}
            onHunk={props.git.stageHunk}
          />
        )}
      </Show>
      <OutputDialog open={props.git.outputOpen()} onClose={() => props.git.setOutputOpen(false)} />
      <IdentityDialog
        open={props.git.identityOpen()}
        root={props.git.root()}
        info={props.git.info()}
        onClose={() => props.git.setIdentityOpen(false)}
      />
      <CompareView git={props.git} />
    </>
  );
}

/** 侧栏 Git 视图：变更 / 分支 / 提交图三个页签。提交图还能另开为独立标签页。 */
export function GitPanel() {
  const ctx = useMode();
  const git = useGit();
  const [tab, setTab] = createSignal<ScmTab>("changes");
  const conflicts = () => git.conflicted().length;
  const openGraphTab = () => {
    const root = git.root();
    if (root) openVirtual("graph", root);
  };

  return (
    <Show
      when={ctx.session.root}
      fallback={<p class="empty-state">打开博客仓库后才能查看变更。</p>}
    >
      <div class="git">
        <Head git={git} onGraph={() => setTab("graph")} onOpenGraphTab={openGraphTab} />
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
        <PanelBody tab={tab()} git={git} onOpenTab={openGraphTab} />
      </div>
      <Overlays git={git} />
    </Show>
  );
}
