import { For, Show, createMemo, createSignal } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import type { RefInfo } from "../../ipc";
import { Menu, type MenuItem } from "./Menu";
import { PromptDialog, type PromptSpec } from "./PromptDialog";
import { RefRow, type Ask } from "./RefRows";
import { RemoteDialog } from "./RemoteDialog";
import type { Git } from "./useGit";
import { isImeKey } from "../../app/ime";

function RemoteGroup(props: { remote: string; list: RefInfo[]; git: Git; ask: Ask }) {
  const menu = (): MenuItem[] => [
    {
      id: "fetch",
      label: t("git.fetchRemote", { name: props.remote }),
      onSelect: () => props.git.fetch(props.remote),
    },
    {
      id: "remove",
      label: t("git.removeRemote", { name: props.remote }),
      danger: true,
      onSelect: () => props.git.removeRemote(props.remote),
    },
  ];
  return (
    <div class="grefs__remote">
      <div class="grefs__remote-head">
        <span class="grefs__remote-name">{props.remote}</span>
        <button
          type="button"
          class="git-mini"
          title={t("git.fetchRemote", { name: props.remote })}
          onClick={() => props.git.fetch(props.remote)}
        >
          ⟳
        </button>
        <Menu class="git-mini" title={t("git.remoteActions")} align="right" items={menu()} />
      </div>
      <ul class="git-list">
        <For each={props.list}>
          {(item) => <RefRow item={item} git={props.git} ask={props.ask} kind="remote" />}
        </For>
      </ul>
    </div>
  );
}

function RemoteGroups(props: { git: Git; ask: Ask }) {
  const [remoteOpen, setRemoteOpen] = createSignal(false);
  const groups = createMemo(() => {
    const map = new Map<string, RefInfo[]>();
    for (const item of props.git.branches()) {
      if (item.kind !== "remote") continue;
      const list = map.get(item.remote_name) ?? [];
      list.push(item);
      map.set(item.remote_name, list);
    }
    return [...map.entries()];
  });
  const count = () => groups().reduce((sum, [, list]) => sum + list.length, 0);

  return (
    <div class="grefs__group">
      <div class="grefs__label">
        <span>{t("git.remote")}</span>
        <span class="grefs__count">{count()}</span>
        <button
          type="button"
          class="git-mini"
          title={t("git.addRemote")}
          onClick={() => setRemoteOpen(true)}
        >
          ＋
        </button>
      </div>
      <For each={groups()}>
        {([remote, list]) => (
          <RemoteGroup remote={remote} list={list} git={props.git} ask={props.ask} />
        )}
      </For>
      <RemoteDialog
        open={remoteOpen()}
        onCancel={() => setRemoteOpen(false)}
        onSubmit={(name, url) => {
          setRemoteOpen(false);
          props.git.addRemote(name, url);
        }}
      />
    </div>
  );
}

function CreateBranchRow(props: { git: Git }) {
  const [name, setName] = createSignal("");
  const create = () => {
    const clean = name().trim();
    if (!clean) return;
    props.git.createBranch(clean, null, true);
    setName("");
  };
  return (
    <div class="git-newbranch">
      <input
        class="git-input git-input--line"
        placeholder={t("git.newBranch")}
        value={name()}
        onInput={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (isImeKey(event)) return;
          if (event.key === "Enter") create();
        }}
      />
      <Button size="sm" appearance="ghost" disabled={name().trim() === ""} onClick={create}>
        {t("git.create")}
      </Button>
    </div>
  );
}

/** 引用树：本地分支、按远程分组的远程分支、标签；每行一个操作菜单。 */
export function RefTree(props: { git: Git }) {
  const [prompt, setPrompt] = createSignal<{
    spec: PromptSpec;
    submit: (value: string) => void;
  } | null>(null);
  const ask: Ask = (spec, submit) => setPrompt({ spec, submit });
  const locals = () => props.git.branches().filter((item) => item.kind === "local");
  const tags = () => props.git.branches().filter((item) => item.kind === "tag");

  const submitPrompt = (value: string) => {
    const current = prompt();
    setPrompt(null);
    current?.submit(value);
  };
  const newTag = () =>
    ask({ title: t("git.newTag"), label: t("git.tagName") }, (value) =>
      props.git.createTag(value, null, null),
    );

  return (
    <div class="grefs">
      <CreateBranchRow git={props.git} />
      <div class="grefs__group">
        <div class="grefs__label">
          <span>{t("git.local")}</span>
          <span class="grefs__count">{locals().length}</span>
        </div>
        <Show when={locals().length > 0} fallback={<p class="gempty">{t("git.noBranches")}</p>}>
          <ul class="git-list">
            <For each={locals()}>
              {(item) => <RefRow item={item} git={props.git} ask={ask} kind="local" />}
            </For>
          </ul>
        </Show>
      </div>
      <RemoteGroups git={props.git} ask={ask} />
      <div class="grefs__group">
        <div class="grefs__label">
          <span>{t("git.tags")}</span>
          <span class="grefs__count">{tags().length}</span>
          <button type="button" class="git-mini" title={t("git.newTag")} onClick={newTag}>
            ＋
          </button>
        </div>
        <Show when={tags().length > 0} fallback={<p class="gempty">{t("git.noTags")}</p>}>
          <ul class="git-list">
            <For each={tags()}>
              {(item) => <RefRow item={item} git={props.git} ask={ask} kind="tag" />}
            </For>
          </ul>
        </Show>
      </div>
      <PromptDialog
        spec={prompt()?.spec ?? null}
        onCancel={() => setPrompt(null)}
        onSubmit={submitPrompt}
      />
    </div>
  );
}
