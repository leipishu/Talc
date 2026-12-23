import { Show } from "solid-js";
import { confirm } from "@tauri-apps/plugin-dialog";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import type { RefInfo } from "../../ipc";
import { IconBranch, IconCheck, IconTag } from "../icons";
import { Menu, type MenuItem } from "./Menu";
import type { PromptSpec } from "./PromptDialog";
import type { Git } from "./useGit";

export type Ask = (spec: PromptSpec, submit: (value: string) => void) => void;

function copyName(name: string): void {
  void navigator.clipboard?.writeText(name).catch(() => undefined);
  showToast(t("git.copied"));
}

function localBaseMenu(item: RefInfo, git: Git, ask: Ask): MenuItem[] {
  return [
    {
      id: "merge",
      label: t("git.mergeInto"),
      disabled: item.is_head,
      onSelect: () => git.merge(item.name),
    },
    {
      id: "rebase",
      label: t("git.rebaseTo"),
      disabled: item.is_head,
      onSelect: () => git.rebaseTo(item.name),
    },
    {
      id: "from",
      label: t("git.createBranchFrom", { name: item.name }),
      onSelect: () =>
        ask(
          { title: t("git.createBranchFrom", { name: item.name }), label: t("git.newBranch") },
          (value) => git.createBranch(value, item.name, true),
        ),
    },
    {
      id: "rename",
      label: t("git.renameBranch"),
      onSelect: () =>
        ask(
          { title: t("git.renameBranch"), label: t("git.branchName"), initial: item.name },
          (value) => git.renameBranch(item.name, value),
        ),
    },
    {
      id: "compare",
      label: t("git.compareWithCurrent"),
      onSelect: () => git.openCompare("HEAD", item.name),
    },
    { id: "copy", label: t("git.copyName"), onSelect: () => copyName(item.name) },
  ];
}

function upstreamItem(item: RefInfo, git: Git, ask: Ask): MenuItem {
  if (item.upstream) {
    return {
      id: "unset",
      label: t("git.unsetUpstream"),
      onSelect: () => git.setUpstream(item.name, null),
    };
  }
  return {
    id: "upstream",
    label: t("git.setUpstream"),
    onSelect: () =>
      ask(
        {
          title: t("git.setUpstream"),
          label: t("git.upstreamLabel"),
          initial: `origin/${item.name}`,
        },
        (value) => git.setUpstream(item.name, value),
      ),
  };
}

function localMenu(item: RefInfo, git: Git, ask: Ask): MenuItem[] {
  return [
    ...localBaseMenu(item, git, ask),
    upstreamItem(item, git, ask),
    {
      id: "delete",
      label: t("git.deleteBranch"),
      danger: true,
      disabled: item.is_head,
      onSelect: () => git.deleteBranch(item.name, false),
    },
  ];
}

function remoteMenu(item: RefInfo, git: Git): MenuItem[] {
  return [
    { id: "checkout", label: t("git.checkout"), onSelect: () => git.checkout(item.name) },
    { id: "merge", label: t("git.mergeInto"), onSelect: () => git.merge(item.name) },
    { id: "rebase", label: t("git.rebaseTo"), onSelect: () => git.rebaseTo(item.name) },
    {
      id: "compare",
      label: t("git.compareWithCurrent"),
      onSelect: () => git.openCompare("HEAD", item.name),
    },
    { id: "copy", label: t("git.copyName"), onSelect: () => copyName(item.name) },
    {
      id: "delete",
      label: t("git.deleteRemoteBranch"),
      danger: true,
      onSelect: () => git.deleteBranch(item.name, true),
    },
  ];
}

async function checkoutTag(name: string, git: Git): Promise<void> {
  const ok = await confirm(t("git.checkoutTagAsk", { name }), {
    title: t("git.checkoutTag"),
    kind: "warning",
  });
  if (ok) git.checkout(name);
}

function tagMenu(item: RefInfo, git: Git, ask: Ask): MenuItem[] {
  return [
    {
      id: "checkout",
      label: t("git.checkoutTag"),
      onSelect: () => void checkoutTag(item.name, git),
    },
    {
      id: "branch",
      label: t("git.createFromTag"),
      onSelect: () =>
        ask(
          { title: t("git.createFromTag"), label: t("git.newBranch"), initial: item.name },
          (value) => git.createBranch(value, item.name, true),
        ),
    },
    {
      id: "compare",
      label: t("git.compareWithCurrent"),
      onSelect: () => git.openCompare("HEAD", item.name),
    },
    { id: "push", label: t("git.pushTag"), onSelect: () => git.pushTag(item.name) },
    {
      id: "delete",
      label: t("git.deleteTag"),
      danger: true,
      onSelect: () => git.deleteTag(item.name),
    },
  ];
}

/** 引用行：本地分支 / 远程分支 / 标签共用一个外观，菜单按类型分发。 */
export function RefRow(props: {
  item: RefInfo;
  git: Git;
  ask: Ask;
  kind: "local" | "remote" | "tag";
}) {
  const item = () => props.item;
  const title = () => (item().subject ? `${item().name} — ${item().subject}` : item().name);
  const activate = () => {
    if (props.kind === "tag") void checkoutTag(item().name, props.git);
    else if (!item().is_head) props.git.checkout(item().name);
  };
  const items = () =>
    props.kind === "local"
      ? localMenu(item(), props.git, props.ask)
      : props.kind === "remote"
        ? remoteMenu(item(), props.git)
        : tagMenu(item(), props.git, props.ask);

  return (
    <li class="git-branch">
      <button class="git-branch__main" title={title()} onClick={activate}>
        <Show
          when={props.kind === "local" && item().is_head}
          fallback={props.kind === "tag" ? <IconTag size={12} /> : <IconBranch size={12} />}
        >
          <IconCheck size={12} />
        </Show>
        <span class="git-branch__name">{item().name}</span>
        <Show when={item().ahead > 0 || item().behind > 0}>
          <span class="git-branch__track">
            {item().ahead > 0 ? `↑${item().ahead}` : ""}
            {item().behind > 0 ? ` ↓${item().behind}` : ""}
          </span>
        </Show>
        <span class="git-branch__date">{item().date}</span>
      </button>
      <Menu class="git-mini" title={t("git.branchActions")} align="right" items={items()} />
    </li>
  );
}
