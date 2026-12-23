import { For, Show } from "solid-js";
import { readInto } from "../../app/document";
import { t } from "../../i18n";
import type { GitChange } from "../../ipc";
import { Button } from "../kit/core/Button";
import { OperationBanner } from "./OperationBanner";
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
        onClick={() => props.git.openDiff(props.change.path, props.staged)}
      >
        <span class="git-flag" data-kind={letter(props.change.code)}>
          {letter(props.change.code)}
        </span>
        <span class="git-path">
          <Show when={props.change.origin}>
            <span class="git-path__origin">{props.change.origin} → </span>
          </Show>
          {props.change.path}
        </span>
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

function ConflictList(props: { git: Git }) {
  const files = () => props.git.conflicted();

  return (
    <Show when={files().length > 0}>
      <div class="git-merge">
        <div class="git-merge__head">
          <span class="git-merge__title">{t("git.conflicts", { n: files().length })}</span>
        </div>
        <p class="git-merge__hint">{t("git.conflictHint")}</p>
        <For each={files()}>
          {(file) => (
            <div class="git-conflict">
              <button
                class="git-conflict__path"
                title={file.path}
                onClick={() => void readInto(file.path)}
              >
                {file.path}
              </button>
              <button class="git-mini is-wide" onClick={() => props.git.resolve(file.path, "ours")}>
                {t("git.takeOurs")}
              </button>
              <button
                class="git-mini is-wide"
                onClick={() => props.git.resolve(file.path, "theirs")}
              >
                {t("git.takeTheirs")}
              </button>
              <button
                class="git-mini is-wide"
                title={t("git.takeBoth")}
                onClick={() => props.git.resolve(file.path, "both")}
              >
                {t("git.takeBoth")}
              </button>
              <button
                class="git-mini is-wide"
                title={t("git.markResolved")}
                onClick={() => props.git.resolve(file.path, "mark")}
              >
                ✓
              </button>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

function CommitForm(props: { git: Git }) {
  const count = () => props.git.changes().length;
  const ready = () => {
    if (props.git.busy() || props.git.message().trim().length === 0) return false;
    // 合并进行中即使工作区已干净（冲突全部暂存）也要能提交收尾
    return count() > 0 || props.git.merging();
  };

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
        <Button
          size="sm"
          appearance="ghost"
          disabled={count() === 0}
          onClick={() => props.git.setMessage(suggestMessage(props.git.changes()))}
        >
          {t("git.suggest")}
        </Button>
        <Button size="sm" disabled={!ready()} onClick={() => props.git.commit(false)}>
          {props.git.staged().length > 0 ? t("git.commitStaged") : t("git.commit")}
        </Button>
        <Button size="sm" tone="accent" disabled={!ready()} onClick={() => props.git.commit(true)}>
          {t("git.commitPush")}
        </Button>
      </div>
    </div>
  );
}

export function ChangesTab(props: { git: Git }) {
  return (
    <>
      <div class="git-scroll">
        <OperationBanner git={props.git} />
        <ConflictList git={props.git} />

        <Show when={props.git.staged().length > 0}>
          <div class="git-group">{t("git.staged")}</div>
          <ul class="git-list">
            <For each={props.git.staged()}>
              {(change) => <Row change={change} staged git={props.git} />}
            </For>
          </ul>
        </Show>

        <div class="git-group">{t("git.unstaged")}</div>
        <Show
          when={props.git.unstaged().length > 0}
          fallback={<p class="empty-state">{t("git.clean")}</p>}
        >
          <ul class="git-list">
            <For each={props.git.unstaged()}>
              {(change) => <Row change={change} staged={false} git={props.git} />}
            </For>
          </ul>
        </Show>
      </div>

      <CommitForm git={props.git} />
    </>
  );
}
