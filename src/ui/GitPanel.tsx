import { Show } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { CompareView } from "./git/CompareView";
import { ChangesSection } from "./git/ChangesSection";
import { CommitBox } from "./git/CommitBox";
import { DiffSheet } from "./git/DiffView";
import { GraphView } from "./git/GraphView";
import { HistoryTab } from "./git/HistoryTab";
import { IdentityDialog } from "./git/IdentityDialog";
import { Menu, type MenuItem } from "./git/Menu";
import { OperationBanner } from "./git/OperationBanner";
import { OutputDialog } from "./git/OutputDialog";
import { RefTree } from "./git/RefTree";
import { Section } from "./git/Section";
import { StashSection } from "./git/StashSection";
import { useGit } from "./git/useGit";
import { IconBranch, IconGit, IconGraph, IconList, IconRefresh } from "./icons";

type Git = ReturnType<typeof useGit>;

function headMenu(git: Git): MenuItem[] {
  return [
    { id: "pull", label: t("git.pull"), onSelect: () => git.pull("merge") },
    { id: "pull-rebase", label: t("git.pullRebase"), onSelect: () => git.pull("rebase") },
    { id: "push", label: t("git.push"), onSelect: () => git.push() },
    { id: "fetch", label: t("git.fetch"), onSelect: () => git.fetch() },
    { id: "sync", label: t("git.sync"), onSelect: () => git.sync() },
    { id: "identity", label: t("git.identity"), onSelect: () => git.setIdentityOpen(true) },
    { id: "output", label: t("git.output"), onSelect: () => git.setOutputOpen(true) },
  ];
}

function Head(props: { git: Git }) {
  const status = () => props.git.status();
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
        title={t("git.sync")}
        disabled={props.git.busy()}
        onClick={() => props.git.sync()}
      >
        <IconRefresh size={12} />
      </button>
      <button class="git-mini" title={t("git.graph")} onClick={() => props.git.setGraphOpen(true)}>
        <IconGraph size={13} />
      </button>
      <button
        class="git-mini"
        title={t("git.output")}
        onClick={() => props.git.setOutputOpen(true)}
      >
        <IconList size={12} />
      </button>
      <Menu class="git-mini" title={t("git.more")} align="right" items={headMenu(props.git)} />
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
      <GraphView
        git={props.git}
        open={props.git.graphOpen()}
        onClose={() => props.git.setGraphOpen(false)}
      />
    </>
  );
}

/** 侧栏「源代码管理」视图：HEAD 条 + 提交框 + 变更 / 暂存 / 分支 / 最近提交。 */
export function GitPanel() {
  const ctx = useMode();
  const git = useGit();

  const onScroll = (event: { currentTarget: HTMLDivElement }) => {
    const el = event.currentTarget;
    // 提前两屏预取下一页提交
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 320) void git.loadMore();
  };
  const localCount = () => git.branches().filter((branch) => branch.kind === "local").length;

  return (
    <Show
      when={ctx.session.root}
      fallback={<p class="empty-state">打开博客仓库后才能查看变更。</p>}
    >
      <div class="git">
        <Head git={git} />
        <div class="git-scroll" onScroll={onScroll}>
          <OperationBanner git={git} />
          <CommitBox git={git} />
          <Section id="changes" title={t("git.sectionChanges")} count={git.changes().length}>
            <ChangesSection git={git} />
          </Section>
          <StashSection git={git} />
          <Section id="branches" title={t("git.sectionBranches")} count={localCount()}>
            <RefTree git={git} />
          </Section>
          <Section id="recent" title={t("git.sectionRecent")} count={git.log().length}>
            <HistoryTab git={git} />
          </Section>
        </div>
      </div>
      <Overlays git={git} />
    </Show>
  );
}
