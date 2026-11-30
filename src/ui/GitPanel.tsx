import { For, Show, createResource, createSignal } from "solid-js";
import { useMode } from "../app/modes/context";
import { showToast, refreshGit } from "../app/store";
import { gitCommit, gitPush, gitStatus, isDesktop, type GitChange } from "../ipc";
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
        <li class="git-empty">工作区干净</li>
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
        placeholder="提交信息"
        value={props.message}
        onInput={(event) => props.onInput(event.currentTarget.value)}
      />
      <div class="git-actions">
        <button class="btn btn--ghost" onClick={props.onSuggest} disabled={props.count === 0}>
          生成
        </button>
        <button class="btn" disabled={!ready()} onClick={() => props.onRun(false)}>
          提交
        </button>
        <button class="btn btn--primary" disabled={!ready()} onClick={() => props.onRun(true)}>
          提交并推送
        </button>
      </div>
    </div>
  );
}

export function GitPanel() {
  const ctx = useMode();
  const [status, { refetch }] = useStatus(() => ctx.session.root);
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
      showToast(push ? "已提交并推送" : "已提交");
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
        <div class="git-head">
          <IconGit size={13} />
          <span class="git-branch">{status()?.branch ?? "—"}</span>
          <span class="git-ahead">
            <Show when={(status()?.ahead ?? 0) > 0}>↑{status()?.ahead}</Show>
            <Show when={(status()?.behind ?? 0) > 0}> ↓{status()?.behind}</Show>
          </span>
        </div>
        <ChangeList changes={changes()} />
        <CommitForm
          message={message()}
          busy={busy()}
          count={changes().length}
          onInput={setMessage}
          onSuggest={() => setMessage(suggestMessage(changes()))}
          onRun={(push) => void run(push)}
        />
      </div>
    </Show>
  );
}
