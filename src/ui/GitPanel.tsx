import { For, Show, createResource, createSignal } from "solid-js";
import { showToast, vaultRoot } from "../app/store";
import { gitCommit, gitPush, gitStatus, isDesktop, type GitChange } from "../ipc";
import { IconGit } from "./icons";

function letter(status: string): string {
  if (status.includes("?")) return "U";
  if (status.includes("A")) return "A";
  if (status.includes("D")) return "D";
  return "M";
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
  const [status, { refetch }] = createResource(vaultRoot, async (root) => {
    if (!isDesktop || !root) return null;
    try {
      return await gitStatus(root);
    } catch {
      return null;
    }
  });

  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const changes = () => status()?.changes ?? [];

  const suggest = () => {
    const count = changes().length;
    if (!count) return;
    const type = changes().some((change) => change.path.endsWith(".md")) ? "docs" : "chore";
    setMessage(`${type}: 更新 ${count} 个文件`);
  };

  const run = async (push: boolean) => {
    const root = vaultRoot();
    if (!root || busy()) return;
    setBusy(true);
    try {
      await gitCommit(root, message());
      if (push) await gitPush(root);
      setMessage("");
      showToast(push ? "已提交并推送" : "已提交");
      await refetch();
    } catch (error) {
      showToast(`失败：${(error as { code?: string }).code ?? "git.failed"}`);
    } finally {
      setBusy(false);
    }
  };

  return (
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
        onSuggest={suggest}
        onRun={(push) => void run(push)}
      />
    </div>
  );
}
