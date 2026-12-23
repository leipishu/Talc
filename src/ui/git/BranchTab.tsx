import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { RefInfo } from "../../ipc";
import { IconBranch, IconCheck, IconRefresh } from "../icons";
import { Button } from "../kit/core/Button";
import type { Git } from "./useGit";

function Row(props: { branch: RefInfo; git: Git }) {
  const mergeable = () => props.branch.kind === "local" && !props.branch.is_head;
  const title = () =>
    props.branch.subject ? `${props.branch.name} — ${props.branch.subject}` : props.branch.name;

  return (
    <li class="git-branch">
      <button
        class="git-branch__main"
        title={title()}
        onClick={() => {
          if (!props.branch.is_head) props.git.checkout(props.branch.name);
        }}
      >
        <Show when={props.branch.is_head} fallback={<IconBranch size={12} />}>
          <IconCheck size={12} />
        </Show>
        <span class="git-branch__name">{props.branch.name}</span>
        <Show when={props.branch.ahead > 0 || props.branch.behind > 0}>
          <span class="git-branch__track">
            {props.branch.ahead > 0 ? `↑${props.branch.ahead}` : ""}
            {props.branch.behind > 0 ? ` ↓${props.branch.behind}` : ""}
          </span>
        </Show>
        <span class="git-branch__date">{props.branch.date}</span>
      </button>
      <Show when={mergeable()}>
        <button
          class="git-mini is-wide"
          title={t("git.mergeInto")}
          onClick={() => props.git.merge(props.branch.name)}
        >
          {t("git.merge")}
        </button>
      </Show>
    </li>
  );
}

export function BranchTab(props: { git: Git }) {
  const [name, setName] = createSignal("");
  const current = () => props.git.status()?.branch ?? "";
  const local = () => props.git.branches().filter((branch) => branch.kind === "local");
  const remote = () => props.git.branches().filter((branch) => branch.kind === "remote");

  const create = () => {
    const value = name().trim();
    if (!value) return;
    props.git.createBranch(value);
    setName("");
  };

  return (
    <div class="git-scroll">
      <div class="git-branch__head">
        <span class="git-branch__label">{t("git.currentBranch")}</span>
        <span class="git-branch__now">{current()}</span>
        <button class="git-mini" title={t("git.fetch")} onClick={() => props.git.fetch()}>
          <IconRefresh size={12} />
        </button>
      </div>

      <div class="git-newbranch">
        <input
          class="git-input git-input--line"
          placeholder={t("git.newBranch")}
          value={name()}
          onInput={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") create();
          }}
        />
        <Button size="sm" appearance="ghost" disabled={name().trim() === ""} onClick={create}>
          {t("git.create")}
        </Button>
      </div>

      <Show when={local().length > 0} fallback={<p class="empty-state">{t("git.noBranches")}</p>}>
        <div class="git-group">{t("git.local")}</div>
        <ul class="git-list git-branches">
          <For each={local()}>{(branch) => <Row branch={branch} git={props.git} />}</For>
        </ul>
      </Show>

      <Show when={remote().length > 0}>
        <div class="git-group">{t("git.remote")}</div>
        <ul class="git-list git-branches">
          <For each={remote()}>{(branch) => <Row branch={branch} git={props.git} />}</For>
        </ul>
      </Show>
    </div>
  );
}
