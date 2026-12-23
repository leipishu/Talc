import { For, Show, createSignal } from "solid-js";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import type { CommitDetail } from "../../ipc";
import { Menu, type MenuItem } from "./Menu";
import { PromptDialog, type PromptSpec } from "./PromptDialog";
import type { GraphCtx } from "./graphController";

function copyText(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
  showToast(t("git.copied"));
}

function commitMenu(
  detail: CommitDetail,
  ctx: GraphCtx,
  ask: (spec: PromptSpec, submit: (value: string) => void) => void,
): MenuItem[] {
  const git = ctx.git;
  return [
    {
      id: "branch",
      label: t("git.createBranchHere"),
      onSelect: () =>
        ask({ title: t("git.createBranchHere"), label: t("git.newBranch") }, (value) =>
          git.createBranch(value, detail.hash, true),
        ),
    },
    {
      id: "checkout",
      label: t("git.checkoutCommit"),
      onSelect: () => git.checkoutCommit(detail.hash),
    },
    { id: "pick", label: t("git.cherryPick"), onSelect: () => git.cherryPick(detail.hash) },
    { id: "revert", label: t("git.revert"), onSelect: () => git.revert(detail.hash) },
    {
      id: "soft",
      label: t("git.resetSoft"),
      onSelect: () => git.resetTo(detail.hash, "soft"),
    },
    {
      id: "mixed",
      label: t("git.resetMixed"),
      onSelect: () => git.resetTo(detail.hash, "mixed"),
    },
    {
      id: "hard",
      label: t("git.resetHard"),
      danger: true,
      onSelect: () => git.resetTo(detail.hash, "hard"),
    },
    { id: "copy-hash", label: t("git.copyHash"), onSelect: () => copyText(detail.hash) },
    {
      id: "copy-msg",
      label: t("git.copyMessage"),
      onSelect: () => copyText(detail.body || detail.subject),
    },
  ];
}

function DetailHead(props: { detail: CommitDetail; ctx: GraphCtx }) {
  const [prompt, setPrompt] = createSignal<{
    spec: PromptSpec;
    submit: (value: string) => void;
  } | null>(null);
  const ask = (spec: PromptSpec, submit: (value: string) => void) => setPrompt({ spec, submit });
  const submitPrompt = (value: string) => {
    const current = prompt();
    setPrompt(null);
    current?.submit(value);
  };
  return (
    <div class="ggraph__detail-head">
      <div class="ggraph__detail-title">{props.detail.subject}</div>
      <div class="ggraph__detail-meta">
        <span class="git-history__hash">{props.detail.short}</span>
        <span>{props.detail.author}</span>
        <span>{props.detail.date}</span>
        <Menu
          class="git-mini"
          title={t("git.commitActions")}
          align="right"
          items={commitMenu(props.detail, props.ctx, ask)}
        />
      </div>
      <PromptDialog
        spec={prompt()?.spec ?? null}
        onCancel={() => setPrompt(null)}
        onSubmit={submitPrompt}
      />
    </div>
  );
}

/** 选中提交的详情与操作：主题、作者、文件列表；点文件看该提交下的 diff。 */
export function CommitPane(props: { ctx: GraphCtx }) {
  const ctx = props.ctx;
  const detail = () => ctx.detail();
  return (
    <aside class="ggraph__detail">
      <Show when={detail()} fallback={<p class="empty-state">{t("git.graphSelect")}</p>}>
        {(value) => (
          <>
            <DetailHead detail={value()} ctx={ctx} />
            <pre class="ggraph__message">{value().body || value().subject}</pre>
            <div class="gcmp__title">{t("git.files", { n: value().files.length })}</div>
            <ul class="git-list">
              <For each={value().files}>
                {(file) => (
                  <li>
                    <button
                      type="button"
                      class="git-row"
                      title={file.path}
                      onClick={() => ctx.git.openCommitDiff(file.path, value())}
                    >
                      <span class="git-flag">{file.status}</span>
                      <span class="git-path">{file.path}</span>
                      <span class="gcmp__stat">
                        <b>+{file.add}</b> <i>−{file.del}</i>
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </>
        )}
      </Show>
    </aside>
  );
}
