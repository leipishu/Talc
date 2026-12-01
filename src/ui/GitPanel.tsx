import { For, Show, createResource, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { showToast, refreshGit } from "../app/store";
import {
  gitCommit,
  gitLog,
  gitPush,
  gitStatus,
  isDesktop,
  type GitChange,
  type Commit,
} from "../ipc";
import { t } from "../i18n";
import { IconGit } from "./icons";

function letter(status: string): string {
  if (status.includes("?")) return "U";
  if (status.includes("A")) return "A";
  if (status.includes("D")) return "D";
  return "M";
}

function suggestMessage(changes: GitChange[]): string {
  const type = changes.some((change) => change.path.endsWith(".md")) ? "docs" : "chore";
  return `${type}: 更新 ${changes.length} 个文件`;
}

function useStatus(root: () => string | null) {
  return createResource(root, async (path) => {
    if (!isDesktop || !path) return null;
    try {
      return await gitStatus(path);
    } catch {
      return null;
    }
  });
}

function Tabs(props: {
  tab: "changes" | "history";
  onPick: (next: "changes" | "history") => void;
}) {
  return (
    <div class="git-tabs">
      <button
        classList={{ "is-on": props.tab === "changes" }}
        onClick={() => props.onPick("changes")}
      >
        {t("git.tabChanges")}
      </button>
      <button
        classList={{ "is-on": props.tab === "history" }}
        onClick={() => props.onPick("history")}
      >
        {t("git.tabHistory")}
      </button>
    </div>
  );
}

function useHistory(root: () => string | null, tab: () => "changes" | "history") {
  return createResource(
    () => (tab() === "history" ? root() : null),
    async (path) => {
      if (!isDesktop || !path) return [];
      try {
        return await gitLog(path, 40);
      } catch {
        return [];
      }
    },
  );
}

function HistoryList(props: { commits: Commit[] }) {
  return (
    <Show
      when={props.commits.length > 0}
      fallback={<p class="bl-empty">{t("git.historyEmpty")}</p>}
    >
      <ul class="git-history">
        <For each={props.commits}>
          {(commit) => (
            <li title={commit.hash}>
              <span class="git-history__subject">{commit.subject}</span>
              <span class="git-history__meta">
                {commit.short} · {commit.author} · {commit.date}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

function ChangeList(props: { changes: GitChange[] }) {
  return (
    <ul class="git-list">
      <For each={props.changes}>
        {(change) => (
          <li>
            <span class="git-flag">{letter(change.status)}</span>
            <span class="git-path">{change.path}</span>
          </li>
        )}
      </For>
      <Show when={props.changes.length === 0}>
        <li class="git-empty">{t("git.clean")}</li>
      </Show>
    </ul>
  );
}

function CommitForm(props: {
  message: string;
  busy: boolean;
  count: number;
  onInput: (value: string) => void;
  onSuggest: () => void;
  onRun: (push: boolean) => void;
}) {
  const ready = () => !props.busy && props.message.trim().length > 0 && props.count > 0;
  return (
    <div class="git-form">
      <textarea
        class="git-input"
        rows={3}
        placeholder={t("git.message")}
        value={props.message}
        onInput={(event) => props.onInput(event.currentTarget.value)}
      />
      <div class="git-actions">
        <button class="btn btn--ghost" onClick={props.onSuggest} disabled={props.count === 0}>
          {t("git.suggest")}
        </button>
        <button class="btn" disabled={!ready()} onClick={() => props.onRun(false)}>
          {t("git.commit")}
        </button>
        <button class="btn btn--primary" disabled={!ready()} onClick={() => props.onRun(true)}>
          {t("git.commitPush")}
        </button>
      </div>
    </div>
  );
}

export function GitPanel() {
  const ctx = useMode();
  const [tab, setTab] = createSignal<"changes" | "history">("changes");
  const [status, { refetch }] = useStatus(() => ctx.session.root);
  const [history] = useHistory(() => ctx.session.root, tab);
  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const changes = () => status()?.changes ?? [];

  const run = async (push: boolean) => {
    const root = ctx.session.root;
    if (!root || busy()) return;
    setBusy(true);
    try {
      await gitCommit(root, message());
      if (push) await gitPush(root);
      setMessage("");
      showToast(push ? t("git.donePushed") : t("git.done"));
      refreshGit();
      await refetch();
    } catch (error) {
      showToast(`失败：${(error as { code?: string }).code ?? "git.failed"}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={ctx.session.root} fallback={<p class="bl-empty">打开博客仓库后才能查看变更。</p>}>
      <div class="git">
        <Tabs tab={tab()} onPick={setTab} />
        <div class="git-head">
          <IconGit size={13} />
          <span class="git-branch">{status()?.branch ?? "—"}</span>
          <span class="git-ahead">
            <Show when={(status()?.ahead ?? 0) > 0}>↑{status()?.ahead}</Show>
            <Show when={(status()?.behind ?? 0) > 0}> ↓{status()?.behind}</Show>
          </span>
        </div>
        <Show when={tab() === "changes"} fallback={<HistoryList commits={history() ?? []} />}>
          <ChangeList changes={changes()} />
          <CommitForm
            message={message()}
            busy={busy()}
            count={changes().length}
            onInput={setMessage}
            onSuggest={() => setMessage(suggestMessage(changes()))}
            onRun={(push) => void run(push)}
          />
        </Show>
      </div>
    </Show>
  );
}
