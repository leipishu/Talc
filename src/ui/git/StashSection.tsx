import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { StashInfo } from "../../ipc";
import { Menu } from "./Menu";
import { Section } from "./Section";
import type { Git } from "./useGit";

function StashRow(props: { stash: StashInfo; git: Git }) {
  const items = () => [
    {
      id: "view",
      label: t("git.stashView"),
      onSelect: () => props.git.openStashDiff(props.stash.index),
    },
    {
      id: "apply",
      label: t("git.stashApply"),
      onSelect: () => props.git.stashApply(props.stash.index, false),
    },
    {
      id: "pop",
      label: t("git.stashPop"),
      onSelect: () => props.git.stashApply(props.stash.index, true),
    },
    {
      id: "drop",
      label: t("git.stashDrop"),
      danger: true,
      onSelect: () => props.git.stashDrop(props.stash.index),
    },
  ];

  return (
    <li class="gstash">
      <button
        type="button"
        class="gstash__main"
        title={props.stash.message}
        onClick={() => props.git.openStashDiff(props.stash.index)}
      >
        <span class="gstash__ref">{`stash@{${props.stash.index}}`}</span>
        <span class="gstash__msg">{props.stash.message}</span>
        <span class="gstash__date">{props.stash.date}</span>
      </button>
      <Menu class="git-mini" title={t("git.stashActions")} items={items()} />
    </li>
  );
}

/** 暂存（Stash）：保存当前改动 / 含未跟踪，列表支持查看、应用、弹出、删除。 */
export function StashSection(props: { git: Git }) {
  const stashes = () => props.git.refs()?.stashes ?? [];

  const addMenu = (
    <Menu
      class="git-mini"
      title={t("git.stash")}
      label="＋"
      align="right"
      items={[
        {
          id: "stash",
          label: t("git.stashChanges"),
          onSelect: () => props.git.stashPush(false),
        },
        {
          id: "stash-u",
          label: t("git.stashIncludeUntracked"),
          onSelect: () => props.git.stashPush(true),
        },
      ]}
    />
  );

  return (
    <Section
      id="stashes"
      title={t("git.sectionStashes")}
      count={stashes().length}
      actions={addMenu}
    >
      <Show when={stashes().length > 0} fallback={<p class="gempty">{t("git.noStashes")}</p>}>
        <ul class="git-list">
          <For each={stashes()}>{(stash) => <StashRow stash={stash} git={props.git} />}</For>
        </ul>
      </Show>
    </Section>
  );
}
