import { For, Show, createMemo } from "solid-js";
import { currentMode, paneTab, paneText, sessions, tabName } from "../../app/modes/store";
import type { Pane } from "../../app/modes/types";
import { propsOpen, setPropsOpen, setSplitPropsOpen, splitPropsOpen } from "../../app/store";
import { t } from "../../i18n";
import { readList, readText, splitFrontMatter } from "../../doc/frontmatter";
import { IconChevronDown, IconX } from "../icons";
import { PropsForm } from "./PropsForm";

interface TitleLineProps {
  title: string;
  empty: boolean;
  draft: boolean;
  open: boolean;
  onToggle: () => void;
  onClose?: () => void;
}

/** 第一行：标题 + 草稿徽章 + 展开/收起 + 副栏的关闭按钮。 */
function TitleLine(props: TitleLineProps) {
  return (
    <span class="propsbar__line">
      <span class="propsbar__title" classList={{ "is-empty": props.empty }}>
        {props.title}
      </span>
      <Show when={props.draft}>
        <span class="propsbar__badge">{t("meta.draft")}</span>
      </Show>
      <span class="propsbar__spacer" />
      <span class="propsbar__hint">{props.open ? t("props.collapse") : t("props.edit")}</span>
      <IconChevronDown size={11} />
      <Show when={props.onClose}>
        {(close) => (
          <button
            class="propsbar__close"
            title={t("split.close")}
            aria-label={t("split.close")}
            onClick={(event) => {
              event.stopPropagation();
              close()();
            }}
          >
            <IconX size={10} />
          </button>
        )}
      </Show>
    </span>
  );
}

/** 第二行：日期与前几个标签。没有就整行不出现。 */
function MetaLine(props: { date: string; tags: string[] }) {
  return (
    <span class="propsbar__line propsbar__line--meta">
      <Show when={props.date}>
        <span class="propsbar__meta">{props.date}</span>
      </Show>
      <For each={props.tags.slice(0, 4)}>{(tag) => <span class="propsbar__tag">{tag}</span>}</For>
      <Show when={props.tags.length > 4}>
        <span class="propsbar__meta">+{props.tags.length - 4}</span>
      </Show>
    </span>
  );
}

/** 正文顶部的属性条：折叠时两行摘要，点开就地变成表单。
 *  两栏各有一份，各自编辑自己那一篇；展开状态也各自独立。 */
export function PropsBar(props: { pane?: Pane; onClose?: () => void }) {
  const pane = () => props.pane ?? "main";
  const id = () => currentMode();

  const text = () => {
    const mode = id();
    return mode ? paneText(mode, pane()) : "";
  };
  const open = () => (pane() === "split" ? splitPropsOpen() : propsOpen());
  const toggle = () => (pane() === "split" ? setSplitPropsOpen(!open()) : setPropsOpen(!open()));

  const present = createMemo(() => splitFrontMatter(text()).present);
  const title = () => {
    if (readText(text(), "title")) return readText(text(), "title");
    const mode = id();
    if (!mode) return "";
    const tab = sessions[mode].tabs.find((item) => item.id === paneTab(mode, pane()));
    return tab ? tabName(tab).replace(/\.mdx?$/i, "") : "";
  };
  const date = () => readText(text(), "date") || readText(text(), "pubDate");
  const tags = () => {
    const list = readList(text(), "tags");
    return list.length > 0 ? list : readList(text(), "categories");
  };
  const draft = () => /^(true|yes|1)$/i.test(readText(text(), "draft"));

  return (
    <div class="propsbar" classList={{ "is-open": open() }}>
      <div
        class="propsbar__summary"
        role="button"
        tabIndex={0}
        aria-expanded={open()}
        title={open() ? t("props.collapse") : t("props.expand")}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggle();
        }}
      >
        <TitleLine
          title={present() ? title() || t("meta.titlePlaceholder") : t("props.empty")}
          empty={!present()}
          draft={draft()}
          open={open()}
          onToggle={toggle}
          onClose={props.onClose}
        />
        <Show when={present() && (date() !== "" || tags().length > 0)}>
          <MetaLine date={date()} tags={tags()} />
        </Show>
      </div>

      <Show when={open()}>
        <div class="propsbar__body">
          <PropsForm pane={pane()} />
        </div>
      </Show>
    </div>
  );
}
