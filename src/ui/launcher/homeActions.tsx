import { For, type JSX } from "solid-js";
import { t } from "../../i18n";
import { IconFolder, IconGlobe, IconNote, IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";

interface QuickItem {
  label: string;
  icon: JSX.Element;
  run: () => void;
}

function QuickGroup(props: { label: string; items: QuickItem[] }) {
  return (
    <div class="wtb-quick__group">
      <span class="wtb-quick__label">{props.label}</span>
      <div class="wtb-quick__grid">
        <For each={props.items}>
          {(item) => (
            <Button
              class="wtb-quick__item"
              size="sm"
              appearance="solid"
              icon={item.icon}
              onClick={item.run}
            >
              {item.label}
            </Button>
          )}
        </For>
      </div>
    </div>
  );
}

function createGroup(actions: LauncherActions): { label: string; items: QuickItem[] } {
  return {
    label: t("launcher.newProject"),
    items: [
      {
        label: t("launcher.home.newNote"),
        icon: <IconNote size={15} />,
        run: () => actions.create("notes"),
      },
      {
        label: t("launcher.home.newBlog"),
        icon: <IconGlobe size={15} />,
        run: () => actions.create("blog"),
      },
      {
        label: t("launcher.home.newBlank"),
        icon: <IconPen size={15} />,
        run: () => actions.newBlank(),
      },
    ],
  };
}

function openGroup(actions: LauncherActions): { label: string; items: QuickItem[] } {
  return {
    label: t("launcher.open"),
    items: [
      {
        label: t("launcher.home.openNote"),
        icon: <IconFolder size={15} />,
        run: () => actions.pick("notes"),
      },
      {
        label: t("launcher.home.openBlog"),
        icon: <IconFolder size={15} />,
        run: () => actions.pick("blog"),
      },
      {
        label: t("launcher.home.openFile"),
        icon: <IconFolder size={15} />,
        run: () => actions.pick("simple"),
      },
    ],
  };
}

function demoGroup(actions: LauncherActions): { label: string; items: QuickItem[] } {
  return {
    label: t("launcher.home.demoGroup"),
    items: [
      {
        label: t("launcher.home.demoBlog"),
        icon: <IconGlobe size={15} />,
        run: () => actions.openDemo("blog"),
      },
      {
        label: t("launcher.home.demoNotes"),
        icon: <IconNote size={15} />,
        run: () => actions.openDemo("notes"),
      },
      {
        label: t("launcher.home.demoSimple"),
        icon: <IconPen size={15} />,
        run: () => actions.openDemo("simple"),
      },
    ],
  };
}

function quickGroups(actions: LauncherActions): Array<{ label: string; items: QuickItem[] }> {
  return [createGroup(actions), openGroup(actions), demoGroup(actions)];
}

/** 主页顶部的快捷入口：新建笔记/博客/空白文档，打开笔记/博客/文件。 */
export function HomeActions(props: { actions: LauncherActions }) {
  return (
    <section class="wtb-quick" aria-label={t("launcher.home.quick")}>
      <For each={quickGroups(props.actions)}>
        {(group) => <QuickGroup label={group.label} items={group.items} />}
      </For>
    </section>
  );
}
