import { For, Show, type JSX } from "solid-js";
import { readInto } from "../../app/document";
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

function ChangeRow(props: { change: GitChange; staged: boolean; git: Git }) {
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

function ConflictRow(props: { change: GitChange; git: Git }) {
  return (
    <li class="git-conflict">
      <button
        class="git-conflict__path"
        title={props.change.path}
        onClick={() => void readInto(props.change.path)}
      >
        {props.change.path}
      </button>
      <button
        class="git-mini is-wide"
        title={t("git.takeOurs")}
        onClick={() => props.git.resolve(props.change.path, "ours")}
      >
        {t("git.takeOurs")}
      </button>
      <button
        class="git-mini is-wide"
        title={t("git.takeTheirs")}
        onClick={() => props.git.resolve(props.change.path, "theirs")}
      >
        {t("git.takeTheirs")}
      </button>
      <button
        class="git-mini is-wide"
        title={t("git.takeBoth")}
        onClick={() => props.git.resolve(props.change.path, "both")}
      >
        {t("git.takeBoth")}
      </button>
      <button
        class="git-mini is-wide"
        title={t("git.markResolved")}
        onClick={() => props.git.resolve(props.change.path, "mark")}
      >
        ✓
      </button>
    </li>
  );
}

function Group(props: {
  title: string;
  count: number;
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <div class="gchange">
      <div class="gchange__head">
        <span class="gchange__title">
          {props.title}
          <span class="gchange__count">{props.count}</span>
        </span>
        <Show when={props.actions}>
          <span class="gchange__actions">{props.actions}</span>
        </Show>
      </div>
      <ul class="git-list">{props.children}</ul>
    </div>
  );
}

function Conflicts(props: { git: Git }) {
  const conflicts = () => props.git.conflicted();
  return (
    <Show when={conflicts().length > 0}>
      <div class="gchanges__conflicts">
        <p class="git-merge__hint">{t("git.conflictHint")}</p>
        <ul class="git-list">
          <For each={conflicts()}>
            {(change) => <ConflictRow change={change} git={props.git} />}
          </For>
        </ul>
      </div>
    </Show>
  );
}

function UnstagedActions(props: { git: Git; count: number }) {
  return (
    <>
      <button
        type="button"
        class="git-linkbtn"
        disabled={props.count === 0}
        onClick={() => props.git.stageAll()}
      >
        {t("git.stageAll")}
      </button>
      <button
        type="button"
        class="git-linkbtn"
        disabled={props.count === 0}
        onClick={() => props.git.discardAll()}
      >
        {t("git.discardAll")}
      </button>
    </>
  );
}

/** 变更列表：合并更改（冲突）/ 暂存的更改 / 更改。 */
export function ChangesSection(props: { git: Git }) {
  const staged = () => props.git.staged();
  const unstaged = () => props.git.unstaged();

  return (
    <div class="gchanges">
      <Conflicts git={props.git} />
      <Show when={staged().length > 0}>
        <Group
          title={t("git.staged")}
          count={staged().length}
          actions={
            <button type="button" class="git-linkbtn" onClick={() => props.git.unstageAll()}>
              {t("git.unstageAll")}
            </button>
          }
        >
          <For each={staged()}>
            {(change) => <ChangeRow change={change} staged git={props.git} />}
          </For>
        </Group>
      </Show>
      <Group
        title={t("git.changes")}
        count={unstaged().length}
        actions={<UnstagedActions git={props.git} count={unstaged().length} />}
      >
        <Show when={unstaged().length > 0} fallback={<li class="gempty">{t("git.clean")}</li>}>
          <For each={unstaged()}>
            {(change) => <ChangeRow change={change} staged={false} git={props.git} />}
          </For>
        </Show>
      </Group>
    </div>
  );
}
