import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { GitChange } from "../../ipc";
import type { Git } from "./useGit";

function letter(code: string): string {
  if (code.includes("?")) return "U";
  if (code.includes("A")) return "A";
  if (code.includes("D")) return "D";
  if (code.includes("R")) return "R";
  return "M";
}

function suggestMessage(changes: GitChange[]): string {
  const type = changes.some((change) => change.path.endsWith(".md")) ? "docs" : "chore";
  return `${type}: 更新 ${changes.length} 个文件`;
}

function Row(props: { change: GitChange; staged: boolean; git: Git }) {
  return (
    <li>
      <button
        class="git-row"
        title={props.change.path}
        onClick={() => props.git.showDiff(props.change.path, props.staged)}
      >
        <span class="git-flag" data-kind={letter(props.change.code)}>
          {letter(props.change.code)}
        </span>
        <span class="git-path">{props.change.path}</span>
      </button>
      <button
        class="git-mini"
        title={props.staged ? t("git.unstage") : t("git.stage")}
        onClick={() => props.git.toggle(props.change, props.staged)}
      >
        {props.staged ? "−" : "+"}
      </button>
      <Show when={!props.staged}>
        <button
          class="git-mini is-danger"
          title={t("git.discard")}
          onClick={() => props.git.discard(props.change)}
        >
          ↺
        </button>
      </Show>
    </li>
  );
}

function CommitForm(props: { git: Git }) {
  const count = () => props.git.changes().length;
  const ready = () => !props.git.busy() && props.git.message().trim().length > 0 && count() > 0;

  return (
    <div class="git-form">
      <textarea
        class="git-input"
        rows={3}
        placeholder={t("git.message")}
        value={props.git.message()}
        onInput={(event) => props.git.setMessage(event.currentTarget.value)}
      />
      <div class="git-actions">
        <button
          class="btn btn--ghost"
          disabled={count() === 0}
          onClick={() => props.git.setMessage(suggestMessage(props.git.changes()))}
        >
          {t("git.suggest")}
        </button>
        <button class="btn" disabled={!ready()} onClick={() => props.git.commit(false)}>
          {props.git.staged().length > 0 ? t("git.commitStaged") : t("git.commit")}
        </button>
        <button class="btn btn--primary" disabled={!ready()} onClick={() => props.git.commit(true)}>
          {t("git.commitPush")}
        </button>
      </div>
    </div>
  );
}

export function ChangesTab(props: { git: Git }) {
  return (
    <>
      <Show when={props.git.staged().length > 0}>
        <div class="git-group">{t("git.staged")}</div>
        <ul class="git-list">
          <For each={props.git.staged()}>
            {(change) => <Row change={change} staged git={props.git} />}
          </For>
        </ul>
      </Show>

      <div class="git-group">{t("git.unstaged")}</div>
      <ul class="git-list">
        <For each={props.git.unstaged()}>
          {(change) => <Row change={change} staged={false} git={props.git} />}
        </For>
        <Show when={props.git.unstaged().length === 0}>
          <li class="git-empty">{t("git.clean")}</li>
        </Show>
      </ul>

      <CommitForm git={props.git} />
    </>
  );
}
